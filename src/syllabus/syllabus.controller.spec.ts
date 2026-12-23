import { Test, TestingModule } from '@nestjs/testing';
import { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { SyllabusController } from './syllabus.controller';
import { SyllabusService } from './syllabus.service';

describe('SyllabusController', () => {
  let controller: SyllabusController;

  const syllabusService = {
    getEditFormViewData: jest.fn(),
    resolveQuizDetailPage: jest.fn(),
    removeQuiz: jest.fn(),
    resolveLearnDetailPage: jest.fn(),
    resolveLearnMaterialDownload: jest.fn(),
    remove: jest.fn(),
  };

  const flash = jest.fn();

  const buildReq = (overrides: Partial<Request> = {}) =>
    ({
      user: { id: 'user-1', role: 'user' },
      headers: {},
      flash,
      session: {},
      ...overrides,
    }) as unknown as Request;

  const buildRes = () => {
    const res = {
      render: jest.fn(),
      redirect: jest.fn(),
      download: jest.fn(),
      set: jest.fn(),
      json: jest.fn(),
    };
    return res as typeof res & Response;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [SyllabusController],
      providers: [{ provide: SyllabusService, useValue: syllabusService }],
    }).compile();

    controller = module.get<SyllabusController>(SyllabusController);
  });

  it('formEdit mengarahkan ke /program bila silabus tidak ditemukan', async () => {
    syllabusService.getEditFormViewData.mockResolvedValue(null);
    const req = buildReq();
    const res = buildRes();

    await controller.formEdit('x', res, req);

    expect(flash).toHaveBeenCalledWith('error', 'Syllabus not found');
    expect(res.redirect).toHaveBeenCalledWith('/program');
  });

  it('formEdit merender template dengan props yang sama', async () => {
    const viewData = {
      syllabus: { id: 's1' },
      course: { id: 'c1' },
      courseId: 'c1',
      maxSyllabus: 3,
    };
    syllabusService.getEditFormViewData.mockResolvedValue(viewData);
    const req = buildReq();
    const res = buildRes();

    await controller.formEdit('s1', res, req);

    expect(res.render).toHaveBeenCalledWith('admin/course/edit_syllabus', {
      user: req.user,
      ...viewData,
    });
  });

  it('detailQuiz mengarahkan sesuai hasil service bila quiz tidak ada', async () => {
    syllabusService.resolveQuizDetailPage.mockResolvedValue({
      action: 'not_found',
      redirectUrl: '/syllabus/s1',
    });
    const req = buildReq();
    const res = buildRes();

    await controller.detailQuiz('s1', res, req);

    expect(res.redirect).toHaveBeenCalledWith('/syllabus/s1');
  });

  it('removeQuiz kembali ke referer detail program admin', async () => {
    syllabusService.removeQuiz.mockResolvedValue({ syllabusId: 's1' });
    const referer = 'http://localhost/program/detail/program/admin/c1';
    const req = buildReq({ headers: { referer } } as Partial<Request>);
    const res = buildRes();

    await controller.removeQuiz('quiz-1', res, req);

    expect(res.redirect).toHaveBeenCalledWith(referer);
  });

  it('removeQuiz kembali ke halaman sebelumnya saat gagal', async () => {
    syllabusService.removeQuiz.mockRejectedValue(new Error('quiz not found'));
    const req = buildReq();
    const res = buildRes();

    await controller.removeQuiz('quiz-1', res, req);

    expect(flash).toHaveBeenCalledWith('error', 'quiz not found');
    expect(res.redirect).toHaveBeenCalledWith('back');
  });

  it('detailForUser meneruskan redirect kunci silabus', async () => {
    syllabusService.resolveLearnDetailPage.mockResolvedValue({
      action: 'redirect_error',
      message: 'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.',
      redirectUrl: '/program/myProgram/user-1?courseId=c1',
    });
    const req = buildReq();
    const res = buildRes();

    await controller.detailForUser('s1', res, req);

    expect(flash).toHaveBeenCalledWith(
      'error',
      'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.',
    );
    expect(res.redirect).toHaveBeenCalledWith(
      '/program/myProgram/user-1?courseId=c1',
    );
  });

  it('downloadMaterialById men-stream berkas presentasi', async () => {
    const stream = Readable.from(['x']);
    const pipeSpy = jest.spyOn(stream, 'pipe').mockReturnValue(stream as never);
    syllabusService.resolveLearnMaterialDownload.mockResolvedValue({
      action: 'stream',
      stream,
      filename: 'deck.pptx',
      contentType: 'application/pptx',
    });
    const req = buildReq();
    const res = buildRes();

    await controller.downloadMaterialById('s1', 'm1', res, req);

    expect(res.set).toHaveBeenCalledWith({
      'Content-Type': 'application/pptx',
      'Content-Disposition': 'attachment; filename="deck.pptx"',
    });
    expect(pipeSpy).toHaveBeenCalledWith(res);
  });

  it('downloadMaterialById memakai res.download untuk berkas lokal', async () => {
    syllabusService.resolveLearnMaterialDownload.mockResolvedValue({
      action: 'download_local',
      filePath: '/tmp/a.pdf',
      filename: 'a.pdf',
    });
    const req = buildReq();
    const res = buildRes();

    await controller.downloadMaterialById('s1', 'm1', res, req);

    expect(res.download).toHaveBeenCalledWith('/tmp/a.pdf', 'a.pdf');
  });

  it('remove menampilkan pesan error service dan kembali ke detail program', async () => {
    syllabusService.remove.mockRejectedValue(new Error('sudah selesai'));
    const req = buildReq();
    const res = buildRes();

    await controller.remove('s1', 'c1', res, req);

    expect(flash).toHaveBeenCalledWith('error', 'sudah selesai');
    expect(res.redirect).toHaveBeenCalledWith(
      '/program/detail/program/admin/c1',
    );
  });
});
