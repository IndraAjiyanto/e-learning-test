import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { CategoriesController } from './categories.controller';
import { CategoriesService } from './categories.service';
import { CreateCategoriesDto } from './dto/create-categories.dto';

jest.mock('src/common/utils/toast.util', () => ({
  flashToast: jest.fn(),
  flashToastError: jest.fn(),
}));

import { flashToast, flashToastError } from 'src/common/utils/toast.util';

describe('CategoriesController', () => {
  let controller: CategoriesController;
  let categoriesService: {
    createWithFiles: jest.Mock;
    getCreateFormViewData: jest.Mock;
    findAll: jest.Mock;
    getProgramPageViewData: jest.Mock;
    findBenefitByCategory: jest.Mock;
    findFaqByCategory: jest.Mock;
    findCourseByCategoryAll: jest.Mock;
    findAlumniByCategory: jest.Mock;
    removeManyFromRawIds: jest.Mock;
    findOne: jest.Mock;
    getEditFormViewData: jest.Mock;
    updateWithFiles: jest.Mock;
    remove: jest.Mock;
  };

  const mockRes = () => {
    const res = {
      render: jest.fn(),
      redirect: jest.fn(),
      json: jest.fn(),
      status: jest.fn().mockReturnThis(),
    };
    return res as unknown as Response & {
      render: jest.Mock;
      redirect: jest.Mock;
      json: jest.Mock;
      status: jest.Mock;
    };
  };

  const mockReq = (overrides: Record<string, unknown> = {}) =>
    ({
      user: { id: 'u-1', role: 'super_admin' },
      flash: jest.fn(),
      files: undefined,
      xhr: false,
      headers: { accept: 'text/html' },
      header: jest.fn().mockReturnValue(undefined),
      ...overrides,
    }) as unknown as Request & { flash: jest.Mock; header: jest.Mock };

  beforeEach(async () => {
    jest.clearAllMocks();

    categoriesService = {
      createWithFiles: jest.fn(),
      getCreateFormViewData: jest.fn(),
      findAll: jest.fn(),
      getProgramPageViewData: jest.fn(),
      findBenefitByCategory: jest.fn(),
      findFaqByCategory: jest.fn(),
      findCourseByCategoryAll: jest.fn(),
      findAlumniByCategory: jest.fn(),
      removeManyFromRawIds: jest.fn(),
      findOne: jest.fn(),
      getEditFormViewData: jest.fn(),
      updateWithFiles: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CategoriesController],
      providers: [{ provide: CategoriesService, useValue: categoriesService }],
    }).compile();

    controller = module.get<CategoriesController>(CategoriesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('create delegates to createWithFiles and redirects with toast', async () => {
    const dto = { name: 'Web' } as CreateCategoriesDto;
    const req = mockReq({ files: { icon: [] } });
    const res = mockRes();
    categoriesService.createWithFiles.mockResolvedValue({ id: 'c1' });

    await controller.create(dto, res, req);

    expect(categoriesService.createWithFiles).toHaveBeenCalledWith(dto, {
      icon: [],
    });
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Category Created',
      'The new category has been added to Kesatria Academy.',
    );
    expect(res.redirect).toHaveBeenCalledWith('/category');
  });

  it('create flashes error message on failure', async () => {
    const req = mockReq();
    const res = mockRes();
    categoriesService.createWithFiles.mockRejectedValue(new Error('Invalid'));

    await controller.create({} as CreateCategoriesDto, res, req);

    expect(req.flash).toHaveBeenCalledWith('error', 'Invalid');
    expect(res.redirect).toHaveBeenCalledWith('/category');
  });

  it('formCreate renders create view with service viewData', async () => {
    const req = mockReq();
    const res = mockRes();
    categoriesService.getCreateFormViewData.mockResolvedValue({
      courseTypes: [],
      noNumbers: [1, 2],
      takenNumbers: [1],
      takenCategoryNames: ['Web'],
    });

    await controller.formCreate(res, req);

    expect(res.render).toHaveBeenCalledWith('super_admin/category/create', {
      user: req.user,
      courseTypes: [],
      noNumbers: [1, 2],
      takenNumbers: [1],
      takenCategoryNames: ['Web'],
    });
  });

  it('program renders matched template with user prop', async () => {
    const req = mockReq();
    const res = mockRes();
    categoriesService.getProgramPageViewData.mockResolvedValue({
      template: 'special_program',
      viewData: {
        category: { id: 'c1', name: 'LPK' } as never,
        courses: [],
        courseTypes: [],
        alumni: [],
        benefit_category: [],
        faqs: [],
        gallery: [],
        isJapan: true,
      },
    });

    await controller.program('LPK', req, res);

    expect(res.render).toHaveBeenCalledWith('special_program', {
      category: { id: 'c1', name: 'LPK' },
      courses: [],
      courseTypes: [],
      alumni: [],
      benefit_category: [],
      faqs: [],
      gallery: [],
      isJapan: true,
      user: req.user,
    });
  });

  it('removeManyPost returns JSON when requested and handles redirect otherwise', async () => {
    const jsonReq = mockReq({ xhr: true });
    const jsonRes = mockRes();
    categoriesService.removeManyFromRawIds.mockResolvedValue({
      success: true,
      count: 2,
    });

    await controller.removeManyPost('c1,c2', '', jsonReq, jsonRes);
    expect(jsonRes.json).toHaveBeenCalledWith({
      success: true,
      message: 'Successfully deleted 2 selected category(ies).',
      count: 2,
    });

    const htmlReq = mockReq();
    const htmlRes = mockRes();
    categoriesService.removeManyFromRawIds.mockRejectedValue(
      new Error('Still used'),
    );
    await controller.removeManyDelete('c1', '/custom', htmlReq, htmlRes);
    expect(flashToastError).toHaveBeenCalledWith(
      htmlReq,
      'Failed to Delete',
      'Still used',
    );
    expect(htmlRes.redirect).toHaveBeenCalledWith('/custom');
  });

  it('formEdit renders edit view with service viewData', async () => {
    const req = mockReq();
    const res = mockRes();
    categoriesService.getEditFormViewData.mockResolvedValue({
      category: { id: 'c1' } as never,
      courseTypes: [],
      noNumbers: [1],
      takenNumbers: [],
      takenCategoryNames: [],
    });

    await controller.formEdit('c1', res, req);

    expect(res.render).toHaveBeenCalledWith('super_admin/category/edit', {
      user: req.user,
      category: { id: 'c1' },
      courseTypes: [],
      noNumbers: [1],
      takenNumbers: [],
      takenCategoryNames: [],
    });
  });

  it('update delegates to updateWithFiles and redirects', async () => {
    const req = mockReq();
    const res = mockRes();
    categoriesService.updateWithFiles.mockResolvedValue({ id: 'c1' });

    await controller.update('c1', { name: 'New' }, res, req);

    expect(categoriesService.updateWithFiles).toHaveBeenCalledWith(
      'c1',
      { name: 'New' },
      undefined,
    );
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Changes Saved',
      'The category information has been updated.',
    );
    expect(res.redirect).toHaveBeenCalledWith('/category/c1');
  });

  it('remove delegates to service.remove and responds appropriately for JSON/HTML', async () => {
    const jsonReq = mockReq({
      headers: { accept: 'application/json' },
    });
    const jsonRes = mockRes();
    categoriesService.remove.mockResolvedValue({
      message: 'category successfully deleted',
    });

    await controller.remove('c1', jsonRes, jsonReq);
    expect(jsonRes.json).toHaveBeenCalledWith({
      success: true,
      message: 'Category has been permanently removed.',
    });

    const htmlReq = mockReq();
    const htmlRes = mockRes();
    categoriesService.remove.mockRejectedValue(new Error('Cannot delete'));

    await controller.remove('c1', htmlRes, htmlReq);
    expect(flashToastError).toHaveBeenCalledWith(
      htmlReq,
      'Gagal Menghapus Kategori',
      'Cannot delete',
    );
    expect(htmlReq.flash).toHaveBeenCalledWith('error', 'Cannot delete');
    expect(htmlRes.redirect).toHaveBeenCalledWith('/category');
  });
});
