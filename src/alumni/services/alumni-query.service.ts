import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import { Repository } from 'typeorm';
import {
  AlumniCreateByCategoryViewData,
  AlumniEditByCategoryViewData,
  AlumniFilterQuery,
  AlumniFilterResult,
  AlumniPaginatedResponse,
} from '../alumni.types';
import {
  buildAlumniPaginatedResponse,
  clampAlumniPagination,
} from '../mappers/alumni.mapper';

@Injectable()
export class AlumniQueryService {
  constructor(
    @InjectRepository(Alumni)
    private readonly alumniRepository: Repository<Alumni>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
  ) {}

  async findAll(): Promise<Alumni[]> {
    return await this.alumniRepository.find({ relations: ['course'] });
  }

  async findAllCourses(): Promise<Course[]> {
    return await this.courseRepository.find();
  }

  async findCourseByKategori(categoryId: string): Promise<Course[]> {
    return await this.courseRepository.find({
      where: { category: { id: categoryId } },
    });
  }

  async findOne(alumniId: string): Promise<Alumni> {
    const alumni = await this.alumniRepository.findOne({
      where: { id: alumniId },
      relations: ['course', 'course.category'],
    });
    if (!alumni) {
      throw new NotFoundException('Alumni not found');
    }
    return alumni;
  }

  async getCreateByCategoryFormViewData(
    categoryId: string,
  ): Promise<AlumniCreateByCategoryViewData> {
    const course = await this.findCourseByKategori(categoryId);
    return { course };
  }

  async getEditByCategoryFormViewData(
    alumniId: string,
  ): Promise<AlumniEditByCategoryViewData> {
    const alumni = await this.findOne(alumniId);
    const course = await this.findCourseByKategori(alumni.course.category.id);
    return { alumni, course };
  }

  async filterAlumni(
    kategoriId?: string,
    courseId?: string,
    search?: string,
    page = 1,
    limit = 6,
  ): Promise<AlumniFilterResult> {
    let query = this.alumniRepository
      .createQueryBuilder('alumni')
      .leftJoinAndSelect('alumni.kelas', 'kelas')
      .leftJoinAndSelect('kelas.kategori', 'kategori');

    // Filter by kelas first (most specific)
    if (courseId) {
      query = query.where('alumni.kelas_id = :courseId', { courseId });
    }
    // Then by kategori (if no kelas specified)
    else if (kategoriId) {
      query = query.where('kelas.kategori_id = :kategoriId', { kategoriId });
    }

    // Search filter
    if (search && search.trim()) {
      const searchLower = `%${search.toLowerCase()}%`;
      query = query.andWhere(
        '(LOWER(alumni.nama) LIKE :search OR LOWER(alumni.posisi_sekarang) LIKE :search)',
        { search: searchLower },
      );
    }

    // Order by ID descending
    query = query.orderBy('alumni.createdAt', 'DESC');

    const { page: safePage, limit: safeLimit } = clampAlumniPagination(
      page,
      limit,
    );

    // Pagination
    const skip = (safePage - 1) * safeLimit;
    query = query.skip(skip).take(safeLimit);

    const [data, total] = await query.getManyAndCount();

    return {
      data,
      total,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(total / safeLimit),
    };
  }

  async getFilteredAlumniResponse(
    filter: AlumniFilterQuery,
  ): Promise<AlumniPaginatedResponse> {
    const result = await this.filterAlumni(
      filter.categoryId,
      filter.courseId,
      filter.search,
      filter.page,
      filter.limit,
    );
    return buildAlumniPaginatedResponse(result);
  }
}
