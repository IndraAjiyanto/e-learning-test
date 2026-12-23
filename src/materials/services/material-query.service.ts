import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import axios from 'axios';
import { existsSync } from 'node:fs';
import { FileType, Material } from 'src/entities/materials.entity';
import { Session } from 'src/entities/session.entity';
import { Repository } from 'typeorm';
import {
  buildLocalDownloadCandidates,
  buildMaterialSafeDownloadFilename,
  buildSyllabusSlotExistsMessage,
  isHttpUrl,
  normalizeGoogleSlidesExportUrl,
  parseMaterialFileType,
  resolveStaticViewerFilePath,
} from '../mappers/material.mapper';
import {
  DecoratedMaterialItem,
  MaterialDownloadResult,
  MaterialEditFormViewData,
  SessionMaterialIndexViewData,
  SessionMaterialViewerResult,
  SyllabusCreateFormResult,
} from '../materials.types';

const PPTX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

@Injectable()
export class MaterialQueryService {
  constructor(
    @InjectRepository(Material)
    private readonly materialRepository: Repository<Material>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
  ) {}

  async findSyllabusMaterialByType(
    syllabusId: string,
    fileType: FileType,
  ): Promise<Material | null> {
    return await this.materialRepository.findOne({
      where: { syllabus: { id: syllabusId }, fileType },
    });
  }

  async assertSyllabusSlotAvailable(
    syllabusId: string,
    fileType: FileType,
  ): Promise<void> {
    if (!fileType) return;

    const existing = await this.findSyllabusMaterialByType(
      syllabusId,
      fileType,
    );
    if (existing) {
      throw new BadRequestException(buildSyllabusSlotExistsMessage(fileType));
    }
  }

  async findMateriBypertemuan(sessionId: string): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { session: { id: sessionId } },
      relations: ['session'],
    });
  }

  async findMaterialPdf(sessionId: string): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { session: { id: sessionId }, fileType: 'pdf' },
    });
  }

  async findMaterialPpt(sessionId: string): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { session: { id: sessionId }, fileType: 'ppt' },
    });
  }

  async findSession(sessionId: string): Promise<Session | null> {
    return await this.sessionRepository.findOne({
      where: { id: sessionId },
      relations: ['weeks', 'weeks.course'],
    });
  }

  async findMaterialVideo(sessionId: string): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { session: { id: sessionId }, fileType: 'video' },
    });
  }

  async findSyllabusMaterialPdf(syllabusId: string): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { syllabus: { id: syllabusId }, fileType: 'pdf' },
    });
  }

  async findSyllabusMaterialPpt(syllabusId: string): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { syllabus: { id: syllabusId }, fileType: 'ppt' },
    });
  }

  async findSyllabusMaterialVideo(syllabusId: string): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { syllabus: { id: syllabusId }, fileType: 'video' },
    });
  }

  async findSessionsByCourse(weeksId: string) {
    const sessions = await this.sessionRepository.find({
      where: { weeks: { id: weeksId } },
      relations: ['materials'],
      order: { sessionOrder: 'ASC' },
    });

    return sessions.map((session) => ({
      ...session,
      materialPdf: session.materials.filter((m) => m.fileType === 'pdf'),
      materialVideo: session.materials.filter((m) => m.fileType === 'video'),
      materialPpt: session.materials.filter((m) => m.fileType === 'ppt'),
    }));
  }

  async findMaterialsByTypeAndSession(
    weeksId: string,
    fileType: FileType,
  ): Promise<Material[]> {
    return await this.materialRepository.find({
      where: {
        fileType,
        session: { weeks: { id: weeksId } },
      },
    });
  }

  async findIdentityMateri(
    fileType: FileType,
    sessionId: string,
  ): Promise<Material[]> {
    return await this.materialRepository.find({
      where: { fileType, session: { id: sessionId } },
      relations: ['session'],
    });
  }

  async findOne(id: string): Promise<Material> {
    const material = await this.materialRepository.findOne({
      where: { id },
      relations: ['session', 'syllabus'],
    });
    if (!material) {
      throw new NotFoundException('Material not found');
    }

    if (!material.session && !material.syllabus) {
      throw new NotFoundException('Session not found');
    }

    return material;
  }

  async getSessionMaterialIndexViewData(
    sessionId: string,
  ): Promise<SessionMaterialIndexViewData> {
    const [materipdf, materippt, materivideo] = await Promise.all([
      this.findMaterialPdf(sessionId),
      this.findMaterialPpt(sessionId),
      this.findMaterialVideo(sessionId),
    ]);

    return {
      id: sessionId,
      materipdf,
      materippt,
      materivideo,
    };
  }

  async resolveSyllabusCreateForm(
    syllabusId: string,
    jenisFile: string,
  ): Promise<SyllabusCreateFormResult> {
    const fileType = parseMaterialFileType(jenisFile);
    if (fileType) {
      const existing = await this.findSyllabusMaterialByType(
        syllabusId,
        fileType,
      );
      if (existing) {
        return {
          action: 'already_exists',
          redirectUrl: `/syllabus/${syllabusId}`,
          message: buildSyllabusSlotExistsMessage(fileType),
        };
      }
    }

    return {
      action: 'render',
      viewData: {
        syllabusId,
        syllabusMode: true,
        jenis_file: jenisFile,
      },
    };
  }

  async getEditFormViewData(id: string): Promise<MaterialEditFormViewData> {
    const material = await this.findOne(id);
    return {
      sessionId: material.session?.id || '',
      syllabusId: material.syllabus?.id || '',
      syllabusMode: Boolean(material.syllabus?.id),
      jenis_file: material.fileType,
      editMode: true,
      material,
    };
  }

  private isStaticMaterialMissing(file?: string): boolean {
    const resolvedPath = resolveStaticViewerFilePath(file);
    if (!resolvedPath) {
      return false;
    }
    return !existsSync(resolvedPath);
  }

  private findExistingLocalFile(fileOrUrl: string): string | null {
    const candidates = buildLocalDownloadCandidates(fileOrUrl);
    for (const filePath of candidates) {
      if (existsSync(filePath)) {
        return filePath;
      }
    }
    return null;
  }

  async resolveSessionMaterialViewer(
    fileTypeInput: string,
    sessionId: string,
    materialId?: string,
  ): Promise<SessionMaterialViewerResult | null> {
    const fileType = parseMaterialFileType(fileTypeInput);
    if (!fileType) {
      await this.findSession(sessionId);
      return null;
    }

    const fetchMaterials =
      fileType === 'video'
        ? this.findMaterialVideo(sessionId)
        : fileType === 'pdf'
          ? this.findMaterialPdf(sessionId)
          : this.findMaterialPpt(sessionId);

    const [session, list] = await Promise.all([
      this.findSession(sessionId),
      fetchMaterials,
    ]);

    const items: DecoratedMaterialItem[] = list.map((item) => ({
      ...item,
      missing: this.isStaticMaterialMissing(item.file),
    }));

    const selected =
      (materialId && items.find((item) => item.id === materialId)) ||
      items[0] ||
      null;

    return {
      view: `materi/${fileType}`,
      viewData: {
        materi: items,
        selected,
        selectedMissing: selected ? selected.missing : false,
        session,
        bareShell: true,
      },
    };
  }

  async resolveMaterialDownload(id: string): Promise<MaterialDownloadResult> {
    const material = await this.findOne(id);
    if (!material) {
      return {
        action: 'error',
        message: 'Berkas materi tidak ditemukan.',
      };
    }

    if (material.fileType === 'video') {
      return {
        action: 'error',
        message: 'Berkas video tidak dapat diunduh.',
      };
    }

    const safeFilename = buildMaterialSafeDownloadFilename(material);

    if (material.fileType === 'ppt') {
      const rawDownloadUrl = material.downloadUrl?.trim();
      if (!rawDownloadUrl) {
        return {
          action: 'error',
          message: 'Tautan unduhan belum disediakan untuk materi slide ini.',
        };
      }

      const downloadUrl = normalizeGoogleSlidesExportUrl(rawDownloadUrl);

      if (isHttpUrl(downloadUrl)) {
        try {
          const response = await axios.get<NodeJS.ReadableStream>(downloadUrl, {
            responseType: 'stream',
            timeout: 30000,
          });

          return {
            action: 'stream',
            stream: response.data,
            filename: safeFilename,
            contentType: PPTX_CONTENT_TYPE,
          };
        } catch {
          return {
            action: 'error',
            message: 'Gagal mengunduh berkas presentasi dari tautan penyedia.',
          };
        }
      }

      const localPptPath = this.findExistingLocalFile(downloadUrl);
      if (localPptPath) {
        return {
          action: 'download_local',
          filePath: localPptPath,
          filename: safeFilename,
        };
      }

      return {
        action: 'error',
        message: 'Berkas fisik tidak ditemukan di server.',
      };
    }

    // Berkas PDF
    const fileUrl = material.file;
    if (!fileUrl) {
      return {
        action: 'error',
        message: 'Tautan unduhan tidak tersedia.',
      };
    }

    if (isHttpUrl(fileUrl)) {
      return {
        action: 'redirect_external',
        redirectUrl: fileUrl,
      };
    }

    const localPdfPath = this.findExistingLocalFile(fileUrl);
    if (localPdfPath) {
      return {
        action: 'download_local',
        filePath: localPdfPath,
        filename: safeFilename,
      };
    }

    return {
      action: 'error',
      message: 'Berkas fisik tidak ditemukan di server.',
    };
  }
}
