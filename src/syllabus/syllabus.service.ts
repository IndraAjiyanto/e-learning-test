import { Injectable } from '@nestjs/common';
import { Material } from 'src/entities/materials.entity';
import { CreateSyllabusDto } from './dto/create-syllabus.dto';
import { UpdateSyllabusDto } from './dto/update-syllabus.dto';
import { SyllabusLearningService } from './services/syllabus-learning.service';
import {
  CreateSyllabusQuizInput,
  SyllabusMutationService,
} from './services/syllabus-mutation.service';
import { SyllabusQueryService } from './services/syllabus-query.service';
import type {
  SyllabusAdminDetailViewData,
  SyllabusCreateQuizFormViewData,
  SyllabusEditFormViewData,
  SyllabusLearnDetailResult,
  SyllabusMaterialDownloadResult,
  SyllabusPptViewerResult,
  SyllabusQuizDetailResult,
  SyllabusQuizRemovalResult,
  SyllabusViewer,
} from './syllabus.types';

/**
 * Facade modul silabus. Mempertahankan seluruh method publik lama dan
 * mendelegasikan pekerjaan ke sub-service query, mutation, dan learning.
 */
@Injectable()
export class SyllabusService {
  constructor(
    private readonly queryService: SyllabusQueryService,
    private readonly mutationService: SyllabusMutationService,
    private readonly learningService: SyllabusLearningService,
  ) {}

  // ---------------------------------------------------------------------------
  // Method publik eksisting
  // ---------------------------------------------------------------------------

  findCourseSyllabus(courseId: string): Promise<number> {
    return this.queryService.findCourseSyllabus(courseId);
  }

  getSyllabusNumber(courseId: string): Promise<number> {
    return this.queryService.getSyllabusNumber(courseId);
  }

  create(createSyllabusDto: CreateSyllabusDto, courseId: string) {
    return this.mutationService.create(createSyllabusDto, courseId);
  }

  findByCourse(courseId: string) {
    return this.queryService.findByCourse(courseId);
  }

  findOne(syllabusId: string) {
    return this.queryService.findOne(syllabusId);
  }

  findQuiz(syllabusId: string) {
    return this.queryService.findQuiz(syllabusId);
  }

  findMaterialsByType(syllabusId: string, fileType: Material['fileType']) {
    return this.queryService.findMaterialsByType(syllabusId, fileType);
  }

  findDetailForUser(syllabusId: string, userId: string) {
    return this.queryService.findDetailForUser(syllabusId, userId);
  }

  createQuiz(syllabusId: string, createQuizDto: CreateSyllabusQuizInput) {
    return this.mutationService.createQuiz(syllabusId, createQuizDto);
  }

  isSyllabusCompleted(syllabusId: string): Promise<boolean> {
    return this.queryService.isSyllabusCompleted(syllabusId);
  }

  update(id: string, updateSyllabusDto: UpdateSyllabusDto) {
    return this.mutationService.update(id, updateSyllabusDto);
  }

  remove(id: string) {
    return this.mutationService.remove(id);
  }

  // ---------------------------------------------------------------------------
  // Workflow controller
  // ---------------------------------------------------------------------------

  getEditFormViewData(id: string): Promise<SyllabusEditFormViewData | null> {
    return this.queryService.getEditFormViewData(id);
  }

  getCreateQuizFormViewData(
    id: string,
  ): Promise<SyllabusCreateQuizFormViewData | null> {
    return this.queryService.getCreateQuizFormViewData(id);
  }

  getAdminDetailViewData(
    syllabusId: string,
  ): Promise<SyllabusAdminDetailViewData | null> {
    return this.queryService.getAdminDetailViewData(syllabusId);
  }

  resolveQuizDetailPage(id: string): Promise<SyllabusQuizDetailResult> {
    return this.queryService.resolveQuizDetailPage(id);
  }

  removeQuiz(quizId: string): Promise<SyllabusQuizRemovalResult> {
    return this.mutationService.removeQuiz(quizId);
  }

  resolveLearnDetailPage(
    syllabusId: string,
    viewer: SyllabusViewer,
  ): Promise<SyllabusLearnDetailResult> {
    return this.learningService.resolveLearnDetailPage(syllabusId, viewer);
  }

  resolvePptViewerPage(
    syllabusId: string,
    materialId: string | undefined,
    viewer: SyllabusViewer,
  ): Promise<SyllabusPptViewerResult> {
    return this.learningService.resolvePptViewerPage(
      syllabusId,
      materialId,
      viewer,
    );
  }

  resolveLearnMaterialDownload(
    syllabusId: string,
    materialId: string,
    viewer: SyllabusViewer,
  ): Promise<SyllabusMaterialDownloadResult> {
    return this.learningService.resolveMaterialDownload(
      syllabusId,
      materialId,
      viewer,
    );
  }
}
