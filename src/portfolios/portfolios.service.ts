import { Injectable } from '@nestjs/common';
import { Portofolios } from 'src/entities/portofolios.entity';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioDto } from './dto/update-portfolio.dto';
import {
  extractFirstUploadedAudioUrl,
  extractFirstUploadedImageUrl,
} from './mappers/portfolio.mapper';
import {
  CreatePortfolioWorkflowInput,
  CreatePortfolioWorkflowResult,
  FormCreatePageResult,
  FormEditViewData,
  MyPortfolioViewData,
  PortfolioDetailViewData,
  PortfolioFragmentViewData,
  PortfolioUploadBody,
  RemovePortfolioWorkflowInput,
  RemovePortfolioWorkflowResult,
  UpdatePortfolioWorkflowInput,
  UpdatePortfolioWorkflowResult,
} from './portfolios.types';
import { PortfolioMediaService } from './services/portfolio-media.service';
import { PortfolioMutationService } from './services/portfolio-mutation.service';
import { PortfolioQueryService } from './services/portfolio-query.service';

/**
 * Facade modul portfolio. Mempertahankan seluruh method publik eksisting
 * untuk kompatibilitas modul lain (`courses`) dan mendelegasikan pekerjaan ke
 * sub-service query, mutation, dan media.
 */
@Injectable()
export class PortfoliosService {
  constructor(
    private readonly queryService: PortfolioQueryService,
    private readonly mutationService: PortfolioMutationService,
    private readonly mediaService: PortfolioMediaService,
  ) {}

  // ---------------------------------------------------------------------------
  // Method publik eksisting
  // ---------------------------------------------------------------------------

  create(createPortfolioDto: CreatePortfolioDto) {
    return this.mutationService.create(createPortfolioDto);
  }

  findByCourse(courseId: string, currentUserId?: string) {
    return this.queryService.findByCourse(courseId, currentUserId);
  }

  findCourseForPortfolio(courseId: string) {
    return this.queryService.findCourseForPortfolio(courseId);
  }

  findEnrolledCourses(userId: string) {
    return this.queryService.findEnrolledCourses(userId);
  }

  findPortfolioByUserAndCourse(userId: string, courseId: string) {
    return this.queryService.findPortfolioByUserAndCourse(userId, courseId);
  }

  findCompletedCoursesWithoutPortfolio(userId: string) {
    return this.queryService.findCompletedCoursesWithoutPortfolio(userId);
  }

  isEnrolledInCourse(userId: string, courseId?: string) {
    return this.queryService.isEnrolledInCourse(userId, courseId);
  }

  hasCompletedLearning(userId: string, courseId?: string): Promise<boolean> {
    return this.queryService.hasCompletedLearning(userId, courseId);
  }

  getPortfolioGuide(courseId: string) {
    return this.queryService.getPortfolioGuide(courseId);
  }

  hasPortfolioForCourse(courseId: string): Promise<boolean> {
    return this.queryService.hasPortfolioForCourse(courseId);
  }

  deletePortfolioGuide(courseId: string) {
    return this.mutationService.deletePortfolioGuide(courseId);
  }

  findByUser(userId: string) {
    return this.queryService.findByUser(userId);
  }

  findCategory() {
    return this.queryService.findCategory();
  }

  findCourseTypes() {
    return this.queryService.findCourseTypes();
  }

  findCategoryMyPortfolio(userId: string) {
    return this.queryService.findCategoryMyPortfolio(userId);
  }

  findAll(
    page: number = 1,
    limit: number = 6,
    categoryId?: string,
    courseTypeId?: string,
  ) {
    return this.queryService.findAll(page, limit, categoryId, courseTypeId);
  }

  findOne(portfolioId: string) {
    return this.queryService.findOne(portfolioId);
  }

  findOwnedOne(portfolioId: string, userId?: string) {
    return this.queryService.findOwnedOne(portfolioId, userId);
  }

  deleteFile(url: string) {
    return this.mediaService.deleteFile(url);
  }

  ChangeImageEditorJS(
    isi: string,
    oldFolder: string,
    newFolder: string,
    deleteFileInFolder?: string,
  ): string {
    return this.mediaService.moveContentImages(
      isi,
      oldFolder,
      newFolder,
      deleteFileInFolder,
    );
  }

  update(portfolioId: string, updatePortfolioDto: UpdatePortfolioDto) {
    return this.mutationService.update(portfolioId, updatePortfolioDto);
  }

  deleteUnusedImages(oldImage: string[], newImage: string[]) {
    return this.mediaService.deleteUnusedImages(oldImage, newImage);
  }

  cleanupRemovedContentImages(oldContent: string, newContent: string) {
    return this.mediaService.cleanupRemovedContentImages(
      oldContent,
      newContent,
    );
  }

  remove(portfolio: Portofolios) {
    return this.mutationService.remove(portfolio);
  }

  // ---------------------------------------------------------------------------
  // Workflow controller
  // ---------------------------------------------------------------------------

  getUploadedImageUrl(body?: PortfolioUploadBody): string | undefined {
    return extractFirstUploadedImageUrl(body);
  }

  getUploadedAudioUrl(body?: PortfolioUploadBody): string | undefined {
    return extractFirstUploadedAudioUrl(body);
  }

  createFromRequest(
    input: CreatePortfolioWorkflowInput,
  ): Promise<CreatePortfolioWorkflowResult> {
    return this.mutationService.createFromRequest(input);
  }

  getMyPortfolioViewData(userId: string): Promise<MyPortfolioViewData> {
    return this.queryService.getMyPortfolioViewData(userId);
  }

  resolveFormCreatePage(
    userId?: string,
    courseId?: string,
  ): Promise<FormCreatePageResult> {
    return this.queryService.resolveFormCreatePage(userId, courseId);
  }

  getFragmentData(
    userId?: string,
    courseId?: string,
  ): Promise<PortfolioFragmentViewData | null> {
    return this.queryService.getFragmentData(userId, courseId);
  }

  getFormEditViewData(
    portfolioId: string,
    userId?: string,
    courseId?: string,
  ): Promise<FormEditViewData> {
    return this.queryService.getFormEditViewData(portfolioId, userId, courseId);
  }

  getDetailViewData(
    portfolioId: string,
    courseId?: string,
  ): Promise<PortfolioDetailViewData> {
    return this.queryService.getDetailViewData(portfolioId, courseId);
  }

  updateFromRequest(
    input: UpdatePortfolioWorkflowInput,
  ): Promise<UpdatePortfolioWorkflowResult> {
    return this.mutationService.updateFromRequest(input);
  }

  removeFromRequest(
    input: RemovePortfolioWorkflowInput,
  ): Promise<RemovePortfolioWorkflowResult> {
    return this.mutationService.removeFromRequest(input);
  }
}
