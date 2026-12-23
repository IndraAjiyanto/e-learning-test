import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

function createMockResponse() {
  return {
    json: jest.fn(),
    render: jest.fn(),
    redirect: jest.fn(),
  } as unknown as jest.Mocked<Pick<Response, 'json' | 'render' | 'redirect'>>;
}

describe('DashboardController', () => {
  let controller: DashboardController;
  let dashboardService: Record<string, jest.Mock>;

  beforeEach(async () => {
    dashboardService = {
      filterCourses: jest.fn(),
      resolveDashboardHomePage: jest.fn(),
      filterPortfolios: jest.fn(),
      getPortfolioPageViewData: jest.fn(),
      findOnePortfolio: jest.fn(),
      filterAlumni: jest.fn(),
      getAlumniPopup: jest.fn(),
      getAlumniPageViewData: jest.fn(),
      getAboutPageViewData: jest.fn(),
      getAboutTeamLeadViewData: jest.fn(),
      findTeam: jest.fn(),
      findCategoriesOrdered: jest.fn(),
      getGalleryPageViewData: jest.fn(),
      getCorporateTrainingViewData: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DashboardController],
      providers: [
        {
          provide: DashboardService,
          useValue: dashboardService,
        },
      ],
    }).compile();

    controller = module.get<DashboardController>(DashboardController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('returns filtered courses JSON from kelasFilter', async () => {
    const res = createMockResponse();
    const payload = { data: [], totalItems: 0, totalPages: 0, currentPage: 1 };
    dashboardService.filterCourses.mockResolvedValue(payload);

    await controller.kelasFilter(
      {} as Request,
      res as unknown as Response,
      'u1',
      'cat',
      'type',
      'online',
      'node',
      'done',
      '2',
      '10',
    );

    expect(dashboardService.filterCourses).toHaveBeenCalledWith({
      userId: 'u1',
      category: 'cat',
      courseType: 'type',
      method: 'online',
      search: 'node',
      status: 'done',
      page: '2',
      limit: '10',
    });
    expect(res.json).toHaveBeenCalledWith(payload);
  });

  it('redirects admin roles and renders dashboard for regular users', async () => {
    const res = createMockResponse();
    dashboardService.resolveDashboardHomePage.mockResolvedValueOnce({
      status: 'redirect',
      redirectUrl: '/information',
    });

    await controller.getProtected(
      { user: { role: 'super_admin' } } as Request,
      res as unknown as Response,
    );
    expect(res.redirect).toHaveBeenCalledWith('/information');

    const homeData = { partners: [], gallery: [], programs: [] };
    const user = { id: 'u1', role: 'user' };
    dashboardService.resolveDashboardHomePage.mockResolvedValueOnce({
      status: 'render',
      data: homeData,
    });

    await controller.getProtected(
      { user } as Request,
      res as unknown as Response,
    );
    expect(res.render).toHaveBeenCalledWith('dashboard', {
      ...homeData,
      user,
    });
  });

  it('delegates portfolio routes cleanly', async () => {
    const res = createMockResponse();
    const user = { id: 'u1' };
    const filterPayload = {
      data: [],
      totalItems: 0,
      totalPages: 0,
      currentPage: 1,
    };
    dashboardService.filterPortfolios.mockResolvedValue(filterPayload);
    dashboardService.getPortfolioPageViewData.mockResolvedValue({
      category: [],
      courseType: [],
    });
    dashboardService.findOnePortfolio.mockResolvedValue({ id: 'p1' });

    await controller.portfolioFilter(
      {} as Request,
      res as unknown as Response,
      'u1',
      'c1',
      't1',
      'hacker',
      'app',
      '1',
      '6',
    );
    expect(res.json).toHaveBeenCalledWith(filterPayload);

    await controller.portfolio({ user } as Request, res as unknown as Response);
    expect(res.render).toHaveBeenCalledWith('portofolio', {
      user,
      category: [],
      courseType: [],
    });

    await controller.detailPortfolio(
      { user } as Request,
      res as unknown as Response,
      'p1',
    );
    expect(res.render).toHaveBeenCalledWith('detail_portfolio', {
      user,
      portfolio: { id: 'p1' },
    });
  });

  it('delegates alumni routes cleanly and hides popup on alumni page', async () => {
    const res = createMockResponse();
    const user = { id: 'u1' };
    dashboardService.filterAlumni.mockResolvedValue({
      data: [],
      totalItems: 0,
      totalPages: 0,
      currentPage: 1,
    });
    dashboardService.getAlumniPopup.mockResolvedValue({ data: [{ id: 'a1' }] });
    dashboardService.getAlumniPageViewData.mockResolvedValue({
      course: [],
      kategoriList: [],
      totalAlumni: 5,
    });

    await controller.alumniFilter(
      {} as Request,
      res as unknown as Response,
      'budi',
      'course1',
      'cat1',
      '1',
      '6',
    );
    expect(dashboardService.filterAlumni).toHaveBeenCalledWith({
      courseId: 'course1',
      categoryId: 'cat1',
      search: 'budi',
      page: '1',
      limit: '6',
    });

    await expect(controller.alumniPopup('10')).resolves.toEqual({
      data: [{ id: 'a1' }],
    });
    expect(dashboardService.getAlumniPopup).toHaveBeenCalledWith('10');

    await controller.alumni({ user } as Request, res as unknown as Response);
    expect(res.render).toHaveBeenCalledWith('alumni', {
      user,
      course: [],
      kategoriList: [],
      totalAlumni: 5,
      hideAlumniPopup: true,
    });
  });

  it('renders about, gallery, category API, mpp, and corporate-training routes', async () => {
    const res = createMockResponse();
    const user = { id: 'u1' };
    dashboardService.getAboutPageViewData.mockResolvedValue({ team: [] });
    dashboardService.getAboutTeamLeadViewData.mockResolvedValue({
      teamLead: [],
    });
    dashboardService.findTeam.mockResolvedValue([]);
    dashboardService.findCategoriesOrdered.mockResolvedValue([{ id: 'c1' }]);
    dashboardService.getGalleryPageViewData.mockResolvedValue({
      gallery: [],
      programs: [],
    });
    dashboardService.getCorporateTrainingViewData.mockResolvedValue({
      benefits: [],
    });

    await controller.about({ user } as Request, res as unknown as Response);
    expect(res.render).toHaveBeenCalledWith('about', { user, team: [] });

    await controller.aboutTeamLead(
      { user } as Request,
      res as unknown as Response,
    );
    expect(res.render).toHaveBeenCalledWith('about_team_lead', {
      user,
      teamLead: [],
    });

    await controller.aboutTeamAll(
      { user } as Request,
      res as unknown as Response,
    );
    expect(res.render).toHaveBeenCalledWith('about_team_all', {
      user,
      team: [],
    });

    await controller.getCategory(res as unknown as Response);
    expect(res.json).toHaveBeenCalledWith([{ id: 'c1' }]);

    await controller.index({ user } as Request, res as unknown as Response);
    expect(res.render).toHaveBeenCalledWith('public/gallery/index', {
      user,
      gallery: [],
      programs: [],
    });

    await controller.dashboard(res as unknown as Response);
    expect(res.render).toHaveBeenCalledWith('partials/dashboard/gallery', {
      gallery: [],
      programs: [],
    });

    controller.mpp(res as unknown as Response);
    expect(res.render).toHaveBeenCalledWith('mpp');

    await controller.corporateTraining(
      { user } as Request,
      res as unknown as Response,
    );
    expect(res.render).toHaveBeenCalledWith('corporate_training', {
      user,
      benefits: [],
    });
  });
});
