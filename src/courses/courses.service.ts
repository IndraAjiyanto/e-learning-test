import { Injectable } from '@nestjs/common';
import { CreateCoursesDto } from './dto/create-courses.dto';
import { UpdateCoursesDto } from './dto/update-courses.dto';
import { Course } from 'src/entities/course.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { Payment } from 'src/entities/payment.entity';
import { CourseStatus } from 'src/entities/types/course-status';
import { CourseCatalogService } from './services/course-catalog.service';
import { CourseLearningService } from './services/course-learning.service';
import { CourseAdminService } from './services/course-admin.service';

/**
 * Facade service untuk modul Courses.
 *
 * Logika bisnis dipecah ke tiga domain sub-service agar mudah dipelihara:
 * - `CourseCatalogService`: Katalog publik, pencarian kategori/tipe/teknologi, & atribut detail program.
 * - `CourseLearningService`: Enrolment peserta, progres minggu/sesi/silabus, kuis, & statistik belajar.
 * - `CourseAdminService`: CRUD program, lifecycle status, penguncian struktur belajar, mentor, & rekap transaksi admin.
 */
@Injectable()
export class CoursesService {
  constructor(
    private readonly catalogService: CourseCatalogService,
    private readonly learningService: CourseLearningService,
    private readonly adminService: CourseAdminService,
  ) {}

  // ======================== CATALOG & DISCOVERY ========================

  findOneCategory(categoryId: string) {
    return this.catalogService.findOneCategory(categoryId);
  }

  findCategory() {
    return this.catalogService.findCategory();
  }

  findCourseTypes() {
    return this.catalogService.findCourseTypes();
  }

  findTechnologies() {
    return this.catalogService.findTechnologies();
  }

  findCourseTechnologies(courseId: string) {
    return this.catalogService.findCourseTechnologies(courseId);
  }

  findAll() {
    return this.catalogService.findAll();
  }

  findAllLaunch() {
    return this.catalogService.findAllLaunch();
  }

  findAllCourses() {
    return this.catalogService.findAllCourses();
  }

  allClassExcept(courseId: string) {
    return this.catalogService.allClassExcept(courseId);
  }

  findOneCourse(courseId: string) {
    return this.catalogService.findOneCourse(courseId);
  }

  findOneUserCourse(courseId: string) {
    return this.catalogService.findOneUserCourse(courseId);
  }

  findOneUserLaunchCourse(courseId: string) {
    return this.catalogService.findOneUserLaunchCourse(courseId);
  }

  findMentor(courseId: string) {
    return this.catalogService.findMentor(courseId);
  }

  findCourseMentors(courseId: string) {
    return this.catalogService.findCourseMentors(courseId);
  }

  findCourseQuestions(courseId: string) {
    return this.catalogService.findCourseQuestions(courseId);
  }

  findProgramBenefit(courseId: string) {
    return this.catalogService.findProgramBenefit(courseId);
  }

  findCourseParticipants(courseId: string) {
    return this.catalogService.findCourseParticipants(courseId);
  }

  findCourseFlows(courseId: string) {
    return this.catalogService.findCourseFlows(courseId);
  }

  findCourseInstallments(courseId: string) {
    return this.catalogService.findCourseInstallments(courseId);
  }

  findNo(courseId: string) {
    return this.catalogService.findNo(courseId);
  }

  findCourseAlumni(courseId: string) {
    return this.catalogService.findCourseAlumni(courseId);
  }

  findCoursePortfolios(courseId: string) {
    return this.catalogService.findCoursePortfolios(courseId);
  }

  getCourseInstallmentSummary(courseId: string) {
    return this.catalogService.getCourseInstallmentSummary(courseId);
  }

  getDetailProgramFragmentData(userId: string, courseId?: string) {
    return this.catalogService.getDetailProgramFragmentData(userId, courseId);
  }

  getAuthenticatedProgramDetailView(courseId: string, userId: string) {
    return this.catalogService.getAuthenticatedProgramDetailView(
      courseId,
      userId,
    );
  }

  getPublicProgramDetailView(courseId: string, userId?: string) {
    return this.catalogService.getPublicProgramDetailView(courseId, userId);
  }

  // ======================== STUDENT LEARNING & ENROLLMENT ========================

  addUserToCourse(userId: string, courseId: string) {
    return this.learningService.addUserToCourse(userId, courseId);
  }

  removeMultipleCourseUsers(userIds: string[], courseId: string) {
    return this.learningService.removeMultipleCourseUsers(userIds, courseId);
  }

  removeMultipleCourseUsersByRawIds(rawIds: unknown, courseId: string) {
    return this.learningService.removeMultipleCourseUsersByRawIds(
      rawIds,
      courseId,
    );
  }

  removeCourseUser(userId: string, courseId: string) {
    return this.learningService.removeCourseUser(userId, courseId);
  }

  sumStudent(courseId: string) {
    return this.learningService.sumStudent(courseId);
  }

  findUserActivePayment(
    userId: string,
    courseId: string,
  ): Promise<Payment | null> {
    return this.learningService.findUserActivePayment(userId, courseId);
  }

  checkUserInCourse(courseId: string, userId: string) {
    return this.learningService.checkUserInCourse(courseId, userId);
  }

  getUserCourseRelation(userId: string, courseId: string) {
    return this.learningService.getUserCourseRelation(userId, courseId);
  }

  findOnePortfolio(userId: string, courseId: string) {
    return this.learningService.findOnePortfolio(userId, courseId);
  }

  findMyCourse(userId: string) {
    return this.learningService.findMyCourse(userId);
  }

  findCompletedCoursesByUser(userId: string) {
    return this.learningService.findCompletedCoursesByUser(userId);
  }

  findCategoryMyProgram(userId: string) {
    return this.learningService.findCategoryMyProgram(userId);
  }

  findMyProgramCourseTypes(userId: string) {
    return this.learningService.findMyProgramCourseTypes(userId);
  }

  findWeeks(courseId: string, userId: string) {
    return this.learningService.findWeeks(courseId, userId);
  }

  findLastWeek(courseId: string) {
    return this.learningService.findLastWeek(courseId);
  }

  findQuiz(weeksId: string, userId: string) {
    return this.learningService.findQuiz(weeksId, userId);
  }

  findSession(weeksId: string, userId: string) {
    return this.learningService.findSession(weeksId, userId);
  }

  findSessionDetail(sessionId: string, userId: string) {
    return this.learningService.findSessionDetail(sessionId, userId);
  }

  findLearningStats(courseId: string, userId: string) {
    return this.learningService.findLearningStats(courseId, userId);
  }

  findWeekSummaries(courseId?: string, userId?: string) {
    return this.learningService.findWeekSummaries(courseId, userId);
  }

  findSyllabusForUser(courseId: string, userId: string) {
    return this.learningService.findSyllabusForUser(courseId, userId);
  }

  getCourseUserProgress(courseId: string, userId: string) {
    return this.learningService.getCourseUserProgress(courseId, userId);
  }

  getCourseUserProgressJson(courseId: string, userId: string) {
    return this.learningService.getCourseUserProgressJson(courseId, userId);
  }

  getCourseAllUsersProgress(courseId: string) {
    return this.learningService.getCourseAllUsersProgress(courseId);
  }

  getMyProgramShellData(
    targetUserId: string,
    currentUserId: string,
    query: { courseId?: string; tab?: string },
  ) {
    return this.learningService.getMyProgramShellData(
      targetUserId,
      currentUserId,
      query,
    );
  }

  getStartLearningFragmentView(userId: string, courseId?: string) {
    return this.learningService.getStartLearningFragmentView(userId, courseId);
  }

  getPortfolioGuideFragmentData(userId: string, courseId?: string) {
    return this.learningService.getPortfolioGuideFragmentData(userId, courseId);
  }

  getAssignmentFragmentData(userId: string, courseId?: string) {
    return this.learningService.getAssignmentFragmentData(userId, courseId);
  }

  getWeeklyTabFragmentData(userId: string, courseId?: string) {
    return this.learningService.getWeeklyTabFragmentData(userId, courseId);
  }

  getSessionDetailViewData(sessionId: string, userId: string) {
    return this.learningService.getSessionDetailViewData(sessionId, userId);
  }

  // ======================== ADMIN, LIFECYCLE & MENTORING ========================

  findOne(courseId: string) {
    return this.adminService.findOne(courseId);
  }

  findOneAdminCourse(courseId: string) {
    return this.adminService.findOneAdminCourse(courseId);
  }

  create(createCourseDto: CreateCoursesDto) {
    return this.adminService.create(createCourseDto);
  }

  ensureSyllabusContainer(course: Course): Promise<Weeks | null> {
    return this.adminService.ensureSyllabusContainer(course);
  }

  createMentoring(userId: string | string[], courseId: string) {
    if (Array.isArray(userId)) {
      return this.syncMentorings(userId, courseId);
    }
    return this.adminService.createMentoring(userId, courseId);
  }

  syncMentorings(userIds: string[], courseId: string) {
    return this.adminService.syncMentorings(userIds, courseId);
  }

  updateMentoring(userId: string | string[], courseId: string) {
    const ids = Array.isArray(userId) ? userId : [userId];
    return this.syncMentorings(ids, courseId);
  }

  findMentoring() {
    return this.adminService.findMentoring();
  }

  findCourseByMentoring(userId: string) {
    return this.adminService.findCourseByMentoring(userId);
  }

  findCourseMentoring(courseId: string) {
    return this.adminService.findCourseMentoring(courseId);
  }

  findUser() {
    return this.adminService.findUser();
  }

  findStudent(id: string) {
    return this.adminService.findStudent(id);
  }

  findCourseUsers(courseId: string) {
    return this.adminService.findCourseUsers(courseId);
  }

  findCourseWeeks(courseId: string) {
    return this.adminService.findCourseWeeks(courseId);
  }

  findMentorLogbook(courseId: string) {
    return this.adminService.findMentorLogbook(courseId);
  }

  findLogBookUser(courseId: string) {
    return this.adminService.findLogBookUser(courseId);
  }

  findPaginatedCourses(params: {
    search?: string;
    alphabet?: string;
    status?: string;
    process?: string;
    mentor?: string;
    category?: string;
    page: number;
    limit: number;
    userId?: string;
  }) {
    return this.adminService.findPaginatedCourses(params);
  }

  findCoursePayments(courseId: string) {
    return this.adminService.findCoursePayments(courseId);
  }

  findCourseRegistrations(courseId: string) {
    return this.adminService.findCourseRegistrations(courseId);
  }

  findCoursePaymentInstallments(courseId: string) {
    return this.adminService.findCoursePaymentInstallments(courseId);
  }

  updatePortfolioGuide(courseId: string, content: unknown) {
    return this.adminService.updatePortfolioGuide(courseId, content);
  }

  updateLaunch(courseId: string, updateCourseDto: UpdateCoursesDto) {
    return this.adminService.updateLaunch(courseId, updateCourseDto);
  }

  updateProgramStatus(
    courseId: string,
    targetStatus: CourseStatus,
  ): Promise<Course> {
    return this.adminService.updateProgramStatus(courseId, targetStatus);
  }

  toggleLaunch(courseId: string) {
    return this.adminService.toggleLaunch(courseId);
  }

  checkLearningStructureLock(courseId: string) {
    return this.adminService.checkLearningStructureLock(courseId);
  }

  update(id: string, updateCourseDto: UpdateCoursesDto) {
    return this.adminService.update(id, updateCourseDto);
  }

  remove(id: string, force: boolean = false) {
    return this.adminService.remove(id, force);
  }

  removeMany(ids: string[]) {
    return this.adminService.removeMany(ids);
  }

  removeAll() {
    return this.adminService.removeAll();
  }

  deleteFile(url: string) {
    return this.adminService.deleteFile(url);
  }

  createFromPayload(
    body: Record<string, unknown>,
    user?: { id: string; role: string },
    categoryId?: string,
  ) {
    return this.adminService.createFromPayload(body, user, categoryId);
  }

  updateFromPayload(
    courseId: string,
    body: Record<string, unknown>,
    user?: { id?: string; role?: string },
    hasUploadedImage = false,
  ) {
    return this.adminService.updateFromPayload(
      courseId,
      body,
      user,
      hasUploadedImage,
    );
  }

  removeWithAssets(courseId: string, force = false) {
    return this.adminService.removeWithAssets(courseId, force);
  }

  removeManyByRawIds(rawIds: unknown) {
    return this.adminService.removeManyByRawIds(rawIds);
  }

  getAdminIndexData(user: { id: string; role: string }) {
    return this.adminService.getAdminIndexData(user);
  }

  filterAdminCourses(
    query: {
      search?: string;
      alphabet?: string;
      status?: string;
      process?: string;
      mentor?: string;
      category?: string;
      page?: string;
      limit?: string;
    },
    user: { id: string; role: string },
  ) {
    return this.adminService.filterAdminCourses(query, user);
  }

  getCreateFormLookups() {
    return this.adminService.getCreateFormLookups();
  }

  getEditFormData(courseId: string) {
    return this.adminService.getEditFormData(courseId);
  }

  getAddUserFormData(courseId: string) {
    return this.adminService.getAddUserFormData(courseId);
  }

  getPortfolioGuideFormData(courseId: string) {
    return this.adminService.getPortfolioGuideFormData(courseId);
  }

  getPortfolioGuideDetailData(courseId: string) {
    return this.adminService.getPortfolioGuideDetailData(courseId);
  }

  deletePortfolioGuideIfUnlocked(courseId: string) {
    return this.adminService.deletePortfolioGuideIfUnlocked(courseId);
  }

  getCreateFinalAssignmentFormData(courseId: string) {
    return this.adminService.getCreateFinalAssignmentFormData(courseId);
  }

  saveFinalAssignment(
    courseId: string,
    payload: { title?: unknown; description?: unknown; content?: unknown },
  ) {
    return this.adminService.saveFinalAssignment(courseId, payload);
  }

  getEditFinalAssignmentFormData(courseId: string) {
    return this.adminService.getEditFinalAssignmentFormData(courseId);
  }

  getDetailFinalAssignmentData(courseId: string) {
    return this.adminService.getDetailFinalAssignmentData(courseId);
  }

  getAdminCourseDetailView(
    courseId: string,
    role: string,
    categoryId?: string,
  ) {
    return this.adminService.getAdminCourseDetailView(
      courseId,
      role,
      categoryId,
    );
  }
}
