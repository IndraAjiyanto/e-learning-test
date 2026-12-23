import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Request, Response } from 'express';
import { PassThrough, Readable } from 'node:stream';
import { Material } from 'src/entities/materials.entity';
import { Session } from 'src/entities/session.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { GoogleSlidesService } from './google-slides.service';
import { MaterialController } from './material.controller';
import { MaterialService } from './material.service';
import { MaterialMutationService } from './services/material-mutation.service';
import { MaterialQueryService } from './services/material-query.service';

describe('MaterialController', () => {
  let controller: MaterialController;
  let materialService: MaterialService;

  const materialRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((data: Record<string, unknown>) => ({ ...data })),
    save: jest.fn((data: Record<string, unknown>) => Promise.resolve(data)),
    remove: jest.fn((data: Record<string, unknown>) => Promise.resolve(data)),
  };

  const sessionRepository = { findOne: jest.fn(), find: jest.fn() };
  const syllabusRepository = { findOne: jest.fn() };
  const googleSlidesService = { upload: jest.fn(), delete: jest.fn() };

  const makeReq = (body: Record<string, unknown> = {}) => {
    const flash = jest.fn();
    const req = {
      body,
      user: { id: 'admin-1' },
      flash,
    } as unknown as Request;
    return { req, flash };
  };

  const makeRes = () => {
    const res = {
      redirect: jest.fn(),
      render: jest.fn(),
      download: jest.fn(),
      set: jest.fn(),
    };
    return res as unknown as Response & typeof res;
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [MaterialController],
      providers: [
        MaterialService,
        MaterialQueryService,
        MaterialMutationService,
        { provide: getRepositoryToken(Material), useValue: materialRepository },
        { provide: getRepositoryToken(Session), useValue: sessionRepository },
        { provide: getRepositoryToken(Syllabus), useValue: syllabusRepository },
        { provide: GoogleSlidesService, useValue: googleSlidesService },
      ],
    }).compile();

    controller = module.get<MaterialController>(MaterialController);
    materialService = module.get<MaterialService>(MaterialService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('formCreateForSyllabus', () => {
    it('mengalihkan admin ke syllabus saat jenis materi sudah terisi', async () => {
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-1',
        fileType: 'pdf',
      });
      const { req, flash } = makeReq();
      const res = makeRes();

      await controller.formCreateForSyllabus('syl-1', 'pdf', req, res);

      expect(res.render).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith('/syllabus/syl-1');
      expect(flash).toHaveBeenCalledWith(
        'toastError',
        expect.stringContaining('Material Already Exists'),
      );
    });

    it('menampilkan form create saat slot jenis materi masih kosong', async () => {
      materialRepository.findOne.mockResolvedValue(null);
      const { req } = makeReq();
      const res = makeRes();

      await controller.formCreateForSyllabus('syl-1', 'ppt', req, res);

      expect(res.redirect).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalledWith(
        'admin/materi/create',
        expect.objectContaining({ syllabusId: 'syl-1', syllabusMode: true }),
      );
    });

    it('mengabaikan jenis berkas yang tidak dikenal', async () => {
      const { req } = makeReq();
      const res = makeRes();

      await controller.formCreateForSyllabus('syl-1', 'zip', req, res);

      expect(materialRepository.findOne).not.toHaveBeenCalled();
      expect(res.render).toHaveBeenCalled();
    });
  });

  describe('createPdfForSyllabus', () => {
    it('menolak PDF kedua pada syllabus yang sama', async () => {
      syllabusRepository.findOne.mockResolvedValue({ id: 'syl-1' });
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-1',
        fileType: 'pdf',
      });
      const { req } = makeReq({
        uploadedFileUrls: ['/asset/material/pdf/baru.pdf'],
      });
      const res = makeRes();

      await controller.createPdfForSyllabus({} as never, res, 'syl-1', req, {
        originalname: 'baru.pdf',
        size: 1024,
      } as never);

      expect(materialRepository.save).not.toHaveBeenCalled();
      expect(res.redirect).toHaveBeenCalledWith('/syllabus/syl-1');
    });

    it('menyimpan nama & ukuran berkas asli agar terlihat student', async () => {
      syllabusRepository.findOne.mockResolvedValue({ id: 'syl-1' });
      materialRepository.findOne.mockResolvedValue(null);
      const { req } = makeReq({
        uploadedFileUrls: ['/asset/material/pdf/modul.pdf'],
      });
      const res = makeRes();

      await controller.createPdfForSyllabus({} as never, res, 'syl-1', req, {
        originalname: 'modul.pdf',
        size: 2048,
      } as never);

      expect(materialRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          originalFileName: 'modul.pdf',
          fileSizeBytes: 2048,
          fileType: 'pdf',
          file: '/asset/material/pdf/modul.pdf',
        }),
      );
      expect(res.redirect).toHaveBeenCalledWith('/syllabus/syl-1');
    });
  });

  describe('downloadMaterial', () => {
    it('mem-pipe stream PPTX beserta header attachment', async () => {
      const sourceStream = Readable.from(['slides']);
      jest
        .spyOn(materialService, 'resolveMaterialDownload')
        .mockResolvedValueOnce({
          action: 'stream',
          stream: sourceStream,
          filename: 'Slide 1.pptx',
          contentType:
            'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        });

      const { req } = makeReq();
      const sink = new PassThrough() as unknown as Response & {
        set: jest.Mock;
      };
      sink.set = jest.fn();

      await controller.downloadMaterial('mat-1', sink, req);

      expect(sink.set).toHaveBeenCalledWith({
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'Content-Disposition': 'attachment; filename="Slide%201.pptx"',
      });
    });

    it('menampilkan flash error dan redirect back bila berkas gagal diunduh', async () => {
      jest
        .spyOn(materialService, 'resolveMaterialDownload')
        .mockResolvedValueOnce({
          action: 'error',
          message: 'Berkas fisik tidak ditemukan di server.',
        });

      const { req, flash } = makeReq();
      const res = makeRes();

      await controller.downloadMaterial('mat-404', res, req);

      expect(flash).toHaveBeenCalledWith(
        'error',
        'Berkas fisik tidak ditemukan di server.',
      );
      expect(res.redirect).toHaveBeenCalledWith('back');
    });
  });

  describe('update & remove endpoints', () => {
    it('mengalihkan ke redirectPath dengan toast sukses saat updatePdf berhasil', async () => {
      jest.spyOn(materialService, 'updatePdfMaterial').mockResolvedValueOnce({
        ok: true,
        redirectPath: '/session/ses-1',
      });
      const { req, flash } = makeReq({
        uploadedFileUrls: ['/asset/materi/pdf/new.pdf'],
      });
      const res = makeRes();

      await controller.updatePdf(
        'mat-1',
        { originalname: 'new.pdf', size: 512 } as Express.Multer.File,
        { title: 'Judul Baru' },
        req,
        res,
      );

      expect(flash).toHaveBeenCalledWith(
        'toast',
        expect.stringContaining('Changes Saved'),
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/ses-1');
    });

    it('menampilkan toast error dan tetap redirect ke redirectPath saat updatePpt gagal', async () => {
      jest.spyOn(materialService, 'updatePptMaterial').mockResolvedValueOnce({
        ok: false,
        redirectPath: '/syllabus/syl-1',
        message: 'Invalid link',
      });
      const { req, flash } = makeReq();
      const res = makeRes();

      await controller.updatePpt(
        'mat-2',
        { link: 'bad' },
        req,
        res,
        undefined as never,
      );

      expect(flash).toHaveBeenCalledWith(
        'toastError',
        expect.stringContaining('Invalid link'),
      );
      expect(res.redirect).toHaveBeenCalledWith('/syllabus/syl-1');
    });

    it('menghapus materi session dan redirect ke halaman session', async () => {
      jest
        .spyOn(materialService, 'remove')
        .mockResolvedValueOnce({} as Material);
      const { req, flash } = makeReq();
      const res = makeRes();

      await controller.remove('mat-1', 'ses-9', res, req);

      expect(flash).toHaveBeenCalledWith(
        'toast',
        expect.stringContaining('Material Deleted'),
      );
      expect(res.redirect).toHaveBeenCalledWith('/session/ses-9');
    });
  });
});
