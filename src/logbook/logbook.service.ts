import { Injectable } from '@nestjs/common';
import { Course } from 'src/entities/course.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { Session } from 'src/entities/session.entity';
import { ProcessStatus } from 'src/entities/types/process-status';
import { User } from 'src/entities/user.entity';
import { CreateLogbookDto } from './dto/create-logbook.dto';
import { UpdateLogbookDto } from './dto/update-logbook.dto';
import {
  LogbookActor,
  LogbookProcessUpdateResult,
  LogbookSubmitResult,
  LogbookUpdateResult,
  LogbookUploadBody,
  UpdateDocumentationOptions,
} from './logbook.types';
import { LogbookMediaService } from './services/logbook-media.service';
import { LogbookMutationService } from './services/logbook-mutation.service';
import { LogbookProgressService } from './services/logbook-progress.service';
import { LogbookQueryService } from './services/logbook-query.service';

/**
 * Facade modul logbook. Seluruh method publik lama dipertahankan; logika
 * dibagi ke sub-service query, mutation, progress, dan media.
 */
@Injectable()
export class LogbookService {
  constructor(
    private readonly queryService: LogbookQueryService,
    private readonly mutationService: LogbookMutationService,
    private readonly progressService: LogbookProgressService,
    private readonly mediaService: LogbookMediaService,
  ) {}

  async create(createLogbookDto: CreateLogbookDto): Promise<Logbook> {
    return await this.mutationService.create(createLogbookDto);
  }

  async submitLogbook(
    sessionId: string,
    dto: CreateLogbookDto,
    actor: LogbookActor | null | undefined,
    uploadBody?: LogbookUploadBody | null,
  ): Promise<LogbookSubmitResult> {
    return await this.mutationService.submitLogbook(
      sessionId,
      dto,
      actor,
      uploadBody,
    );
  }

  async findByUser(userId: string): Promise<Logbook[]> {
    return await this.queryService.findByUser(userId);
  }

  async findLogBook(userId: string, courseId: string): Promise<Logbook[]> {
    return await this.queryService.findLogBook(userId, courseId);
  }

  async findCourseByUser(userId: string): Promise<Course[]> {
    return await this.queryService.findCourseByUser(userId);
  }

  async findAllCourses(): Promise<Course[]> {
    return await this.queryService.findAllCourses();
  }

  async findAll(): Promise<Logbook[]> {
    return await this.queryService.findAll();
  }

  async findMentorLogbook(): Promise<MentorLogbook[]> {
    return await this.queryService.findMentorLogbook();
  }

  async findUsers(sessionId: string): Promise<User[]> {
    return await this.queryService.findUsers(sessionId);
  }

  async findSession(sessionId: string): Promise<Session> {
    return await this.queryService.findSession(sessionId);
  }

  async deleteFile(url: string): Promise<void> {
    await this.mediaService.deleteFile(url);
  }

  async findOne(logbookId: string): Promise<Logbook> {
    return await this.queryService.findOne(logbookId);
  }

  async logbookEnabledForSession(sessionId: string): Promise<boolean> {
    return await this.queryService.logbookEnabledForSession(sessionId);
  }

  async logbookEnabledForCourse(courseId: string): Promise<boolean> {
    return await this.queryService.logbookEnabledForCourse(courseId);
  }

  async findCapstoneProjects(kategoriId?: string): Promise<Logbook[]> {
    return await this.queryService.findCapstoneProjects(kategoriId);
  }

  async update(
    logbookId: string,
    updateLogbookDto: UpdateLogbookDto,
  ): Promise<Logbook> {
    return await this.mutationService.update(logbookId, updateLogbookDto);
  }

  async updateWithDocumentation(
    logbookId: string,
    dto: UpdateLogbookDto,
    actor: LogbookActor | null | undefined,
    options: UpdateDocumentationOptions,
  ): Promise<LogbookUpdateResult> {
    return await this.mutationService.updateWithDocumentation(
      logbookId,
      dto,
      actor,
      options,
    );
  }

  async updateProcessStatus(
    logbookId: string,
    dto: UpdateLogbookDto,
    process: ProcessStatus,
  ): Promise<LogbookProcessUpdateResult> {
    return await this.mutationService.updateProcessStatus(
      logbookId,
      dto,
      process,
    );
  }

  async canDeleteLogbook(logbook: Logbook): Promise<boolean> {
    return await this.progressService.canDeleteLogbook(logbook);
  }

  async remove(logbookId: string): Promise<void> {
    await this.mutationService.remove(logbookId);
  }

  async removeWithAssets(logbookId: string): Promise<void> {
    await this.mutationService.removeWithAssets(logbookId);
  }
}
