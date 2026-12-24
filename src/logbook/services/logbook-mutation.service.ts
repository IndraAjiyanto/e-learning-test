import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Logbook } from 'src/entities/logbook.entity';
import { Session } from 'src/entities/session.entity';
import { ProcessStatus } from 'src/entities/types/process-status';
import { User } from 'src/entities/user.entity';
import { Repository } from 'typeorm';
import { CreateLogbookDto } from '../dto/create-logbook.dto';
import { UpdateLogbookDto } from '../dto/update-logbook.dto';
import {
  LogbookActor,
  LogbookProcessUpdateResult,
  LogbookSubmitResult,
  LogbookUpdateResult,
  LogbookUploadBody,
  UpdateDocumentationOptions,
} from '../logbook.types';
import {
  LOGBOOK_DISABLED_REDIRECT_URL,
  buildCreateLogbookPayload,
  buildLogbookSessionUrl,
  extractLogbookErrorMessage,
  extractUploadedDocumentationUrl,
  formatLogbookErrorForLog,
  isLogbookEnabledForSession,
  isLogbookStatusLocked,
  resolveLogbookAudience,
  resolveLogbookRedirectUrl,
} from '../mappers/logbook.mapper';
import { LogbookMediaService } from './logbook-media.service';
import { LogbookProgressService } from './logbook-progress.service';
import { LogbookQueryService } from './logbook-query.service';

@Injectable()
export class LogbookMutationService {
  private readonly logger = new Logger(LogbookMutationService.name);

  constructor(
    @InjectRepository(Logbook)
    private readonly logBookRepository: Repository<Logbook>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    private readonly queryService: LogbookQueryService,
    private readonly progressService: LogbookProgressService,
    private readonly mediaService: LogbookMediaService,
  ) {}

  async create(createLogbookDto: CreateLogbookDto): Promise<Logbook> {
    const [user, session] = await Promise.all([
      this.userRepository.findOne({
        where: { id: createLogbookDto.userId },
      }),
      this.sessionRepository.findOne({
        where: { id: createLogbookDto.sessionId },
      }),
    ]);
    if (!user) {
      throw new Error('User tidak ada');
    }
    if (!session) {
      throw new Error('session tidak ada');
    }

    const existingLogbook = await this.logBookRepository.findOne({
      where: {
        user: { id: user.id },
        session: { id: session.id },
      },
    });
    if (existingLogbook) {
      throw new BadRequestException(
        'This user already has a logbook for this session.',
      );
    }

    const logbooks = this.logBookRepository.create({
      ...createLogbookDto,
      user: user,
      session: session,
    });
    const saved = await this.logBookRepository.save(logbooks);

    if (createLogbookDto.process === 'approved') {
      await this.progressService.applyLogbookApproved(user.id, session.id);
    }

    return saved;
  }

  /**
   * Workflow `POST /logbooks/:sessionId`: penjaga sakelar logbook program,
   * penyusunan payload berdasarkan role, penyimpanan, serta pembersihan
   * berkas dokumentasi yatim bila logbook nonaktif atau penyimpanan gagal.
   */
  async submitLogbook(
    sessionId: string,
    dto: CreateLogbookDto,
    actor: LogbookActor | null | undefined,
    uploadBody?: LogbookUploadBody | null,
  ): Promise<LogbookSubmitResult> {
    const documentation = extractUploadedDocumentationUrl(uploadBody);
    const audience = resolveLogbookAudience(actor?.role);
    let session: Session | null = null;

    try {
      // Penjaga yang sama dengan formCreate, tetapi di jalur tulisnya: form
      // bisa saja dikirim dari halaman yang sudah terbuka sebelum admin
      // mematikan sakelarnya.
      session = await this.queryService.findSessionWithCourse(sessionId);
      if (!isLogbookEnabledForSession(session)) {
        await this.mediaService.deleteFile(documentation);
        return {
          status: 'disabled',
          redirectUrl: LOGBOOK_DISABLED_REDIRECT_URL,
        };
      }

      await this.create(
        buildCreateLogbookPayload(dto, sessionId, actor, documentation),
      );
    } catch (error: unknown) {
      await this.mediaService.deleteFile(documentation);
      const redirectSession =
        session ?? (await this.queryService.findSession(sessionId));
      return {
        status: 'failed',
        audience,
        message: extractLogbookErrorMessage(error, 'Failed to add log book'),
        redirectUrl: resolveLogbookRedirectUrl(actor, redirectSession),
      };
    }

    const redirectSession =
      session ?? (await this.queryService.findSession(sessionId));
    return {
      status: 'created',
      audience,
      redirectUrl: resolveLogbookRedirectUrl(actor, redirectSession),
    };
  }

  private async applyUpdate(
    logbooks: Logbook,
    updateLogbookDto: UpdateLogbookDto,
  ): Promise<Logbook> {
    const previousProcess = logbooks.process;
    Object.assign(logbooks, updateLogbookDto);

    if (updateLogbookDto.process === 'approved') {
      await this.progressService.applyLogbookApproved(
        logbooks.user.id,
        logbooks.session.id,
      );
    } else if (
      previousProcess === 'approved' &&
      (updateLogbookDto.process === 'rejected' ||
        updateLogbookDto.process === 'process')
    ) {
      await this.progressService.revertLogbookApproved(
        logbooks.user.id,
        logbooks.session.id,
      );
    } else if (updateLogbookDto.process === 'rejected') {
      await this.progressService.markLogbookRejected(
        logbooks.user.id,
        logbooks.session.id,
      );
    }

    return await this.logBookRepository.save(logbooks);
  }

  async update(
    logbookId: string,
    updateLogbookDto: UpdateLogbookDto,
  ): Promise<Logbook> {
    const logbooks = await this.queryService.findOne(logbookId);
    return await this.applyUpdate(logbooks, updateLogbookDto);
  }

  /**
   * Workflow `PATCH /logbooks/:logbookId`: edit isi logbook (status kembali
   * `process`). Dokumentasi lama baru dihapus **setelah** simpan DB berhasil;
   * dokumentasi baru dibersihkan bila penyimpanan gagal.
   */
  async updateWithDocumentation(
    logbookId: string,
    dto: UpdateLogbookDto,
    actor: LogbookActor | null | undefined,
    options: UpdateDocumentationOptions,
  ): Promise<LogbookUpdateResult> {
    const { hasNewDocumentation, uploadBody, uploadedFilePath } = options;
    const uploadedDocumentation = hasNewDocumentation
      ? extractUploadedDocumentationUrl(uploadBody) ||
        uploadedFilePath ||
        undefined
      : undefined;
    let logbooks: Logbook | null = null;

    try {
      logbooks = await this.queryService.findOne(logbookId);
      const previousDocumentation = logbooks.documentation;

      const payload: UpdateLogbookDto = { ...dto, process: 'process' };
      if (hasNewDocumentation) {
        payload.documentation = uploadedDocumentation;
      }
      await this.applyUpdate(logbooks, payload);

      if (
        hasNewDocumentation &&
        previousDocumentation &&
        previousDocumentation !== uploadedDocumentation
      ) {
        await this.mediaService.deleteFile(previousDocumentation);
      }
    } catch (error: unknown) {
      this.logger.error(
        `Failed to update logbook ${logbookId}: ${formatLogbookErrorForLog(error)}`,
      );
      if (hasNewDocumentation) {
        await this.mediaService.deleteFile(
          extractUploadedDocumentationUrl(uploadBody),
        );
      }
      const current = logbooks ?? (await this.queryService.findOne(logbookId));
      return {
        status: 'failed',
        message: extractLogbookErrorMessage(
          error,
          'Please try again in a moment.',
        ),
        redirectUrl: resolveLogbookRedirectUrl(actor, current.session),
      };
    }

    return {
      status: 'updated',
      redirectUrl: resolveLogbookRedirectUrl(actor, logbooks.session),
    };
  }

  /**
   * Workflow `PATCH /logbooks/:logbookId/:proses` (admin): status yang sudah
   * `approved`/`rejected` dikunci dan tidak dapat diubah lagi.
   */
  async updateProcessStatus(
    logbookId: string,
    dto: UpdateLogbookDto,
    process: ProcessStatus,
  ): Promise<LogbookProcessUpdateResult> {
    let logbooks: Logbook | null = null;

    try {
      logbooks = await this.queryService.findOne(logbookId);
      const redirectUrl = buildLogbookSessionUrl(logbooks.session.id);
      if (isLogbookStatusLocked(logbooks.process)) {
        return { status: 'locked', redirectUrl };
      }

      await this.applyUpdate(logbooks, { ...dto, process });
      return { status: 'updated', redirectUrl };
    } catch (error: unknown) {
      const current = logbooks ?? (await this.queryService.findOne(logbookId));
      return {
        status: 'failed',
        message: extractLogbookErrorMessage(
          error,
          'logbooks failed to update proses',
        ),
        redirectUrl: buildLogbookSessionUrl(current.session.id),
      };
    }
  }

  private async removeEntity(logbooks: Logbook): Promise<void> {
    const canDelete = await this.progressService.canDeleteLogbook(logbooks);
    if (!canDelete) {
      throw new BadRequestException(
        'Cannot delete logbook because the user has already entered or attended a subsequent session or completed the quiz.',
      );
    }

    if (logbooks.process === 'approved') {
      await this.progressService.revertLogbookApproved(
        logbooks.user.id,
        logbooks.session.id,
      );
    }

    await this.logBookRepository.remove(logbooks);
  }

  async remove(logbookId: string): Promise<void> {
    const logbooks = await this.queryService.findOne(logbookId);
    if (!logbooks) {
      throw new NotFoundException('logbooks not found');
    }
    await this.removeEntity(logbooks);
  }

  /** Hapus logbook lalu berkas dokumentasinya **setelah** hapus DB berhasil. */
  async removeWithAssets(logbookId: string): Promise<void> {
    const logbooks = await this.queryService.findOne(logbookId);
    const documentation = logbooks.documentation;
    await this.removeEntity(logbooks);
    await this.mediaService.deleteFile(documentation);
  }
}
