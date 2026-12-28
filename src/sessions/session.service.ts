import { Injectable } from '@nestjs/common';
import { CreateSessionDto } from './dto/create-session.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import { SessionMutationService } from './services/session-mutation.service';
import { SessionQueryService } from './services/session-query.service';
import {
  SessionActionResult,
  SessionDetailViewData,
  SessionEditFormViewData,
} from './sessions.types';

@Injectable()
export class SessionService {
  constructor(
    private readonly queryService: SessionQueryService,
    private readonly mutationService: SessionMutationService,
  ) {}

  async create(createSessionDto: CreateSessionDto) {
    return await this.mutationService.create(createSessionDto);
  }

  async findCourse(courseId: string) {
    return await this.queryService.findCourse(courseId);
  }

  async findAllCourses() {
    return await this.queryService.findAllCourses();
  }

  async findWeekSessions(weeksId: string): Promise<number> {
    return await this.queryService.findWeekSessions(weeksId);
  }

  async findSessionByUser(sessionId: string, userId: string) {
    return await this.queryService.findSessionByUser(sessionId, userId);
  }

  async findSession(weeksId: string) {
    return await this.queryService.findSession(weeksId);
  }

  async findFinalSessions(courseId: string) {
    return await this.queryService.findFinalSessions(courseId);
  }

  async findSyllabus(courseId: string) {
    return await this.queryService.findSyllabus(courseId);
  }

  async findLastSession(weeksId: string) {
    return await this.queryService.findLastSession(weeksId);
  }

  async findTotalSession(courseId: string) {
    return await this.queryService.findTotalSession(courseId);
  }

  async getNextOrder(weeksId: string) {
    return await this.queryService.getNextOrder(weeksId);
  }

  async findStudentsInCourse(courseId: string, sessionId: string) {
    return await this.queryService.findStudentsInCourse(courseId, sessionId);
  }

  async findSessionAttendances(sessionId: string) {
    return await this.queryService.findSessionAttendances(sessionId);
  }

  async findQuestions(sessionId: string) {
    return await this.queryService.findQuestions(sessionId);
  }

  async findLogBook(sessionId: string) {
    return await this.queryService.findLogBook(sessionId);
  }

  async findLogBookMentor(sessionId: string) {
    return await this.queryService.findLogBookMentor(sessionId);
  }

  async findTugas(sessionId: string) {
    return await this.queryService.findTugas(sessionId);
  }

  async findOne(id: string) {
    return await this.queryService.findOne(id);
  }

  async hasCompletedUser(sessionId: string): Promise<boolean> {
    return await this.queryService.hasCompletedUser(sessionId);
  }

  async update(id: string, updateSessionDto: UpdateSessionDto) {
    return await this.mutationService.update(id, updateSessionDto);
  }

  async remove(sessionId: string, weeksId: string) {
    return await this.mutationService.remove(sessionId, weeksId);
  }

  async createForWeek(
    createSessionDto: CreateSessionDto,
    weeksIdOverride?: string,
  ): Promise<SessionActionResult> {
    return await this.mutationService.createForWeek(
      createSessionDto,
      weeksIdOverride,
    );
  }

  async getEditFormViewData(id: string): Promise<SessionEditFormViewData> {
    return await this.queryService.getEditFormViewData(id);
  }

  async getDetailViewData(sessionId: string): Promise<SessionDetailViewData> {
    return await this.queryService.getDetailViewData(sessionId);
  }

  async findSessionMaterialPdf(sessionId: string) {
    return await this.queryService.findSessionMaterialPdf(sessionId);
  }

  async findSessionMaterialVideo(sessionId: string) {
    return await this.queryService.findSessionMaterialVideo(sessionId);
  }

  async findSessionMaterialPpt(sessionId: string) {
    return await this.queryService.findSessionMaterialPpt(sessionId);
  }

  async updateForWeek(
    sessionId: string,
    updateSessionDto: UpdateSessionDto,
  ): Promise<SessionActionResult> {
    return await this.mutationService.updateForWeek(
      sessionId,
      updateSessionDto,
    );
  }

  async removeForWeek(
    sessionId: string,
    weeksId: string,
  ): Promise<SessionActionResult> {
    return await this.mutationService.removeForWeek(sessionId, weeksId);
  }
}
