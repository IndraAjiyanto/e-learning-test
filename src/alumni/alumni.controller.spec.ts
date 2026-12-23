import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { ValidateImageInterceptor } from 'src/common/interceptors/validate-image.interceptor';
import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';
import { AlumniController } from './alumni.controller';
import { AlumniService } from './alumni.service';
import { CreateAlumnusDto } from './dto/create-alumnus.dto';
import { UpdateAlumnusDto } from './dto/update-alumnus.dto';

jest.mock('src/common/utils/toast.util', () => ({
  flashToast: jest.fn(),
}));

import { flashToast } from 'src/common/utils/toast.util';

describe('AlumniController', () => {
  let controller: AlumniController;
  let alumniService: {
    createWithProfile: jest.Mock;
    getCreateByCategoryFormViewData: jest.Mock;
    findOne: jest.Mock;
    getEditByCategoryFormViewData: jest.Mock;
    updateWithProfile: jest.Mock;
    getFilteredAlumniResponse: jest.Mock;
    removeWithAssets: jest.Mock;
  };

  const createMockReq = (overrides?: Partial<Request>) => {
    const flash = jest.fn();
    const req = {
      user: { id: 'admin-1', role: 'super_admin' },
      body: {},
      query: {},
      flash,
      ...overrides,
    } as unknown as Request;
    return { req, flash };
  };

  const createMockRes = () => {
    const render = jest.fn();
    const redirect = jest.fn();
    const json = jest.fn();
    const status = jest.fn().mockReturnThis();
    const res = {
      render,
      redirect,
      json,
      status,
    } as unknown as Response;
    return { res, render, redirect, json, status };
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    alumniService = {
      createWithProfile: jest.fn(),
      getCreateByCategoryFormViewData: jest.fn(),
      findOne: jest.fn(),
      getEditByCategoryFormViewData: jest.fn(),
      updateWithProfile: jest.fn(),
      getFilteredAlumniResponse: jest.fn(),
      removeWithAssets: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AlumniController],
      providers: [{ provide: AlumniService, useValue: alumniService }],
    })
      .overrideGuard(AuthenticatedGuard)
      .useValue({ canActivate: () => true })
      .overrideInterceptor(ValidateImageInterceptor)
      .useValue({
        intercept: (_context: unknown, next: { handle: () => unknown }) =>
          next.handle(),
      })
      .compile();

    controller = module.get<AlumniController>(AlumniController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('creates program alumni and redirects with toast', async () => {
    const { req } = createMockReq({
      body: { uploadedImageUrls: ['/uploads/a.png'] },
    });
    const { res, redirect } = createMockRes();
    const dto = { name: ['Budi'] } as CreateAlumnusDto;

    await controller.create('course-1', dto, res, req);

    expect(alumniService.createWithProfile).toHaveBeenCalledWith(
      dto,
      req.body,
      'course-1',
    );
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Alumni Created',
      'The new alumni has been added to this program.',
    );
    expect(redirect).toHaveBeenCalledWith(
      '/program/detail/program/admin/course-1',
    );
  });

  it('flashes fallback error when create fails', async () => {
    alumniService.createWithProfile.mockRejectedValue(new Error(''));
    const { req, flash } = createMockReq();
    const { res, redirect } = createMockRes();

    await controller.create('course-1', {} as CreateAlumnusDto, res, req);

    expect(flash).toHaveBeenCalledWith('error', 'Alumni failed to create');
    expect(redirect).toHaveBeenCalledWith(
      '/program/detail/program/admin/course-1',
    );
  });

  it('creates category alumni and redirects to category page', async () => {
    const { req } = createMockReq({
      body: { uploadedImageUrls: ['/uploads/b.png'] },
    });
    const { res, redirect } = createMockRes();
    const dto = { courseId: 'course-1' } as CreateAlumnusDto;

    await controller.createAlumni('cat-1', dto, res, req);

    expect(alumniService.createWithProfile).toHaveBeenCalledWith(dto, req.body);
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Alumni Created',
      'The new alumni has been added to this category.',
    );
    expect(redirect).toHaveBeenCalledWith('/category/cat-1');
  });

  it('renders create and edit views with expected props', async () => {
    const { req } = createMockReq();
    const { res, render } = createMockRes();
    const courses = [{ id: 'course-1' } as Course];
    const alumni = { id: 'alumni-1' } as Alumni;

    controller.formCreate('course-1', res, req);
    expect(render).toHaveBeenCalledWith('super_admin/alumni/create', {
      user: req.user,
      courseId: 'course-1',
    });

    alumniService.getCreateByCategoryFormViewData.mockResolvedValue({
      course: courses,
    });
    await controller.formCreateByKategori('cat-1', res, req);
    expect(render).toHaveBeenCalledWith('super_admin/alumni/createAlumni', {
      user: req.user,
      categoryId: 'cat-1',
      course: courses,
    });

    alumniService.findOne.mockResolvedValue(alumni);
    await controller.formEdit('alumni-1', res, req);
    expect(render).toHaveBeenCalledWith('super_admin/alumni/edit', {
      user: req.user,
      alumni,
    });

    alumniService.getEditByCategoryFormViewData.mockResolvedValue({
      alumni,
      course: courses,
    });
    await controller.formEditAlumni('alumni-1', res, req);
    expect(render).toHaveBeenCalledWith('super_admin/alumni/editAlumni', {
      user: req.user,
      alumni,
      course: courses,
    });
  });

  it('updates program and category alumni with profile flag', async () => {
    const { req } = createMockReq({
      body: { uploadedImageUrls: ['/uploads/c.png'] },
    });
    const { res, redirect } = createMockRes();
    const file = { originalname: 'c.png' } as Express.Multer.File;
    const dto = { name: ['Updated'] } as UpdateAlumnusDto;

    await controller.update(file, 'alumni-1', 'course-1', dto, res, req);
    expect(alumniService.updateWithProfile).toHaveBeenCalledWith(
      'alumni-1',
      dto,
      true,
      req.body,
    );
    expect(redirect).toHaveBeenCalledWith(
      '/program/detail/program/admin/course-1',
    );

    await controller.updateAlumni(
      undefined as unknown as Express.Multer.File,
      'alumni-1',
      'cat-1',
      dto,
      res,
      req,
    );
    expect(alumniService.updateWithProfile).toHaveBeenCalledWith(
      'alumni-1',
      dto,
      false,
      req.body,
    );
    expect(redirect).toHaveBeenCalledWith('/category/cat-1');
  });

  it('returns filtered alumni JSON and handles errors with 500', async () => {
    const { req } = createMockReq({
      query: { category_id: 'cat-1', page: '2' },
    });
    const { res, json, status } = createMockRes();
    const payload = { data: [], totalItems: 0, totalPages: 0, currentPage: 2 };
    alumniService.getFilteredAlumniResponse.mockResolvedValue(payload);

    await controller.filterAlumni(req, res);
    expect(alumniService.getFilteredAlumniResponse).toHaveBeenCalledWith(
      req.query,
    );
    expect(json).toHaveBeenCalledWith(payload);

    alumniService.getFilteredAlumniResponse.mockRejectedValue(
      new Error('Query boom'),
    );
    await controller.filterAlumni(req, res);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({ error: 'Query boom' });
  });

  it('removes program and category alumni via removeWithAssets', async () => {
    const { req } = createMockReq();
    const { res, redirect } = createMockRes();

    await controller.remove('alumni-1', 'course-1', res, req);
    expect(alumniService.removeWithAssets).toHaveBeenCalledWith('alumni-1');
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Alumni Removed',
      'The alumni has been removed from this program.',
    );
    expect(redirect).toHaveBeenCalledWith(
      '/program/detail/program/admin/course-1',
    );

    await controller.removeAlumni('alumni-1', 'cat-1', res, req);
    expect(flashToast).toHaveBeenCalledWith(
      req,
      'Alumni Deleted',
      'The alumni has been permanently removed.',
    );
    expect(redirect).toHaveBeenCalledWith('/category/cat-1');
  });
});
