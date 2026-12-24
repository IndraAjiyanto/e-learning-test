import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Session } from 'src/entities/session.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { Repository } from 'typeorm';
import { CreateSessionDto } from '../dto/create-session.dto';
import { UpdateSessionDto } from '../dto/update-session.dto';
import {
  buildCreateSessionPayload,
  buildWeekRedirectUrl,
  extractSessionErrorMessage,
  parseIsFinalFlag,
} from '../mappers/session.mapper';
import { SessionActionResult } from '../sessions.types';
import { SessionQueryService } from './session-query.service';

@Injectable()
export class SessionMutationService {
  constructor(
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,

    @InjectRepository(Weeks)
    private readonly weeksRepository: Repository<Weeks>,

    private readonly queryService: SessionQueryService,
  ) {}

  async create(createSessionDto: CreateSessionDto) {
    const isFinal = parseIsFinalFlag(createSessionDto.isFinalCheck);
    const weeks = await this.weeksRepository.findOne({
      where: { id: createSessionDto.weeksId },
      relations: ['course'],
    });
    if (!weeks) {
      throw new NotFoundException('weeks ini tidak ada');
    }

    const session = this.sessionRepository.create({
      ...createSessionDto,
      isFinal,
      weeks,
    });
    return await this.sessionRepository.save(session);
  }

  async update(id: string, updateSessionDto: UpdateSessionDto) {
    const session = await this.queryService.findOne(id);
    if (!session) {
      throw new NotFoundException('session tidak ditemukan');
    }

    return await this.applySessionUpdate(session, updateSessionDto);
  }

  async remove(sessionId: string, weeksId: string) {
    const session = await this.queryService.findOne(sessionId);
    if (!session) {
      throw new NotFoundException('session tidak ditemukan');
    }

    const isCompleted = await this.queryService.hasCompletedUser(sessionId);
    if (isCompleted) {
      throw new BadRequestException(
        'Session cannot be deleted because it has already been completed by user',
      );
    }

    await this.sessionRepository.remove(session);
    const remainingSessions = await this.sessionRepository.find({
      where: { weeks: { id: weeksId } },
      order: { createdAt: 'ASC' },
    });

    for (let i = 0; i < remainingSessions.length; i++) {
      remainingSessions[i].sessionOrder = i + 1;
      await this.sessionRepository.save(remainingSessions[i]);
    }
  }

  async createForWeek(
    createSessionDto: CreateSessionDto,
    weeksIdOverride?: string,
  ): Promise<SessionActionResult> {
    const targetWeeksId = weeksIdOverride ?? createSessionDto.weeksId;
    const redirectUrl = buildWeekRedirectUrl(targetWeeksId);

    try {
      const sessionOrder = await this.queryService.getNextOrder(targetWeeksId);
      const payload = buildCreateSessionPayload(
        createSessionDto,
        targetWeeksId,
        sessionOrder,
      );
      await this.create(payload);
      return {
        status: 'ok',
        redirectUrl,
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractSessionErrorMessage(error, 'session unsucces create'),
        redirectUrl,
      };
    }
  }

  async updateForWeek(
    sessionId: string,
    updateSessionDto: UpdateSessionDto,
  ): Promise<SessionActionResult> {
    const session = await this.queryService.findOne(sessionId);
    const redirectUrl = buildWeekRedirectUrl(session.weeks.id);

    try {
      await this.applySessionUpdate(session, updateSessionDto);
      return {
        status: 'ok',
        redirectUrl,
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractSessionErrorMessage(error, 'Session unsuccess update'),
        redirectUrl,
      };
    }
  }

  async removeForWeek(
    sessionId: string,
    weeksId: string,
  ): Promise<SessionActionResult> {
    const redirectUrl = buildWeekRedirectUrl(weeksId);

    try {
      await this.remove(sessionId, weeksId);
      return {
        status: 'ok',
        redirectUrl,
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractSessionErrorMessage(error, 'session unsucces delete'),
        redirectUrl,
      };
    }
  }

  private async applySessionUpdate(
    session: Session,
    updateSessionDto: UpdateSessionDto,
  ) {
    const isFinal = parseIsFinalFlag(updateSessionDto.isFinalCheck);
    if (isFinal) {
      // Hanya satu session per week yang boleh final — lepas flag dari session
      // lain di week yang sama agar findLastSession tidak ambigu/salah baca.
      await this.sessionRepository
        .createQueryBuilder()
        .update()
        .set({ isFinal: false })
        .where('weeksId = :weeksId', { weeksId: session.weeks.id })
        .andWhere('id != :id', { id: session.id })
        .execute();
    }

    Object.assign(session, updateSessionDto, { isFinal });
    return await this.sessionRepository.save(session);
  }
}
