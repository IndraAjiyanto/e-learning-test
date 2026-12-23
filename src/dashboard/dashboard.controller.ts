import { Controller, Get, Param, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { DenyRoles } from 'src/common/decorators/deny-roles.decorator';
import { DashboardService } from './dashboard.service';

@DenyRoles('super_admin', 'admin')
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('course/filter')
  async kelasFilter(
    @Req() _req: Request,
    @Res() res: Response,
    @Query('userId') userId?: string,
    @Query('category') category?: string,
    @Query('courseType') courseType?: string,
    @Query('method') method?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.dashboardService.filterCourses({
      userId,
      category,
      courseType,
      method,
      search,
      status,
      page,
      limit,
    });

    return res.json(result);
  }

  @Get()
  async getProtected(@Req() req: Request, @Res() res: Response) {
    const result = await this.dashboardService.resolveDashboardHomePage(
      req.user?.role,
    );
    if (result.status === 'redirect') {
      return res.redirect(result.redirectUrl);
    }

    return res.render('dashboard', {
      ...result.data,
      user: req.user,
    });
  }

  @Get('portofolios/filter')
  async portfolioFilter(
    @Req() _req: Request,
    @Res() res: Response,
    @Query('userId') userId?: string,
    @Query('categoryId') categoryId?: string,
    @Query('course_type_id') courseTypeId?: string,
    @Query('role') role?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.dashboardService.filterPortfolios({
      userId,
      categoryId,
      courseTypeId,
      role,
      search,
      page,
      limit,
    });

    return res.json(result);
  }

  @Get('portofolios')
  async portfolio(@Req() req: Request, @Res() res: Response) {
    const viewData = await this.dashboardService.getPortfolioPageViewData();

    res.render('portofolio', {
      user: req.user,
      ...viewData,
    });
  }

  @Get('portfolio/:portfolioId')
  async detailPortfolio(
    @Req() req: Request,
    @Res() res: Response,
    @Param('portfolioId') portfolioId: string,
  ) {
    const portfolio = await this.dashboardService.findOnePortfolio(portfolioId);
    res.render('detail_portfolio', { user: req.user, portfolio });
  }

  @Get('alumni/filter')
  async alumniFilter(
    @Req() _req: Request,
    @Res() res: Response,
    @Query('search') search?: string,
    @Query('course_id') courseId?: string,
    @Query('category_id') categoryId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.dashboardService.filterAlumni({
      courseId,
      categoryId,
      search,
      page,
      limit,
    });

    return res.json(result);
  }

  /**
   * Sampel alumni acak untuk pop-up alumni mengambang
   * (partials/components/ui/floating_alumni_popup.hbs).
   */
  @Get('alumni/popup')
  async alumniPopup(@Query('limit') limit?: string) {
    return await this.dashboardService.getAlumniPopup(limit);
  }

  @Get('alumni')
  async alumni(@Req() req: Request, @Res() res: Response) {
    const viewData = await this.dashboardService.getAlumniPageViewData();

    res.render('alumni', {
      user: req.user,
      ...viewData,
      // Pop-up alumni dimatikan di halaman yang menjadi tujuan kliknya: this
      // page already lists every alumni card, so the pop-up could only link
      // back to itself.
      hideAlumniPopup: true,
    });
  }

  @Get('about')
  async about(@Req() req: Request, @Res() res: Response) {
    const viewData = await this.dashboardService.getAboutPageViewData();

    res.render('about', {
      user: req.user,
      ...viewData,
    });
  }

  @Get('about/team/lead')
  async aboutTeamLead(@Req() req: Request, @Res() res: Response) {
    const viewData = await this.dashboardService.getAboutTeamLeadViewData();

    return res.render('about_team_lead', {
      user: req.user,
      ...viewData,
    });
  }

  @Get('about/team')
  async aboutTeamAll(@Req() req: Request, @Res() res: Response) {
    const team = await this.dashboardService.findTeam();
    return res.render('about_team_all', { user: req.user, team });
  }

  @Get('api/category')
  async getCategory(@Res() res: Response) {
    const category = await this.dashboardService.findCategoriesOrdered();
    res.json(category);
  }

  @Get('gallery')
  async index(@Req() req: Request, @Res() res: Response) {
    const viewData = await this.dashboardService.getGalleryPageViewData();

    return res.render('public/gallery/index', {
      user: req.user,
      ...viewData,
    });
  }

  // 2. Menampilkan halaman kedua (Fitur yang dikurangi)
  @Get('galeri')
  async dashboard(@Res() res: Response) {
    const viewData = await this.dashboardService.getGalleryPageViewData();

    return res.render('partials/dashboard/gallery', viewData);
  }

  @Get('mpp')
  mpp(@Res() res: Response) {
    return res.render('mpp');
  }

  @Get('corporate-training')
  async corporateTraining(@Req() req: Request, @Res() res: Response) {
    const viewData = await this.dashboardService.getCorporateTrainingViewData();

    return res.render('corporate_training', {
      user: req.user,
      ...viewData,
    });
  }
}
