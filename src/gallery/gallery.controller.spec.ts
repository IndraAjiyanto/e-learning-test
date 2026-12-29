import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { flashToast } from 'src/common/utils/toast.util';
import { GalleryController } from './gallery.controller';
import { GalleryService } from './gallery.service';

jest.mock('src/common/utils/toast.util', () => ({
  flashToast: jest.fn(),
}));

describe('GalleryController', () => {
  let controller: GalleryController;
  let galleryService: {
    getIndexViewData: jest.Mock;
    getCreateFormViewData: jest.Mock;
    getEditFormViewData: jest.Mock;
    createWithImage: jest.Mock;
    findByKategori: jest.Mock;
    updateWithImage: jest.Mock;
    removeWithAssets: jest.Mock;
    findOne: jest.Mock;
  };

  const createRes = () => {
    const res = {
      render: jest.fn(),
      redirect: jest.fn(),
      json: jest.fn(),
      status: jest.fn(),
    };
    res.status.mockReturnValue(res);
    return res as unknown as Response & {
      render: jest.Mock;
      redirect: jest.Mock;
      json: jest.Mock;
      status: jest.Mock;
    };
  };

  const createReq = (overrides: Partial<Request> = {}) =>
    ({
      user: { id: 'admin-1', role: 'super_admin' },
      body: {},
      headers: {},
      flash: jest.fn(),
      ...overrides,
    }) as unknown as Request & { flash: jest.Mock };

  beforeEach(async () => {
    jest.clearAllMocks();

    galleryService = {
      getIndexViewData: jest.fn(),
      getCreateFormViewData: jest.fn(),
      getEditFormViewData: jest.fn(),
      createWithImage: jest.fn(),
      findByKategori: jest.fn(),
      updateWithImage: jest.fn(),
      removeWithAssets: jest.fn(),
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GalleryController],
      providers: [
        {
          provide: GalleryService,
          useValue: galleryService,
        },
      ],
    })
      .overrideInterceptor(ValidateImageInterceptor)
      .useValue({
        intercept: (_ctx: unknown, next: { handle: () => unknown }) =>
          next.handle(),
      })
      .compile();

    controller = module.get(GalleryController);
  });

  it('index renders super_admin/gallery/index with viewData', async () => {
    const req = createReq();
    const res = createRes();
    galleryService.getIndexViewData.mockResolvedValue({
      gallery: [{ id: 'g-1' }],
      programs: [{ id: 'c-1' }],
    });

    await controller.index(res, req);

    expect(res.render).toHaveBeenCalledWith('super_admin/gallery/index', {
      user: req.user,
      gallery: [{ id: 'g-1' }],
      programs: [{ id: 'c-1' }],
    });
  });

  it('formCreate renders super_admin/gallery/create with category', async () => {
    const req = createReq();
    const res = createRes();
    galleryService.getCreateFormViewData.mockResolvedValue({
      category: { id: 'c-1' },
    });

    await controller.formCreate('c-1', res, req);

    expect(res.render).toHaveBeenCalledWith('super_admin/gallery/create', {
      user: req.user,
      category: { id: 'c-1' },
    });
  });

  it('create flashes toast and redirects on success', async () => {
    const req = createReq({
      body: { uploadedImageUrls: ['/uploads/program/a.png'] },
    });
    const res = createRes();
    galleryService.createWithImage.mockResolvedValue({
      status: 'ok',
      gallery: { id: 'g-1' },
      redirectUrl: '/category/c-1',
    });

    await controller.create(
      { title: 'Item', description: 'Desc', categoryId: 'c-1' },
      res,
      req,
    );

    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Gallery Created',
      'The new gallery item has been added to this category.',
    );
    expect(res.redirect).toHaveBeenCalledWith('/category/c-1');
  });

  it('create flashes error and redirects on failure', async () => {
    const req = createReq();
    const res = createRes();
    galleryService.createWithImage.mockResolvedValue({
      status: 'error',
      message: 'No image uploaded',
      redirectUrl: '/category/c-1',
    });

    await controller.create(
      { title: 'Item', description: 'Desc', categoryId: 'c-1' },
      res,
      req,
    );

    expect(req.flash).toHaveBeenCalledWith('error', 'No image uploaded');
    expect(res.redirect).toHaveBeenCalledWith('/category/c-1');
  });

  it('findByKategori returns json list', async () => {
    const res = createRes();
    galleryService.findByKategori.mockResolvedValue([{ id: 'g-1' }]);

    await controller.findByKategori('c-1', res);

    expect(res.json).toHaveBeenCalledWith([{ id: 'g-1' }]);
  });

  it('formEdit renders super_admin/gallery/edit with gallery and category', async () => {
    const req = createReq();
    const res = createRes();
    galleryService.getEditFormViewData.mockResolvedValue({
      gallery: { id: 'g-1' },
      category: { id: 'c-1' },
    });

    await controller.formEdit('g-1', res, req);

    expect(res.render).toHaveBeenCalledWith('super_admin/gallery/edit', {
      user: req.user,
      gallery: { id: 'g-1' },
      category: { id: 'c-1' },
    });
  });

  it('update flashes toast and redirects on success', async () => {
    const req = createReq();
    const res = createRes();
    galleryService.updateWithImage.mockResolvedValue({
      status: 'ok',
      gallery: { id: 'g-1' },
      redirectUrl: '/category/c-1',
    });

    await controller.update('g-1', { title: 'Updated' }, res, req);

    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Changes Saved',
      'The gallery item has been updated.',
    );
    expect(res.redirect).toHaveBeenCalledWith('/category/c-1');
  });

  it('remove returns json success for XHR requests', async () => {
    const req = createReq({
      headers: { 'x-requested-with': 'XMLHttpRequest' },
    });
    const res = createRes();
    galleryService.removeWithAssets.mockResolvedValue({
      status: 'ok',
      redirectUrl: '/category/c-1',
    });

    await controller.remove('g-1', res, req);

    expect(res.json).toHaveBeenCalledWith({ success: true });
    expect(flashToast).not.toHaveBeenCalled();
  });

  it('remove returns 400 json error for XHR failure', async () => {
    const req = createReq({
      headers: { 'x-requested-with': 'XMLHttpRequest' },
    });
    const res = createRes();
    galleryService.removeWithAssets.mockResolvedValue({
      status: 'error',
      message: 'Boom',
      flashMessage: 'Boom',
      redirectUrl: '/category',
    });

    await controller.remove('g-1', res, req);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ success: false, message: 'Boom' });
  });

  it('remove flashes error and redirects for non-XHR failure', async () => {
    const req = createReq();
    const res = createRes();
    galleryService.removeWithAssets.mockResolvedValue({
      status: 'error',
      message: '',
      flashMessage: 'Gallery failed to delete',
      redirectUrl: '/category',
    });

    await controller.remove('g-1', res, req);

    expect(req.flash).toHaveBeenCalledWith('error', 'Gallery failed to delete');
    expect(res.redirect).toHaveBeenCalledWith('/category');
  });

  it('findOne returns json gallery', async () => {
    const res = createRes();
    galleryService.findOne.mockResolvedValue({ id: 'g-1' });

    await controller.findOne('g-1', res);

    expect(res.json).toHaveBeenCalledWith({ id: 'g-1' });
  });
});
