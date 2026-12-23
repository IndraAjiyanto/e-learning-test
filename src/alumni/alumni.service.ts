import { Injectable } from '@nestjs/common';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import {
  AlumniCreateByCategoryViewData,
  AlumniEditByCategoryViewData,
  AlumniFilterResult,
  AlumniPaginatedResponse,
  AlumniUploadBody,
  RawAlumniFilterQuery,
} from './alumni.types';
import { CreateAlumnusDto } from './dto/create-alumnus.dto';
import { UpdateAlumnusDto } from './dto/update-alumnus.dto';
import { parseAlumniFilterQuery } from './mappers/alumni.mapper';
import { AlumniMediaService } from './services/alumni-media.service';
import { AlumniMutationService } from './services/alumni-mutation.service';
import { AlumniQueryService } from './services/alumni-query.service';

@Injectable()
export class AlumniService {
  constructor(
    private readonly queryService: AlumniQueryService,
    private readonly mutationService: AlumniMutationService,
    private readonly mediaService: AlumniMediaService,
  ) {}

  async create(createAlumnusDto: CreateAlumnusDto): Promise<void> {
    await this.mutationService.create(createAlumnusDto);
  }

  async createWithProfile(
    createAlumnusDto: CreateAlumnusDto,
    uploadBody?: AlumniUploadBody | null,
    courseIdOverride?: string,
  ): Promise<void> {
    await this.mutationService.createWithProfile(
      createAlumnusDto,
      uploadBody,
      courseIdOverride,
    );
  }

  async findAll(): Promise<Alumni[]> {
    return await this.queryService.findAll();
  }

  async findAllCourses(): Promise<Course[]> {
    return await this.queryService.findAllCourses();
  }

  async findCourseByKategori(categoryId: string): Promise<Course[]> {
    return await this.queryService.findCourseByKategori(categoryId);
  }

  async findOne(alumniId: string): Promise<Alumni> {
    return await this.queryService.findOne(alumniId);
  }

  async getCreateByCategoryFormViewData(
    categoryId: string,
  ): Promise<AlumniCreateByCategoryViewData> {
    return await this.queryService.getCreateByCategoryFormViewData(categoryId);
  }

  async getEditByCategoryFormViewData(
    alumniId: string,
  ): Promise<AlumniEditByCategoryViewData> {
    return await this.queryService.getEditByCategoryFormViewData(alumniId);
  }

  async deleteFile(url: string): Promise<void> {
    await this.mediaService.deleteFile(url);
  }

  async update(
    alumniId: string,
    updateAlumnusDto: UpdateAlumnusDto,
  ): Promise<Alumni> {
    return await this.mutationService.update(alumniId, updateAlumnusDto);
  }

  async updateWithProfile(
    alumniId: string,
    updateAlumnusDto: UpdateAlumnusDto,
    hasNewProfile: boolean,
    uploadBody?: AlumniUploadBody | null,
  ): Promise<Alumni> {
    return await this.mutationService.updateWithProfile(
      alumniId,
      updateAlumnusDto,
      hasNewProfile,
      uploadBody,
    );
  }

  async remove(alumniId: string): Promise<Alumni> {
    return await this.mutationService.remove(alumniId);
  }

  async removeWithAssets(alumniId: string): Promise<Alumni> {
    return await this.mutationService.removeWithAssets(alumniId);
  }

  async filterAlumni(
    kategoriId?: string,
    courseId?: string,
    search?: string,
    page = 1,
    limit = 6,
  ): Promise<AlumniFilterResult> {
    return await this.queryService.filterAlumni(
      kategoriId,
      courseId,
      search,
      page,
      limit,
    );
  }

  async getFilteredAlumniResponse(
    rawQuery: RawAlumniFilterQuery,
  ): Promise<AlumniPaginatedResponse> {
    const filter = parseAlumniFilterQuery(rawQuery);
    return await this.queryService.getFilteredAlumniResponse(filter);
  }
}
