import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { CreateSessionDto } from './dto/create-session.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import { SessionController } from './session.controller';
import { SessionService } from './session.service';

describe('SessionController', () => {
  let controller: SessionController;
  let sessionService: {
    createForWeek: jest.Mock;
    getEditFormViewData: jest.Mock;
    findLogBook: jest.Mock;
    findLogBookMentor: jest.Mock;
    findSessionAttendances: jest.Mock;
    findTugas: jest.Mock;
    findSessionMaterialPdf: jest.Mock;
    findSessionMaterialVideo: jest.Mock;
    findSessionMaterialPpt: jest.Mock;
    getDetailViewData: jest.Mock;
    updateForWeek: jest.Mock;
    removeForWeek: jest.Mock;
  };

  const createMockRes = () =>
    ({
      render: jest.fn(),
      redirect: jest.fn(),
      json: jest.fn(),
    }) as unknown as Response & {
      render: jest.Mock;
      redirect: jest.Mock;
      json: jest.Mock;
    };

  const createMockReq = () =>
    ({
      user: { id: 'admin-1', role: 'admin' },
      flash: jest.fn(),
    }) as unknown as Request & { flash: jest.Mock };

  beforeEach(async () => {
    sessionService = {
      createForWeek: jest.fn(),
      getEditFormViewData: jest.fn(),
      findLogBook: jest.fn(),
      findLogBookMentor: jest.fn(),
      findSessionAttendances: jest.fn(),
      findTugas: jest.fn(),
      findSessionMaterialPdf: jest.fn(),
      findSessionMaterialVideo: jest.fn(),
      findSessionMaterialPpt: jest.fn(),
      getDetailViewData: jest.fn(),
      updateForWeek: jest.fn(),
      removeForWeek: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [SessionController],
      providers: [{ provide: SessionService, useValue: sessionService }],
    }).compile();

    controller = module.get<SessionController>(SessionController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('flashes success toast and redirects on ok', async () => {
      sessionService.createForWeek.mockResolvedValue({
        status: 'ok',
        redirectUrl: '/week/w-1',
      });
      const req = createMockReq();
      const res = createMockRes();
      const dto = { weeksId: 'w-1' } as CreateSessionDto;

      await controller.create(dto, res, req);

      expect(sessionService.createForWeek).toHaveBeenCalledWith(dto);
      expect(req.flash).toHaveBeenCalledWith(
        'toast',
        expect.stringContaining('Session Created'),
      );
      expect(res.redirect).toHaveBeenCalledWith('/week/w-1');
    });

    it('flashes error message and redirects on error', async () => {
      sessionService.createForWeek.mockResolvedValue({
        status: 'error',
        message: 'session unsucces create',
        redirectUrl: '/week/w-1',
      });
      const req = createMockReq();
      const res = createMockRes();

      await controller.create({ weeksId: 'w-1' } as CreateSessionDto, res, req);

      expect(req.flash).toHaveBeenCalledWith(
        'error',
        'session unsucces create',
      );
      expect(res.redirect).toHaveBeenCalledWith('/week/w-1');
    });
  });

  describe('createPertemuan', () => {
    it('passes weeksId param to createForWeek and redirects', async () => {
      sessionService.createForWeek.mockResolvedValue({
        status: 'ok',
        redirectUrl: '/week/w-2',
      });
      const req = createMockReq();
      const res = createMockRes();
      const dto = { topic: 'Session 2' } as CreateSessionDto;

      await controller.createPertemuan(dto, res, 'w-2', req);

      expect(sessionService.createForWeek).toHaveBeenCalledWith(dto, 'w-2');
      expect(req.flash).toHaveBeenCalledWith(
        'toast',
        expect.stringContaining('Session Created'),
      );
      expect(res.redirect).toHaveBeenCalledWith('/week/w-2');
    });
  });

  describe('form views', () => {
    it('renders formCreate view', () => {
      const req = createMockReq();
      const res = createMockRes();

      controller.formCreate('w-1', res, req);

      expect(res.render).toHaveBeenCalledWith('admin/session/create', {
        user: req.user,
        weeksId: 'w-1',
      });
    });

    it('renders formAdd view', () => {
      const req = createMockReq();
      const res = createMockRes();

      controller.formAdd(res, req, 'c-1');

      expect(res.render).toHaveBeenCalledWith('admin/course/createPertemuan', {
        user: req.user,
        id: 'c-1',
      });
    });

    it('renders formEdit view with service viewData', async () => {
      const viewData = {
        course: [{ id: 'c-1' }],
        session: { id: 's-1' },
        maxSession: 5,
      };
      sessionService.getEditFormViewData.mockResolvedValue(viewData);
      const req = createMockReq();
      const res = createMockRes();

      await controller.formEdit(res, req, 's-1');

      expect(sessionService.getEditFormViewData).toHaveBeenCalledWith('s-1');
      expect(res.render).toHaveBeenCalledWith('admin/session/edit', {
        user: req.user,
        ...viewData,
      });
    });
  });

  describe('JSON data endpoints', () => {
    it('delegates logbooks, mentor logbooks, attendance, task, and material endpoints', async () => {
      sessionService.findLogBook.mockResolvedValue([{ id: 'lb-1' }]);
      sessionService.findLogBookMentor.mockResolvedValue([{ id: 'mlb-1' }]);
      sessionService.findSessionAttendances.mockResolvedValue([{ id: 'u-1' }]);
      sessionService.findTugas.mockResolvedValue([{ id: 't-1' }]);
      sessionService.findSessionMaterialPdf.mockResolvedValue([{ id: 'p-1' }]);
      sessionService.findSessionMaterialVideo.mockResolvedValue([
        { id: 'v-1' },
      ]);
      sessionService.findSessionMaterialPpt.mockResolvedValue([
        { id: 'ppt-1' },
      ]);

      const res = createMockRes();

      await controller.getLogBook('s-1', res);
      await controller.getLogBookMentor('s-1', res);
      await controller.getAbsen('s-1', res);
      await controller.getTugas('s-1', res);
      await controller.getMateriPdf('s-1', res);
      await controller.getMateriVideo('s-1', res);
      await controller.getMateriPpt('s-1', res);

      expect(res.json).toHaveBeenNthCalledWith(1, [{ id: 'lb-1' }]);
      expect(res.json).toHaveBeenNthCalledWith(2, [{ id: 'mlb-1' }]);
      expect(res.json).toHaveBeenNthCalledWith(3, [{ id: 'u-1' }]);
      expect(res.json).toHaveBeenNthCalledWith(4, [{ id: 't-1' }]);
      expect(res.json).toHaveBeenNthCalledWith(5, [{ id: 'p-1' }]);
      expect(res.json).toHaveBeenNthCalledWith(6, [{ id: 'v-1' }]);
      expect(res.json).toHaveBeenNthCalledWith(7, [{ id: 'ppt-1' }]);
    });
  });

  describe('findOne', () => {
    it('renders admin/session/detail with service viewData', async () => {
      const viewData = {
        session: { id: 's-1' },
        hasCompletedUser: true,
      };
      sessionService.getDetailViewData.mockResolvedValue(viewData);
      const req = createMockReq();
      const res = createMockRes();

      await controller.findOne('s-1', res, req);

      expect(sessionService.getDetailViewData).toHaveBeenCalledWith('s-1');
      expect(res.render).toHaveBeenCalledWith('admin/session/detail', {
        user: req.user,
        ...viewData,
      });
    });
  });

  describe('update', () => {
    it('flashes toast on ok and error on failure', async () => {
      const dto = { topic: 'Updated' } as UpdateSessionDto;

      sessionService.updateForWeek.mockResolvedValueOnce({
        status: 'ok',
        redirectUrl: '/week/w-1',
      });
      const reqOk = createMockReq();
      const resOk = createMockRes();
      await controller.update('s-1', dto, resOk, reqOk);
      expect(reqOk.flash).toHaveBeenCalledWith(
        'toast',
        expect.stringContaining('Changes Saved'),
      );
      expect(resOk.redirect).toHaveBeenCalledWith('/week/w-1');

      sessionService.updateForWeek.mockResolvedValueOnce({
        status: 'error',
        message: 'Session unsuccess update',
        redirectUrl: '/week/w-1',
      });
      const reqErr = createMockReq();
      const resErr = createMockRes();
      await controller.update('s-1', dto, resErr, reqErr);
      expect(reqErr.flash).toHaveBeenCalledWith(
        'error',
        'Session unsuccess update',
      );
      expect(resErr.redirect).toHaveBeenCalledWith('/week/w-1');
    });
  });

  describe('remove', () => {
    it('flashes toast on ok and error on failure', async () => {
      sessionService.removeForWeek.mockResolvedValueOnce({
        status: 'ok',
        redirectUrl: '/week/w-1',
      });
      const reqOk = createMockReq();
      const resOk = createMockRes();
      await controller.remove('s-1', 'w-1', resOk, reqOk);
      expect(reqOk.flash).toHaveBeenCalledWith(
        'toast',
        expect.stringContaining('Session Deleted'),
      );
      expect(resOk.redirect).toHaveBeenCalledWith('/week/w-1');

      sessionService.removeForWeek.mockResolvedValueOnce({
        status: 'error',
        message: 'session unsucces delete',
        redirectUrl: '/week/w-1',
      });
      const reqErr = createMockReq();
      const resErr = createMockRes();
      await controller.remove('s-1', 'w-1', resErr, reqErr);
      expect(reqErr.flash).toHaveBeenCalledWith(
        'error',
        'session unsucces delete',
      );
      expect(resErr.redirect).toHaveBeenCalledWith('/week/w-1');
    });
  });
});
