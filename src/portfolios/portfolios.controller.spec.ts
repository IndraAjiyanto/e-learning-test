import { Request, Response } from 'express';
import { flashToast, flashToastError } from 'src/common/utils/toast.util';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { PortfoliosController } from './portfolios.controller';
import { PortfoliosService } from './portfolios.service';

jest.mock('src/common/utils/toast.util', () => ({
  flashToast: jest.fn(),
  flashToastError: jest.fn(),
}));

describe('PortfoliosController', () => {
  let controller: PortfoliosController;
  const portfoliosService = {
    getUploadedImageUrl: jest.fn(),
    getUploadedAudioUrl: jest.fn(),
    createFromRequest: jest.fn(),
    getMyPortfolioViewData: jest.fn(),
    resolveFormCreatePage: jest.fn(),
    getFragmentData: jest.fn(),
    getFormEditViewData: jest.fn(),
    getDetailViewData: jest.fn(),
    updateFromRequest: jest.fn(),
    removeFromRequest: jest.fn(),
  };

  const makeRes = () => {
    const res = {
      render: jest.fn(),
      redirect: jest.fn(),
      json: jest.fn(),
      send: jest.fn(),
      status: jest.fn(),
    };
    res.status.mockReturnValue(res);
    return res;
  };

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new PortfoliosController(
      portfoliosService as unknown as PortfoliosService,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('handles uploadImage success', () => {
    portfoliosService.getUploadedImageUrl.mockReturnValue('/asset/img.png');
    const res = makeRes();

    controller.uploadImage(
      res as unknown as Response,
      { body: { uploadedImageUrls: ['/asset/img.png'] } } as unknown as Request,
    );

    expect(res.json).toHaveBeenCalledWith({
      success: 1,
      file: { url: '/asset/img.png' },
    });
  });

  it('handles uploadAudio failure and success', () => {
    portfoliosService.getUploadedAudioUrl.mockReturnValueOnce(undefined);
    const resFail = makeRes();
    controller.uploadAudio(
      resFail as unknown as Response,
      { body: {} } as unknown as Request,
    );
    expect(resFail.status).toHaveBeenCalledWith(400);
    expect(resFail.json).toHaveBeenCalledWith({
      success: 0,
      message: 'Audio upload failed',
    });

    portfoliosService.getUploadedAudioUrl.mockReturnValueOnce('/asset/a.mp3');
    const resOk = makeRes();
    controller.uploadAudio(
      resOk as unknown as Response,
      { body: { uploadedAudioUrls: ['/asset/a.mp3'] } } as unknown as Request,
    );
    expect(resOk.json).toHaveBeenCalledWith({
      success: 1,
      file: { url: '/asset/a.mp3' },
    });
  });

  it('provides all course types to the My Portfolio filter', async () => {
    const categories = [{ id: 'category-id' }];
    const courseTypes = [{ id: 'course-type-id', type: 'hipster' }];
    portfoliosService.getMyPortfolioViewData.mockResolvedValue({
      category: categories,
      courseType: courseTypes,
    });
    const res = makeRes();

    await controller.myPortfolio(
      { user: { id: 'user-id' } } as unknown as Request,
      res as unknown as Response,
      'user-id',
    );

    expect(portfoliosService.getMyPortfolioViewData).toHaveBeenCalledWith(
      'user-id',
    );
    expect(res.render).toHaveBeenCalledWith('user/myportfolio', {
      user: { id: 'user-id' },
      category: categories,
      courseType: courseTypes,
    });
  });

  it('handles create ajax and html responses', async () => {
    portfoliosService.createFromRequest.mockResolvedValueOnce({
      status: 'ok',
      data: { id: 'p-1' },
      redirectUrl: '/users/profile?tab=course-portfolio&courseId=c-1',
    });
    const resAjax = makeRes();
    await controller.create(
      {} as CreatePortfolioDto,
      resAjax as unknown as Response,
      {
        xhr: true,
        headers: {},
        body: {},
        params: { courseId: 'c-1' },
        query: {},
        user: { id: 'u-1' },
      } as unknown as Request,
    );
    expect(resAjax.status).toHaveBeenCalledWith(201);
    expect(resAjax.json).toHaveBeenCalledWith({
      success: true,
      message: 'Portfolio successfully created',
      data: { id: 'p-1' },
    });

    portfoliosService.createFromRequest.mockResolvedValueOnce({
      status: 'error',
      message: 'err',
      toastMessage: 'toast err',
      redirectUrl: '/users/profile?tab=portfolio',
    });
    const resHtml = makeRes();
    const reqHtml = {
      xhr: false,
      headers: {},
      body: {},
      params: {},
      query: {},
      user: { id: 'u-1' },
    } as unknown as Request;
    await controller.create(
      {} as CreatePortfolioDto,
      resHtml as unknown as Response,
      reqHtml,
    );
    expect(flashToastError).toHaveBeenCalledWith(
      reqHtml,
      'Upload failed',
      'toast err',
    );
    expect(resHtml.redirect).toHaveBeenCalledWith(
      '/users/profile?tab=portfolio',
    );
  });

  it('handles formCreate redirect and render', async () => {
    portfoliosService.resolveFormCreatePage.mockResolvedValueOnce({
      status: 'redirect',
      redirectUrl: '/portfolio/formEdit/p-1',
    });
    const resRedirect = makeRes();
    await controller.formCreate(
      'c-1',
      { user: { id: 'u-1' } } as unknown as Request,
      resRedirect as unknown as Response,
    );
    expect(resRedirect.redirect).toHaveBeenCalledWith(
      '/portfolio/formEdit/p-1',
    );

    portfoliosService.resolveFormCreatePage.mockResolvedValueOnce({
      status: 'render',
      data: {
        isFromCourse: false,
        courseId: undefined,
        course: null,
        courses: [],
        bareShell: true,
      },
    });
    const resRender = makeRes();
    await controller.formCreate(
      undefined,
      { user: { id: 'u-1' } } as unknown as Request,
      resRender as unknown as Response,
    );
    expect(resRender.render).toHaveBeenCalledWith('user/portofolios/create', {
      user: { id: 'u-1' },
      isFromCourse: false,
      courseId: undefined,
      course: null,
      courses: [],
      bareShell: true,
    });
  });

  it('handles fragment empty and render', async () => {
    portfoliosService.getFragmentData.mockResolvedValueOnce(null);
    const resEmpty = makeRes();
    await controller.fragment(
      { user: { id: 'u-1' } } as unknown as Request,
      resEmpty as unknown as Response,
      'c-1',
    );
    expect(resEmpty.send).toHaveBeenCalledWith('');

    const payload = {
      portfolioData: {
        currentUserId: 'u-1',
        canCreatePortfolio: true,
        course: null,
        items: [],
      },
      layout: false,
    };
    portfoliosService.getFragmentData.mockResolvedValueOnce(payload);
    const resRender = makeRes();
    await controller.fragment(
      { user: { id: 'u-1' } } as unknown as Request,
      resRender as unknown as Response,
      'c-1',
    );
    expect(resRender.render).toHaveBeenCalledWith(
      'partials/user/sidebar_user_profile/my_portofolio/index',
      payload,
    );
  });

  it('handles formEdit and findOne detail views', async () => {
    portfoliosService.getFormEditViewData.mockResolvedValue({
      portfolio: { id: 'p-1' },
      isFromCourse: true,
      courseId: 'c-1',
      bareShell: true,
    });
    const resEdit = makeRes();
    await controller.formEdit(
      'p-1',
      'c-1',
      resEdit as unknown as Response,
      { user: { id: 'u-1' } } as unknown as Request,
    );
    expect(resEdit.render).toHaveBeenCalledWith('user/portofolios/edit', {
      user: { id: 'u-1' },
      portfolio: { id: 'p-1' },
      isFromCourse: true,
      courseId: 'c-1',
      bareShell: true,
    });

    portfoliosService.getDetailViewData.mockRejectedValueOnce(
      new Error('missing'),
    );
    const resMissing = makeRes();
    const reqMissing = { user: { id: 'u-1' } } as unknown as Request;
    await controller.findOne(
      'p-404',
      'c-1',
      resMissing as unknown as Response,
      reqMissing,
    );
    expect(flashToastError).toHaveBeenCalledWith(
      reqMissing,
      'Portfolio not found',
      'The requested portfolio could not be found.',
    );
    expect(resMissing.redirect).toHaveBeenCalledWith(
      '/users/profile?tab=portfolio',
    );
  });

  it('handles update and remove html redirects with flash toasts', async () => {
    portfoliosService.updateFromRequest.mockResolvedValue({
      status: 'ok',
      redirectUrl: '/users/profile?tab=course-portfolio&courseId=c-1',
    });
    const resUpdate = makeRes();
    const reqUpdate = {
      xhr: false,
      headers: {},
      body: {},
      query: {},
      user: { id: 'u-1' },
    } as unknown as Request;
    await controller.update(
      'p-1',
      'c-1',
      {},
      resUpdate as unknown as Response,
      reqUpdate,
    );
    expect(flashToast).toHaveBeenCalledWith(
      reqUpdate,
      'Portfolio updated',
      'Your changes have been saved.',
    );
    expect(resUpdate.redirect).toHaveBeenCalledWith(
      '/users/profile?tab=course-portfolio&courseId=c-1',
    );

    portfoliosService.removeFromRequest.mockResolvedValue({
      status: 'ok',
      redirectUrl: '/program/detail/program/admin/c-1',
    });
    const resRemove = makeRes();
    const reqRemove = {
      xhr: false,
      headers: {},
      user: { id: 'admin-1', role: 'admin' },
    } as unknown as Request;
    await controller.remove(
      'p-1',
      'c-1',
      resRemove as unknown as Response,
      reqRemove,
    );
    expect(flashToast).toHaveBeenCalledWith(
      reqRemove,
      'Portfolio deleted',
      'The portfolio has been removed.',
    );
    expect(resRemove.redirect).toHaveBeenCalledWith(
      '/program/detail/program/admin/c-1',
    );
  });
});
