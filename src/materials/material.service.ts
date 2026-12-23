import { Injectable } from '@nestjs/common';
import { FileType, Material } from 'src/entities/materials.entity';
import { Session } from 'src/entities/session.entity';
import { CreateMaterialDto } from './dto/create-material.dto';
import { UpdateMaterialDto } from './dto/update-material.dto';
import { resolveMaterialRedirectPath } from './mappers/material.mapper';
import {
  CreateSessionPdfParams,
  CreateSessionPptParams,
  CreateSyllabusPdfParams,
  CreateSyllabusPptParams,
  MaterialDownloadResult,
  MaterialEditFormViewData,
  MaterialUpdateWorkflowResult,
  SessionMaterialIndexViewData,
  SessionMaterialViewerResult,
  SyllabusCreateFormResult,
  UpdatePdfMaterialParams,
  UpdatePptMaterialParams,
} from './materials.types';
import { MaterialMutationService } from './services/material-mutation.service';
import { MaterialQueryService } from './services/material-query.service';

/**
 * Facade service untuk modul Materials.
 *
 * Tanggung jawab domain dipecah ke dua sub-service bebas circular dependency:
 * - `MaterialQueryService`: Query materi session/syllabus, validasi slot syllabus, perakitan View-Model, & resolusi unduhan/streaming berkas.
 * - `MaterialMutationService`: CRUD materi, validasi link/upload Google Slides, & lifecycle berkas (hapus berkas lama setelah DB sukses, cleanup orphan file saat gagal).
 */
@Injectable()
export class MaterialService {
  constructor(
    private readonly queryService: MaterialQueryService,
    private readonly mutationService: MaterialMutationService,
  ) {}

  // ======================== QUERIES & VIEW-MODELS ========================

  findSyllabusMaterialByType(
    syllabusId: string,
    fileType: FileType,
  ): Promise<Material | null> {
    return this.queryService.findSyllabusMaterialByType(syllabusId, fileType);
  }

  assertSyllabusSlotAvailable(
    syllabusId: string,
    fileType: FileType,
  ): Promise<void> {
    return this.queryService.assertSyllabusSlotAvailable(syllabusId, fileType);
  }

  findMateriBypertemuan(sessionId: string): Promise<Material[]> {
    return this.queryService.findMateriBypertemuan(sessionId);
  }

  findMaterialPdf(sessionId: string): Promise<Material[]> {
    return this.queryService.findMaterialPdf(sessionId);
  }

  findMaterialPpt(sessionId: string): Promise<Material[]> {
    return this.queryService.findMaterialPpt(sessionId);
  }

  findSession(sessionId: string): Promise<Session | null> {
    return this.queryService.findSession(sessionId);
  }

  findMaterialVideo(sessionId: string): Promise<Material[]> {
    return this.queryService.findMaterialVideo(sessionId);
  }

  findSyllabusMaterialPdf(syllabusId: string): Promise<Material[]> {
    return this.queryService.findSyllabusMaterialPdf(syllabusId);
  }

  findSyllabusMaterialPpt(syllabusId: string): Promise<Material[]> {
    return this.queryService.findSyllabusMaterialPpt(syllabusId);
  }

  findSyllabusMaterialVideo(syllabusId: string): Promise<Material[]> {
    return this.queryService.findSyllabusMaterialVideo(syllabusId);
  }

  findSessionsByCourse(weeksId: string) {
    return this.queryService.findSessionsByCourse(weeksId);
  }

  findMaterialsByTypeAndSession(
    weeksId: string,
    fileType: FileType,
  ): Promise<Material[]> {
    return this.queryService.findMaterialsByTypeAndSession(weeksId, fileType);
  }

  findIdentityMateri(
    fileType: FileType,
    sessionId: string,
  ): Promise<Material[]> {
    return this.queryService.findIdentityMateri(fileType, sessionId);
  }

  findOne(id: string): Promise<Material> {
    return this.queryService.findOne(id);
  }

  findRedirectPath(material: {
    session?: { id: string } | null;
    syllabus?: { id: string } | null;
  }): string {
    return resolveMaterialRedirectPath(material);
  }

  getSessionMaterialIndexViewData(
    sessionId: string,
  ): Promise<SessionMaterialIndexViewData> {
    return this.queryService.getSessionMaterialIndexViewData(sessionId);
  }

  resolveSyllabusCreateForm(
    syllabusId: string,
    jenisFile: string,
  ): Promise<SyllabusCreateFormResult> {
    return this.queryService.resolveSyllabusCreateForm(syllabusId, jenisFile);
  }

  getEditFormViewData(id: string): Promise<MaterialEditFormViewData> {
    return this.queryService.getEditFormViewData(id);
  }

  resolveSessionMaterialViewer(
    fileType: string,
    sessionId: string,
    materialId?: string,
  ): Promise<SessionMaterialViewerResult | null> {
    return this.queryService.resolveSessionMaterialViewer(
      fileType,
      sessionId,
      materialId,
    );
  }

  resolveMaterialDownload(id: string): Promise<MaterialDownloadResult> {
    return this.queryService.resolveMaterialDownload(id);
  }

  // ======================== MUTATIONS & FILE LIFECYCLE ========================

  deleteFile(url: string): Promise<void> {
    return this.mutationService.deleteFile(url);
  }

  create(createMaterialDto: CreateMaterialDto): Promise<Material> {
    return this.mutationService.create(createMaterialDto);
  }

  createSessionPdf(params: CreateSessionPdfParams): Promise<Material> {
    return this.mutationService.createSessionPdf(params);
  }

  createSyllabusPdf(params: CreateSyllabusPdfParams): Promise<Material> {
    return this.mutationService.createSyllabusPdf(params);
  }

  createSessionPpt(params: CreateSessionPptParams): Promise<Material> {
    return this.mutationService.createSessionPpt(params);
  }

  createSyllabusPpt(params: CreateSyllabusPptParams): Promise<Material> {
    return this.mutationService.createSyllabusPpt(params);
  }

  createSessionVideo(
    sessionId: string,
    dto: CreateMaterialDto,
  ): Promise<Material> {
    return this.mutationService.createSessionVideo(sessionId, dto);
  }

  createSyllabusVideo(
    syllabusId: string,
    dto: CreateMaterialDto,
  ): Promise<Material> {
    return this.mutationService.createSyllabusVideo(syllabusId, dto);
  }

  update(id: string, updateMaterialDto: UpdateMaterialDto): Promise<Material> {
    return this.mutationService.update(id, updateMaterialDto);
  }

  updatePdfMaterial(
    params: UpdatePdfMaterialParams,
  ): Promise<MaterialUpdateWorkflowResult> {
    return this.mutationService.updatePdfMaterial(params);
  }

  updatePptMaterial(
    params: UpdatePptMaterialParams,
  ): Promise<MaterialUpdateWorkflowResult> {
    return this.mutationService.updatePptMaterial(params);
  }

  updateVideoMaterial(
    id: string,
    dto: UpdateMaterialDto,
  ): Promise<MaterialUpdateWorkflowResult> {
    return this.mutationService.updateVideoMaterial(id, dto);
  }

  remove(materialId: string): Promise<Material> {
    return this.mutationService.remove(materialId);
  }
}
