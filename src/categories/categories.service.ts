import { Injectable } from '@nestjs/common';
import {
  CategoryEditFormViewData,
  CategoryFormViewData,
  CategoryImageDimensionOptions,
  CategoryImageValidationOptions,
  CategoryProgramPageResult,
  CategoryUploadedFilesMap,
} from './categories.types';
import { CreateCategoriesDto } from './dto/create-categories.dto';
import { UpdateCategoriesDto } from './dto/update-categories.dto';
import { CategoryMediaService } from './services/category-media.service';
import { CategoryMutationService } from './services/category-mutation.service';
import { CategoryQueryService } from './services/category-query.service';

/**
 * Facade modul kategori. Mempertahankan seluruh method publik lama dan
 * mendelegasikan pekerjaan ke sub-service query, mutation, dan media.
 */
@Injectable()
export class CategoriesService {
  constructor(
    private readonly queryService: CategoryQueryService,
    private readonly mutationService: CategoryMutationService,
    private readonly mediaService: CategoryMediaService,
  ) {}

  // ---------------------------------------------------------------------------
  // Method publik eksisting
  // ---------------------------------------------------------------------------

  count() {
    return this.queryService.count();
  }

  getTakenNumbers(excludeId?: string) {
    return this.queryService.getTakenNumbers(excludeId);
  }

  getTakenCategoryNames(excludeId?: string): Promise<string[]> {
    return this.queryService.getTakenCategoryNames(excludeId);
  }

  create(createCategoriesDto: CreateCategoriesDto) {
    return this.mutationService.create(createCategoriesDto);
  }

  findOneCategory(categoryName: string) {
    return this.queryService.findOneCategory(categoryName);
  }

  findCourseTypes() {
    return this.queryService.findCourseTypes();
  }

  findAll() {
    return this.queryService.findAll();
  }

  findOne(categoryId: string) {
    return this.queryService.findOne(categoryId);
  }

  findCourseByCategory(categoryId: string) {
    return this.queryService.findCourseByCategory(categoryId);
  }

  findCourseByCategoryAll(categoryId: string) {
    return this.queryService.findCourseByCategoryAll(categoryId);
  }

  findCourseByCourseType(typeId: string) {
    return this.queryService.findCourseByCourseType(typeId);
  }

  findBenefitByCategory(categoryId: string) {
    return this.queryService.findBenefitByCategory(categoryId);
  }

  findFaqByCategory(categoryId: string) {
    return this.queryService.findFaqByCategory(categoryId);
  }

  findAlumniByCategory(categoryId: string) {
    return this.queryService.findAlumniByCategory(categoryId);
  }

  findGalleryByCategory(categoryId: string) {
    return this.queryService.findGalleryByCategory(categoryId);
  }

  findPortfolioByCategory(categoryId: string) {
    return this.queryService.findPortfolioByCategory(categoryId);
  }

  update(categoryId: string, updateCategoriesDto: UpdateCategoriesDto) {
    return this.mutationService.update(categoryId, updateCategoriesDto);
  }

  deleteFile(url: string) {
    return this.mediaService.deleteFile(url);
  }

  validateImage(
    file: Express.Multer.File,
    options: CategoryImageValidationOptions,
  ) {
    return this.mediaService.validateImage(file, options);
  }

  validateImageDimensions(
    file: Express.Multer.File,
    options: CategoryImageDimensionOptions,
  ) {
    return this.mediaService.validateImageDimensions(file, options);
  }

  saveFile(file: Express.Multer.File, folder: string): Promise<string> {
    return this.mediaService.saveFile(file, folder);
  }

  remove(categoryId: string) {
    return this.mutationService.remove(categoryId);
  }

  removeMany(ids: string[]) {
    return this.mutationService.removeMany(ids);
  }

  // ---------------------------------------------------------------------------
  // Workflow controller
  // ---------------------------------------------------------------------------

  getCreateFormViewData(): Promise<CategoryFormViewData> {
    return this.queryService.getCreateFormViewData();
  }

  getEditFormViewData(categoryId: string): Promise<CategoryEditFormViewData> {
    return this.queryService.getEditFormViewData(categoryId);
  }

  getProgramPageViewData(
    categoryName: string,
  ): Promise<CategoryProgramPageResult> {
    return this.queryService.getProgramPageViewData(categoryName);
  }

  createWithFiles(
    createCategoriesDto: CreateCategoriesDto,
    files?: CategoryUploadedFilesMap | null,
  ) {
    return this.mutationService.createWithFiles(createCategoriesDto, files);
  }

  updateWithFiles(
    categoryId: string,
    updateCategoriesDto: UpdateCategoriesDto,
    files?: CategoryUploadedFilesMap | null,
  ) {
    return this.mutationService.updateWithFiles(
      categoryId,
      updateCategoriesDto,
      files,
    );
  }

  removeManyFromRawIds(rawIds: unknown) {
    return this.mutationService.removeManyFromRawIds(rawIds);
  }
}
