import { Injectable } from '@nestjs/common';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import {
  AboutPageViewData,
  AboutTeamLeadViewData,
  AlumniFilterQuery,
  AlumniPageViewData,
  CorporateTrainingViewData,
  CourseFilterQuery,
  DashboardHomeResult,
  GalleryPageViewData,
  PaginatedResponse,
  PortfolioFilterQuery,
  PortfolioPageViewData,
} from './dashboard.types';
import { DashboardQueryService } from './services/dashboard-query.service';
import { DashboardViewService } from './services/dashboard-view.service';

@Injectable()
export class DashboardService {
  constructor(
    private readonly dashboardQueryService: DashboardQueryService,
    private readonly dashboardViewService: DashboardViewService,
  ) {}

  async filterCourses(
    query: CourseFilterQuery,
  ): Promise<PaginatedResponse<Course>> {
    return await this.dashboardViewService.filterCourses(query);
  }

  async resolveDashboardHomePage(
    userRole?: string | null,
  ): Promise<DashboardHomeResult> {
    return await this.dashboardViewService.resolveDashboardHomePage(userRole);
  }

  async filterPortfolios(
    query: PortfolioFilterQuery,
  ): Promise<PaginatedResponse<Portofolios>> {
    return await this.dashboardViewService.filterPortfolios(query);
  }

  async getPortfolioPageViewData(): Promise<PortfolioPageViewData> {
    return await this.dashboardViewService.getPortfolioPageViewData();
  }

  async filterAlumni(
    query: AlumniFilterQuery,
  ): Promise<PaginatedResponse<Alumni>> {
    return await this.dashboardViewService.filterAlumni(query);
  }

  async getAlumniPopup(limit?: string): Promise<{ data: Alumni[] }> {
    return await this.dashboardViewService.getAlumniPopup(limit);
  }

  async getAlumniPageViewData(): Promise<AlumniPageViewData> {
    return await this.dashboardViewService.getAlumniPageViewData();
  }

  async getAboutPageViewData(): Promise<AboutPageViewData> {
    return await this.dashboardViewService.getAboutPageViewData();
  }

  async getAboutTeamLeadViewData(): Promise<AboutTeamLeadViewData> {
    return await this.dashboardViewService.getAboutTeamLeadViewData();
  }

  async getGalleryPageViewData(): Promise<GalleryPageViewData> {
    return await this.dashboardViewService.getGalleryPageViewData();
  }

  async getCorporateTrainingViewData(): Promise<CorporateTrainingViewData> {
    return await this.dashboardViewService.getCorporateTrainingViewData();
  }

  async findAllCategories() {
    return await this.dashboardQueryService.findAllCategories();
  }

  async findAllPartners() {
    return await this.dashboardQueryService.findAllPartners();
  }

  async findAllCourses() {
    return await this.dashboardQueryService.findAllCourses();
  }

  async findCoursesPaginated(params: {
    userId?: string;
    category?: string;
    courseType?: string;
    method?: string;
    search?: string;
    status?: 'done' | 'ongoing';
    page: number;
    limit: number;
  }) {
    return await this.dashboardQueryService.findCoursesPaginated(params);
  }

  async findVisionsMissions() {
    return await this.dashboardQueryService.findVisionsMissions();
  }

  async findCommitment() {
    return await this.dashboardQueryService.findCommitment();
  }

  async findValue() {
    return await this.dashboardQueryService.findValue();
  }

  async findCoursesByMentoring(userId: string) {
    return await this.dashboardQueryService.findCoursesByMentoring(userId);
  }

  async findTeamLead() {
    return await this.dashboardQueryService.findTeamLead();
  }

  async findMission() {
    return await this.dashboardQueryService.findMission();
  }

  async findExperience() {
    return await this.dashboardQueryService.findExperience();
  }

  async findAward() {
    return await this.dashboardQueryService.findAward();
  }

  async findAbout() {
    return await this.dashboardQueryService.findAbout();
  }

  async findAboutParagraphs() {
    return await this.dashboardQueryService.findAboutParagraphs();
  }

  async findBackground() {
    return await this.dashboardQueryService.findBackground();
  }

  async findCourses() {
    return await this.dashboardQueryService.findCourses();
  }

  async findPortfolio(options?: {
    userId?: string | null;
    categoryId?: string | null;
    courseTypeId?: string | null;
    role?: string | null;
    search?: string | null;
    page?: number;
    limit?: number;
  }) {
    return await this.dashboardQueryService.findPortfolio(options);
  }

  async findAlumni(options?: {
    courseId?: string | null;
    search?: string | null;
    categoryId?: string | null;
    page?: number;
    limit?: number;
  }) {
    return await this.dashboardQueryService.findAlumni(options);
  }

  async countAlumni(): Promise<number> {
    return await this.dashboardQueryService.countAlumni();
  }

  async findAllAlumni() {
    return await this.dashboardQueryService.findAllAlumni();
  }

  async findRandomAlumni(limit: number) {
    return await this.dashboardQueryService.findRandomAlumni(limit);
  }

  async findOnePortfolio(portfolioId: string) {
    return await this.dashboardQueryService.findOnePortfolio(portfolioId);
  }

  async findFAQ() {
    return await this.dashboardQueryService.findFAQ();
  }

  async findCollaborations() {
    return await this.dashboardQueryService.findCollaborations();
  }

  async findCategoryPartners() {
    return await this.dashboardQueryService.findCategoryPartners();
  }

  async findTeam() {
    return await this.dashboardQueryService.findTeam();
  }

  async findSocial() {
    return await this.dashboardQueryService.findSocial();
  }

  async findSpecialProgram() {
    return await this.dashboardQueryService.findSpecialProgram();
  }

  async findOneCategory(kategoriName: string) {
    return await this.dashboardQueryService.findOneCategory(kategoriName);
  }

  async findCategories() {
    return await this.dashboardQueryService.findCategories();
  }

  async findCategoriesOrdered() {
    return await this.dashboardQueryService.findCategoriesOrdered();
  }

  async findAllBenefits() {
    return await this.dashboardQueryService.findAllBenefits();
  }

  async findBenefit1() {
    return await this.dashboardQueryService.findBenefit1();
  }

  async findBenefit2() {
    return await this.dashboardQueryService.findBenefit2();
  }

  async findBenefit3() {
    return await this.dashboardQueryService.findBenefit3();
  }

  async findCourseTypes() {
    return await this.dashboardQueryService.findCourseTypes();
  }

  async findAllGallery(): Promise<Gallery[]> {
    return await this.dashboardQueryService.findAllGallery();
  }
}
