import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as fs from 'node:fs/promises';
import { Material } from 'src/entities/materials.entity';
import { Session } from 'src/entities/session.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { Repository } from 'typeorm';
import { CreateMaterialDto } from '../dto/create-material.dto';
import { UpdateMaterialDto } from '../dto/update-material.dto';
import { GoogleSlidesService } from '../google-slides.service';
import {
  buildDeleteFileCandidates,
  extractMaterialErrorMessage,
  resolveMaterialRedirectPath,
  resolvePublishedPptLink,
  validateGoogleSlidesDownloadUrl,
} from '../mappers/material.mapper';
import {
  CreateSessionPdfParams,
  CreateSessionPptParams,
  CreateSyllabusPdfParams,
  CreateSyllabusPptParams,
  MaterialUpdateWorkflowResult,
  UpdatePdfMaterialParams,
  UpdatePptMaterialParams,
} from '../materials.types';
import { MaterialQueryService } from './material-query.service';

@Injectable()
export class MaterialMutationService {
  constructor(
    @InjectRepository(Material)
    private readonly materialRepository: Repository<Material>,
    @InjectRepository(Session)
    private readonly sessionRepository: Repository<Session>,
    @InjectRepository(Syllabus)
    private readonly syllabusRepository: Repository<Syllabus>,
    private readonly googleSlidesService: GoogleSlidesService,
    private readonly queryService: MaterialQueryService,
  ) {}

  async deleteFile(url: string): Promise<void> {
    const candidates = buildDeleteFileCandidates(url);
    for (const candidate of candidates) {
      try {
        await fs.unlink(candidate);
        return;
      } catch {
        // Lanjut ke kandidat lokasi berikutnya bila belum ditemukan
      }
    }
  }

  private async safeDeleteGoogleSlide(
    fileUrl?: string,
    driveFileId?: string | null,
  ): Promise<void> {
    try {
      await this.googleSlidesService.delete(fileUrl, driveFileId);
    } catch {
      // Abaikan kegagalan cleanup Google Drive (mis. slide milik owner berbeda)
    }
  }

  async create(createMaterialDto: CreateMaterialDto): Promise<Material> {
    if (createMaterialDto.syllabusId) {
      const syllabus = await this.syllabusRepository.findOne({
        where: { id: createMaterialDto.syllabusId },
      });
      if (!syllabus) {
        throw new NotFoundException('Syllabus not found');
      }

      await this.queryService.assertSyllabusSlotAvailable(
        createMaterialDto.syllabusId,
        createMaterialDto.fileType,
      );

      const material = this.materialRepository.create({
        ...createMaterialDto,
        driveFileId: createMaterialDto.driveFileId ?? undefined,
        session: undefined,
        syllabus,
      });
      return await this.materialRepository.save(material);
    }

    const session = await this.sessionRepository.findOne({
      where: { id: createMaterialDto.sessionId },
    });
    if (!session) {
      throw new NotFoundException('Session not found');
    }

    const material = this.materialRepository.create({
      ...createMaterialDto,
      driveFileId: createMaterialDto.driveFileId ?? undefined,
      session,
    });
    return await this.materialRepository.save(material);
  }

  async createSessionPdf(params: CreateSessionPdfParams): Promise<Material> {
    const { sessionId, dto, file, uploadedFileUrl } = params;
    try {
      return await this.create({
        ...dto,
        file: uploadedFileUrl,
        originalFileName: file?.originalname,
        fileSizeBytes: file?.size,
        sessionId,
        fileType: 'pdf',
      });
    } catch (error: unknown) {
      if (uploadedFileUrl) {
        await this.deleteFile(uploadedFileUrl);
      }
      throw error;
    }
  }

  async createSyllabusPdf(params: CreateSyllabusPdfParams): Promise<Material> {
    const { syllabusId, dto, file, uploadedFileUrl } = params;
    try {
      await this.queryService.assertSyllabusSlotAvailable(syllabusId, 'pdf');

      return await this.create({
        ...dto,
        file: uploadedFileUrl,
        originalFileName: file?.originalname,
        fileSizeBytes: file?.size,
        syllabusId,
        sessionId: undefined,
        fileType: 'pdf',
      });
    } catch (error: unknown) {
      if (uploadedFileUrl) {
        await this.deleteFile(uploadedFileUrl);
      }
      throw error;
    }
  }

  private async prepareAndSavePpt(params: {
    dto: CreateMaterialDto;
    file?: Express.Multer.File;
    target: { sessionId: string } | { syllabusId: string };
  }): Promise<Material> {
    const { dto, file, target } = params;
    const link = resolvePublishedPptLink(dto.link);

    if (file && link) {
      throw new Error(
        'Please choose either a file upload or a Google Slides link, not both.',
      );
    }
    if (!file && !link) {
      throw new Error(
        'Please upload a PPT/PPTX file or provide a published Google Slides link.',
      );
    }

    const downloadUrl = validateGoogleSlidesDownloadUrl(dto.downloadUrl);

    let resolvedFile = link;
    let resolvedDriveFileId: string | undefined;
    let uploadedSlide: { url: string; fileId: string } | null = null;

    if (!link && file) {
      uploadedSlide = await this.googleSlidesService.upload(file);
      resolvedFile = uploadedSlide.url;
      resolvedDriveFileId = uploadedSlide.fileId;
    }

    try {
      return await this.create({
        ...dto,
        file: resolvedFile,
        driveFileId: resolvedDriveFileId,
        originalFileName: file?.originalname,
        fileSizeBytes: file?.size,
        downloadUrl,
        sessionId: 'sessionId' in target ? target.sessionId : undefined,
        syllabusId: 'syllabusId' in target ? target.syllabusId : undefined,
        fileType: 'ppt',
      });
    } catch (error: unknown) {
      if (uploadedSlide) {
        await this.safeDeleteGoogleSlide(
          uploadedSlide.url,
          uploadedSlide.fileId,
        );
      }
      throw error;
    }
  }

  async createSessionPpt(params: CreateSessionPptParams): Promise<Material> {
    const { sessionId, dto, file } = params;
    return await this.prepareAndSavePpt({
      dto,
      file,
      target: { sessionId },
    });
  }

  async createSyllabusPpt(params: CreateSyllabusPptParams): Promise<Material> {
    const { syllabusId, dto, file } = params;
    await this.queryService.assertSyllabusSlotAvailable(syllabusId, 'ppt');

    return await this.prepareAndSavePpt({
      dto,
      file,
      target: { syllabusId },
    });
  }

  async createSessionVideo(
    sessionId: string,
    dto: CreateMaterialDto,
  ): Promise<Material> {
    return await this.create({
      ...dto,
      sessionId,
      fileType: 'video',
    });
  }

  async createSyllabusVideo(
    syllabusId: string,
    dto: CreateMaterialDto,
  ): Promise<Material> {
    await this.queryService.assertSyllabusSlotAvailable(syllabusId, 'video');

    return await this.create({
      ...dto,
      syllabusId,
      sessionId: undefined,
      fileType: 'video',
    });
  }

  async update(
    id: string,
    updateMaterialDto: UpdateMaterialDto,
  ): Promise<Material> {
    const material = await this.queryService.findOne(id);
    if (!material) {
      throw new NotFoundException('Material not found');
    }
    Object.assign(material, updateMaterialDto);
    return await this.materialRepository.save(material);
  }

  async updatePdfMaterial(
    params: UpdatePdfMaterialParams,
  ): Promise<MaterialUpdateWorkflowResult> {
    const { id, dto, file, uploadedFileUrl } = params;

    let material: Material;
    try {
      material = await this.queryService.findOne(id);
    } catch (error: unknown) {
      if (file && uploadedFileUrl) {
        await this.deleteFile(uploadedFileUrl);
      }
      throw error;
    }

    const redirectPath = resolveMaterialRedirectPath(material);
    const oldFile = material.file;

    try {
      const payload: UpdateMaterialDto = { ...dto };
      if (file) {
        payload.file = uploadedFileUrl;
        payload.originalFileName = file.originalname;
        payload.fileSizeBytes = file.size;
      }

      Object.assign(material, payload);
      await this.materialRepository.save(material);

      if (file && oldFile && oldFile !== uploadedFileUrl) {
        await this.deleteFile(oldFile);
      }

      return { ok: true, redirectPath };
    } catch (error: unknown) {
      if (file && uploadedFileUrl) {
        await this.deleteFile(uploadedFileUrl);
      }
      return {
        ok: false,
        redirectPath,
        message: extractMaterialErrorMessage(
          error,
          'Failed to update PDF material',
        ),
      };
    }
  }

  async updatePptMaterial(
    params: UpdatePptMaterialParams,
  ): Promise<MaterialUpdateWorkflowResult> {
    const { id, dto, file } = params;
    const material = await this.queryService.findOne(id);
    const redirectPath = resolveMaterialRedirectPath(material);
    const oldFile = material.file;
    const oldDriveFileId = material.driveFileId;

    let uploadedSlide: { url: string; fileId: string } | null = null;

    try {
      const link = resolvePublishedPptLink(dto.link);
      if (file && link) {
        throw new Error(
          'Please choose either a file upload or a Google Slides link, not both.',
        );
      }

      const downloadUrl = validateGoogleSlidesDownloadUrl(
        dto.downloadUrl !== undefined ? dto.downloadUrl : material.downloadUrl,
      );

      const payload: UpdateMaterialDto = {
        ...dto,
        downloadUrl,
      };

      if (link) {
        payload.file = link;
        payload.driveFileId = null;
      } else if (file) {
        uploadedSlide = await this.googleSlidesService.upload(file);
        payload.file = uploadedSlide.url;
        payload.driveFileId = uploadedSlide.fileId;
        payload.originalFileName = file.originalname;
        payload.fileSizeBytes = file.size;
      } else {
        payload.file = material.file;
      }

      Object.assign(material, payload);
      await this.materialRepository.save(material);

      if (link && oldDriveFileId) {
        await this.safeDeleteGoogleSlide(oldFile, oldDriveFileId);
      } else if (file && (oldDriveFileId || oldFile)) {
        await this.safeDeleteGoogleSlide(oldFile, oldDriveFileId);
      }

      return { ok: true, redirectPath };
    } catch (error: unknown) {
      if (uploadedSlide) {
        await this.safeDeleteGoogleSlide(
          uploadedSlide.url,
          uploadedSlide.fileId,
        );
      }
      return {
        ok: false,
        redirectPath,
        message: extractMaterialErrorMessage(
          error,
          'Failed to update PPT material',
        ),
      };
    }
  }

  async updateVideoMaterial(
    id: string,
    dto: UpdateMaterialDto,
  ): Promise<MaterialUpdateWorkflowResult> {
    const material = await this.queryService.findOne(id);
    const redirectPath = resolveMaterialRedirectPath(material);

    try {
      Object.assign(material, dto);
      await this.materialRepository.save(material);
      return { ok: true, redirectPath };
    } catch (error: unknown) {
      return {
        ok: false,
        redirectPath,
        message: extractMaterialErrorMessage(
          error,
          'Failed to update video material',
        ),
      };
    }
  }

  async remove(materialId: string): Promise<Material> {
    const material = await this.queryService.findOne(materialId);
    if (!material) {
      throw new NotFoundException('Material not found');
    }

    const { fileType, file, driveFileId } = material;
    const removed = await this.materialRepository.remove(material);

    if (fileType === 'pdf') {
      await this.deleteFile(file);
    } else if (fileType === 'ppt' && driveFileId) {
      await this.safeDeleteGoogleSlide(file, driveFileId);
    }

    return removed;
  }
}
