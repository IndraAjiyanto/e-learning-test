import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import { Repository } from 'typeorm';
import { AlumniUploadBody } from '../alumni.types';
import { CreateAlumnusDto } from '../dto/create-alumnus.dto';
import { UpdateAlumnusDto } from '../dto/update-alumnus.dto';
import {
  extractUploadedProfileUrl,
  resolveAlumniRating,
} from '../mappers/alumni.mapper';
import { AlumniMediaService } from './alumni-media.service';
import { AlumniQueryService } from './alumni-query.service';

@Injectable()
export class AlumniMutationService {
  constructor(
    @InjectRepository(Alumni)
    private readonly alumniRepository: Repository<Alumni>,
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
    private readonly queryService: AlumniQueryService,
    private readonly mediaService: AlumniMediaService,
  ) {}

  async create(createAlumnusDto: CreateAlumnusDto): Promise<void> {
    const course = await this.courseRepository.findOne({
      where: { id: createAlumnusDto.courseId },
    });
    if (!course) {
      throw new NotFoundException('Program not found');
    }

    const alumni = this.alumniRepository.create({
      ...createAlumnusDto,
      rating: resolveAlumniRating(createAlumnusDto.rating),
      course,
    });
    await this.alumniRepository.save(alumni);
  }

  async createWithProfile(
    createAlumnusDto: CreateAlumnusDto,
    uploadBody?: AlumniUploadBody | null,
    courseIdOverride?: string,
  ): Promise<void> {
    const profileUrl = extractUploadedProfileUrl(uploadBody);
    const payload: CreateAlumnusDto = {
      ...createAlumnusDto,
      profile: profileUrl,
      ...(courseIdOverride !== undefined ? { courseId: courseIdOverride } : {}),
    };

    try {
      await this.create(payload);
    } catch (error) {
      if (profileUrl) {
        await this.mediaService.deleteFile(profileUrl);
      }
      throw error;
    }
  }

  private async applyUpdate(
    alumni: Alumni,
    updateAlumnusDto: UpdateAlumnusDto,
  ): Promise<Alumni> {
    const { courseId, rating, ...rest } = updateAlumnusDto;
    Object.assign(alumni, rest);

    // Rating tidak dikirim bila form versi lama atau pemanggil lain tidak
    // menyertakannya — dalam hal itu nilai tersimpan dibiarkan, bukan di-overwrite.
    if (rating !== undefined) {
      alumni.rating = resolveAlumniRating(rating);
    }

    if (courseId) {
      const course = await this.courseRepository.findOne({
        where: { id: courseId },
      });
      if (!course) {
        throw new NotFoundException('Program not found');
      }
      alumni.course = course;
    }

    return await this.alumniRepository.save(alumni);
  }

  async update(
    alumniId: string,
    updateAlumnusDto: UpdateAlumnusDto,
  ): Promise<Alumni> {
    const alumni = await this.queryService.findOne(alumniId);
    return await this.applyUpdate(alumni, updateAlumnusDto);
  }

  async updateWithProfile(
    alumniId: string,
    updateAlumnusDto: UpdateAlumnusDto,
    hasNewProfile: boolean,
    uploadBody?: AlumniUploadBody | null,
  ): Promise<Alumni> {
    const uploadedProfileUrl = extractUploadedProfileUrl(uploadBody);

    try {
      const alumni = await this.queryService.findOne(alumniId);
      const oldProfile = alumni.profile;

      const payload: UpdateAlumnusDto = hasNewProfile
        ? { ...updateAlumnusDto, profile: uploadedProfileUrl }
        : { ...updateAlumnusDto };

      const updated = await this.applyUpdate(alumni, payload);

      if (hasNewProfile && oldProfile && oldProfile !== uploadedProfileUrl) {
        await this.mediaService.deleteFile(oldProfile);
      }

      return updated;
    } catch (error) {
      if (hasNewProfile && uploadedProfileUrl) {
        await this.mediaService.deleteFile(uploadedProfileUrl);
      }
      throw error;
    }
  }

  async remove(alumniId: string): Promise<Alumni> {
    const alumni = await this.queryService.findOne(alumniId);
    return await this.alumniRepository.remove(alumni);
  }

  async removeWithAssets(alumniId: string): Promise<Alumni> {
    const alumni = await this.queryService.findOne(alumniId);
    const oldProfile = alumni.profile;
    const removed = await this.alumniRepository.remove(alumni);
    await this.mediaService.deleteFile(oldProfile);
    return removed;
  }
}
