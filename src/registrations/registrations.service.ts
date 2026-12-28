import { Injectable } from '@nestjs/common';
import { Course } from 'src/entities/course.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { CreateRegistrationsDto } from './dto/create-registrations.dto';
import { UpdateRegistrationsDto } from './dto/update-registrations.dto';
import {
  RegistrationSubmitBody,
  SubmitRegistrationResult,
  UpdateRegistrationProcessResult,
} from './registrations.types';
import { RegistrationMediaService } from './services/registration-media.service';
import { RegistrationMutationService } from './services/registration-mutation.service';
import { RegistrationQueryService } from './services/registration-query.service';

@Injectable()
export class RegistrationsService {
  constructor(
    private readonly queryService: RegistrationQueryService,
    private readonly mutationService: RegistrationMutationService,
    private readonly mediaService: RegistrationMediaService,
  ) {}

  async create(createRegistrationDto: CreateRegistrationsDto) {
    return await this.mutationService.create(createRegistrationDto);
  }

  async checkRegistration(userId: string, courseId: string) {
    return await this.queryService.checkRegistration(userId, courseId);
  }

  async checkQuota(courseId: string, existingCourse?: Course): Promise<void> {
    await this.queryService.checkQuota(courseId, existingCourse);
  }

  async countEnrolledStudents(courseId: string): Promise<number> {
    return await this.queryService.countEnrolledStudents(courseId);
  }

  async deleteFile(url: string) {
    await this.mediaService.deleteFile(url);
  }

  async findAll() {
    return await this.queryService.findAll();
  }

  async findRegistration(userId: string) {
    return await this.queryService.findRegistration(userId);
  }

  async findOne(id: string) {
    return await this.queryService.findOne(id);
  }

  async addUserToCourse(userId: string, courseId: string) {
    return await this.mutationService.addUserToCourse(userId, courseId);
  }

  async removeCourseUser(
    userId: string,
    courseId: string,
  ): Promise<UserCourse> {
    return await this.mutationService.removeCourseUser(userId, courseId);
  }

  async update(
    registrationId: string,
    updateRegistrationDto: UpdateRegistrationsDto,
  ) {
    return await this.mutationService.update(
      registrationId,
      updateRegistrationDto,
    );
  }

  async submitRegistration(
    userId: string,
    courseId: string,
    createRegistrationDto: CreateRegistrationsDto,
    body?: RegistrationSubmitBody,
  ): Promise<SubmitRegistrationResult> {
    return await this.mutationService.submitRegistration(
      userId,
      courseId,
      createRegistrationDto,
      body,
    );
  }

  async updateProcessStatus(
    registrationId: string,
    processStatus: string,
    updateRegistrationDto: UpdateRegistrationsDto,
  ): Promise<UpdateRegistrationProcessResult> {
    return await this.mutationService.updateProcessStatus(
      registrationId,
      processStatus,
      updateRegistrationDto,
    );
  }
}
