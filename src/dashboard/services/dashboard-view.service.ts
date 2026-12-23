import { Injectable } from '@nestjs/common';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import {
  corporateTrainingFaqs,
  corporateTrainingPrograms,
} from '../corporate-training.data';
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
} from '../dashboard.types';
import {
  buildPaginatedResponse,
  filterAlumniCategories,
  filterHomeGallery,
  normalizeOptionalNullableString,
  normalizeOptionalString,
  parseAlumniPopupLimit,
  parseCourseStatusFilter,
  parsePaginationParams,
  resolveDashboardRoleRedirect,
} from '../mappers/dashboard.mapper';
import { DashboardQueryService } from './dashboard-query.service';

@Injectable()
export class DashboardViewService {
  constructor(private readonly dashboardQueryService: DashboardQueryService) {}

  async filterCourses(
    query: CourseFilterQuery,
  ): Promise<PaginatedResponse<Course>> {
    const { page: currentPage, limit: itemsPerPage } = parsePaginationParams(
      query.page,
      query.limit,
    );

    const result = await this.dashboardQueryService.findCoursesPaginated({
      userId: normalizeOptionalString(query.userId),
      category: normalizeOptionalString(query.category),
      courseType: normalizeOptionalString(query.courseType),
      method: normalizeOptionalString(query.method),
      search: normalizeOptionalString(query.search),
      status: parseCourseStatusFilter(query.status),
      page: currentPage,
      limit: itemsPerPage,
    });

    return buildPaginatedResponse(
      result.data,
      result.total,
      currentPage,
      itemsPerPage,
    );
  }

  async resolveDashboardHomePage(
    userRole?: string | null,
  ): Promise<DashboardHomeResult> {
    const redirectUrl = resolveDashboardRoleRedirect(userRole);
    if (redirectUrl) {
      return { status: 'redirect', redirectUrl };
    }

    const [
      faq,
      category,
      alumni,
      categoryPartner,
      benefits,
      about,
      gallery,
      partners,
    ] = await Promise.all([
      this.dashboardQueryService.findFAQ(),
      this.dashboardQueryService.findCategories(),
      this.dashboardQueryService.findAllAlumni(),
      this.dashboardQueryService.findCategoryPartners(),
      this.dashboardQueryService.findAllBenefits(),
      this.dashboardQueryService.findAbout(),
      this.dashboardQueryService.findAllGallery(),
      this.dashboardQueryService.findAllPartners(),
    ]);

    return {
      status: 'render',
      data: {
        partners,
        gallery: filterHomeGallery(gallery),
        programs: category,
        faq,
        category,
        alumni,
        categoryPartner,
        benefits,
        about,
      },
    };
  }

  async filterPortfolios(
    query: PortfolioFilterQuery,
  ): Promise<PaginatedResponse<Portofolios>> {
    const { page: currentPage, limit: itemsPerPage } = parsePaginationParams(
      query.page,
      query.limit,
    );

    const portfolioList = await this.dashboardQueryService.findPortfolio({
      userId: normalizeOptionalNullableString(query.userId),
      categoryId: normalizeOptionalNullableString(query.categoryId),
      courseTypeId: normalizeOptionalNullableString(query.courseTypeId),
      role: normalizeOptionalNullableString(query.role),
      search: normalizeOptionalNullableString(query.search),
      page: currentPage,
      limit: itemsPerPage,
    });

    return buildPaginatedResponse(
      portfolioList.data,
      portfolioList.total,
      currentPage,
      itemsPerPage,
    );
  }

  async getPortfolioPageViewData(): Promise<PortfolioPageViewData> {
    const [category, courseType] = await Promise.all([
      this.dashboardQueryService.findCategories(),
      this.dashboardQueryService.findCourseTypes(),
    ]);

    return { category, courseType };
  }

  async filterAlumni(
    query: AlumniFilterQuery,
  ): Promise<PaginatedResponse<Alumni>> {
    const { page: currentPage, limit: itemsPerPage } = parsePaginationParams(
      query.page,
      query.limit,
    );

    const result = await this.dashboardQueryService.findAlumni({
      courseId: normalizeOptionalNullableString(query.courseId),
      categoryId: normalizeOptionalNullableString(query.categoryId),
      search: normalizeOptionalNullableString(query.search),
      page: currentPage,
      limit: itemsPerPage,
    });

    return buildPaginatedResponse(
      result.data,
      result.total,
      currentPage,
      itemsPerPage,
    );
  }

  async getAlumniPopup(limit?: string): Promise<{ data: Alumni[] }> {
    const itemsPerRequest = parseAlumniPopupLimit(limit);
    const data =
      await this.dashboardQueryService.findRandomAlumni(itemsPerRequest);
    return { data };
  }

  async getAlumniPageViewData(): Promise<AlumniPageViewData> {
    const [course, categories, totalAlumni] = await Promise.all([
      this.dashboardQueryService.findCourses(),
      this.dashboardQueryService.findCategories(),
      this.dashboardQueryService.countAlumni(),
    ]);

    return {
      course,
      kategoriList: filterAlumniCategories(categories),
      totalAlumni,
    };
  }

  async getAboutPageViewData(): Promise<AboutPageViewData> {
    const [
      team,
      social,
      visions,
      commitment,
      value,
      teamLead,
      mission,
      experience,
      award,
      background,
      paragraphs,
    ] = await Promise.all([
      this.dashboardQueryService.findTeam(),
      this.dashboardQueryService.findSocial(),
      this.dashboardQueryService.findVisionsMissions(),
      this.dashboardQueryService.findCommitment(),
      this.dashboardQueryService.findValue(),
      this.dashboardQueryService.findTeamLead(),
      this.dashboardQueryService.findMission(),
      this.dashboardQueryService.findExperience(),
      this.dashboardQueryService.findAward(),
      this.dashboardQueryService.findBackground(),
      this.dashboardQueryService.findAboutParagraphs(),
    ]);

    return {
      team,
      social,
      visions,
      commitment,
      value,
      teamLead,
      mission,
      experience,
      award,
      background,
      paragraphs,
    };
  }

  async getAboutTeamLeadViewData(): Promise<AboutTeamLeadViewData> {
    const [teamLead, background, experience, award] = await Promise.all([
      this.dashboardQueryService.findTeamLead(),
      this.dashboardQueryService.findBackground(),
      this.dashboardQueryService.findExperience(),
      this.dashboardQueryService.findAward(),
    ]);

    return {
      teamLead,
      background,
      experience,
      award,
    };
  }

  async getGalleryPageViewData(): Promise<GalleryPageViewData> {
    const [gallery, programs] = await Promise.all([
      this.dashboardQueryService.findAllGallery(),
      this.dashboardQueryService.findCategories(),
    ]);

    return { gallery, programs };
  }

  async getCorporateTrainingViewData(): Promise<CorporateTrainingViewData> {
    const [
      benefits,
      alumni,
      gallery,
      faq,
      social,
      category,
      programs,
      courseType,
      categoryPartner,
      partners,
    ] = await Promise.all([
      this.dashboardQueryService.findAllBenefits(),
      this.dashboardQueryService.findAllAlumni(),
      this.dashboardQueryService.findAllGallery(),
      this.dashboardQueryService.findFAQ(),
      this.dashboardQueryService.findSocial(),
      this.dashboardQueryService.findCategories(),
      this.dashboardQueryService.findAllCategories(),
      this.dashboardQueryService.findCourseTypes(),
      this.dashboardQueryService.findCategoryPartners(),
      this.dashboardQueryService.findAllPartners(),
    ]);

    return {
      benefits,
      alumni,
      gallery,
      faq,
      social,
      category,
      programs,
      courseType,
      categoryPartner,
      partners,
      corporateTrainingPrograms,
      corporateTrainingFaqs,
    };
  }
}
