import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import axios from 'axios';
import * as fsSync from 'node:fs';
import * as fsPromises from 'node:fs/promises';
import { Readable } from 'node:stream';
import { Material } from 'src/entities/materials.entity';
import { Session } from 'src/entities/session.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { GoogleSlidesService } from './google-slides.service';
import { MaterialService } from './material.service';
import { MaterialMutationService } from './services/material-mutation.service';
import { MaterialQueryService } from './services/material-query.service';

jest.mock('node:fs', () => ({
  ...jest.requireActual<typeof import('node:fs')>('node:fs'),
  existsSync: jest.fn(),
}));
jest.mock('node:fs/promises', () => ({
  ...jest.requireActual<typeof import('node:fs/promises')>('node:fs/promises'),
  unlink: jest.fn(),
}));

describe('MaterialService', () => {
  let service: MaterialService;

  const materialRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((data: Record<string, unknown>) => ({ ...data })),
    save: jest.fn((data: Record<string, unknown>) => Promise.resolve(data)),
    remove: jest.fn((data: Record<string, unknown>) => Promise.resolve(data)),
  };

  const sessionRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
  };

  const syllabusRepository = {
    findOne: jest.fn(),
  };

  const googleSlidesService = {
    upload: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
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

    service = module.get<MaterialService>(MaterialService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('assertSyllabusSlotAvailable', () => {
    it('menolak upload kedua untuk jenis berkas yang sama', async () => {
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-1',
        fileType: 'pdf',
      });

      await expect(
        service.assertSyllabusSlotAvailable('syl-1', 'pdf'),
      ).rejects.toThrow(BadRequestException);
    });

    it('meloloskan upload saat slot jenis berkas masih kosong', async () => {
      materialRepository.findOne.mockResolvedValue(null);

      await expect(
        service.assertSyllabusSlotAvailable('syl-1', 'pdf'),
      ).resolves.toBeUndefined();
    });

    it('tidak membatasi jumlah materi milik session', async () => {
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-1',
        fileType: 'pdf',
      });

      await expect(
        service.assertSyllabusSlotAvailable('syl-1', 'pdf'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('create', () => {
    it('membuat materi syllabus saat slot jenis berkas kosong', async () => {
      syllabusRepository.findOne.mockResolvedValue({ id: 'syl-1' });
      materialRepository.findOne.mockResolvedValue(null);

      const result = await service.create({
        title: 'Modul PDF',
        file: '/asset/asset-silabus/modul.pdf',
        fileType: 'pdf',
        syllabusId: 'syl-1',
      } as never);

      expect(result).toMatchObject({
        title: 'Modul PDF',
        fileType: 'pdf',
        syllabus: { id: 'syl-1' },
      });
    });

    it('menolak materi syllabus kedua dengan jenis berkas yang sama', async () => {
      syllabusRepository.findOne.mockResolvedValue({ id: 'syl-1' });
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-1',
        fileType: 'pdf',
      });

      await expect(
        service.create({
          title: 'Modul PDF 2',
          file: '/asset/asset-silabus/modul-2.pdf',
          fileType: 'pdf',
          syllabusId: 'syl-1',
        } as never),
      ).rejects.toThrow(BadRequestException);

      expect(materialRepository.save).not.toHaveBeenCalled();
    });

    it('membolehkan materi syllabus dengan jenis berkas berbeda', async () => {
      syllabusRepository.findOne.mockResolvedValue({ id: 'syl-1' });
      materialRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create({
          title: 'Slide PPT',
          file: 'https://docs.google.com/presentation/d/abc/pub',
          fileType: 'ppt',
          syllabusId: 'syl-1',
        } as never),
      ).resolves.toBeDefined();
    });

    it('meloloskan materi session walau syllabus sudah punya PDF', async () => {
      sessionRepository.findOne.mockResolvedValue({ id: 'ses-1' });
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-1',
        fileType: 'pdf',
      });

      await expect(
        service.create({
          title: 'PDF Pertemuan 1',
          file: '/asset/asset-materi-1.pdf',
          fileType: 'pdf',
          sessionId: 'ses-1',
        } as never),
      ).resolves.toBeDefined();

      expect(materialRepository.save).toHaveBeenCalled();
    });

    it('menolak syllabus yang tidak ditemukan', async () => {
      syllabusRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create({
          title: 'Modul PDF',
          file: '/asset/asset-silabus/modul.pdf',
          fileType: 'pdf',
          syllabusId: 'syl-x',
        } as never),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('PDF lifecycle (create & update)', () => {
    it('membersihkan orphan PDF baru jika createSessionPdf gagal disimpan ke DB', async () => {
      const unlinkMock = (fsPromises.unlink as jest.Mock).mockResolvedValue(
        undefined,
      );
      sessionRepository.findOne.mockResolvedValue(null);

      await expect(
        service.createSessionPdf({
          sessionId: 'missing-session',
          dto: { title: 'Test PDF' } as never,
          file: { originalname: 'test.pdf', size: 1000 } as Express.Multer.File,
          uploadedFileUrl: '/asset/material/pdf/orphan.pdf',
        }),
      ).rejects.toThrow(NotFoundException);

      expect(unlinkMock).toHaveBeenCalled();
    });

    it('menghapus berkas PDF lama hanya setelah update DB berhasil', async () => {
      const unlinkMock = (fsPromises.unlink as jest.Mock).mockResolvedValue(
        undefined,
      );
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-pdf-1',
        file: '/asset/materi/pdf/old.pdf',
        fileType: 'pdf',
        session: { id: 'ses-1' },
      });
      materialRepository.save.mockResolvedValueOnce({ id: 'mat-pdf-1' });

      const result = await service.updatePdfMaterial({
        id: 'mat-pdf-1',
        dto: { title: 'Updated PDF' },
        file: { originalname: 'new.pdf', size: 4096 } as Express.Multer.File,
        uploadedFileUrl: '/asset/materi/pdf/new.pdf',
      });

      expect(result).toEqual({ ok: true, redirectPath: '/session/ses-1' });
      expect(unlinkMock).toHaveBeenCalledWith(
        expect.stringContaining('old.pdf'),
      );
    });

    it('membersihkan berkas PDF baru dan mempertahankan berkas lama jika simpan DB gagal', async () => {
      const unlinkMock = (fsPromises.unlink as jest.Mock).mockResolvedValue(
        undefined,
      );
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-pdf-1',
        file: '/asset/materi/pdf/old.pdf',
        fileType: 'pdf',
        session: { id: 'ses-1' },
      });
      materialRepository.save.mockRejectedValueOnce(
        new Error('DB write error'),
      );

      const result = await service.updatePdfMaterial({
        id: 'mat-pdf-1',
        dto: { title: 'Updated PDF' },
        file: { originalname: 'new.pdf', size: 4096 } as Express.Multer.File,
        uploadedFileUrl: '/asset/materi/pdf/new.pdf',
      });

      expect(result).toEqual({
        ok: false,
        redirectPath: '/session/ses-1',
        message: 'DB write error',
      });
      expect(unlinkMock).toHaveBeenCalledWith(
        expect.stringContaining('new.pdf'),
      );
      expect(unlinkMock).not.toHaveBeenCalledWith(
        expect.stringContaining('old.pdf'),
      );
    });
  });

  describe('PPT lifecycle & validation (create & update)', () => {
    it('menolak createSessionPpt bila file dan link diisi bersamaan', async () => {
      await expect(
        service.createSessionPpt({
          sessionId: 'ses-1',
          dto: {
            title: 'Slide',
            link: 'https://docs.google.com/presentation/d/e/123/pub',
            downloadUrl: 'https://docs.google.com/presentation/d/123/edit',
          } as never,
          file: { originalname: 'deck.pptx', size: 500 } as Express.Multer.File,
        }),
      ).rejects.toThrow(
        'Please choose either a file upload or a Google Slides link, not both.',
      );

      expect(googleSlidesService.upload).not.toHaveBeenCalled();
    });

    it('membersihkan slide Google Drive baru jika simpan DB gagal saat createSessionPpt', async () => {
      googleSlidesService.upload.mockResolvedValueOnce({
        url: 'https://docs.google.com/presentation/d/e/new/pub',
        fileId: 'drive-new-1',
      });
      sessionRepository.findOne.mockResolvedValue(null);

      await expect(
        service.createSessionPpt({
          sessionId: 'missing-ses',
          dto: {
            title: 'Slide',
            downloadUrl: 'https://docs.google.com/presentation/d/new/edit',
          } as never,
          file: { originalname: 'deck.pptx', size: 500 } as Express.Multer.File,
        }),
      ).rejects.toThrow(NotFoundException);

      expect(googleSlidesService.delete).toHaveBeenCalledWith(
        'https://docs.google.com/presentation/d/e/new/pub',
        'drive-new-1',
      );
    });

    it('menghapus slide Drive lama setelah updatePptMaterial beralih ke link terpublikasi', async () => {
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-ppt-1',
        file: 'https://docs.google.com/presentation/d/old/pub',
        driveFileId: 'drive-old-1',
        downloadUrl: 'https://docs.google.com/presentation/d/old/edit',
        fileType: 'ppt',
        syllabus: { id: 'syl-1' },
      });
      materialRepository.save.mockResolvedValueOnce({ id: 'mat-ppt-1' });

      const result = await service.updatePptMaterial({
        id: 'mat-ppt-1',
        dto: {
          link: 'https://docs.google.com/presentation/d/e/published/pub',
        },
      });

      expect(result).toEqual({ ok: true, redirectPath: '/syllabus/syl-1' });
      expect(googleSlidesService.delete).toHaveBeenCalledWith(
        'https://docs.google.com/presentation/d/old/pub',
        'drive-old-1',
      );
    });
  });

  describe('remove', () => {
    it('menghapus record DB terlebih dahulu lalu membersihkan slide Google Drive', async () => {
      materialRepository.findOne.mockResolvedValue({
        id: 'mat-ppt-1',
        file: 'https://docs.google.com/presentation/d/abc/pub',
        driveFileId: 'drive-abc',
        fileType: 'ppt',
        session: { id: 'ses-1' },
      });

      await service.remove('mat-ppt-1');

      expect(materialRepository.remove).toHaveBeenCalled();
      expect(googleSlidesService.delete).toHaveBeenCalledWith(
        'https://docs.google.com/presentation/d/abc/pub',
        'drive-abc',
      );
    });
  });

  describe('viewer & download resolution', () => {
    it('merakit data viewer session dan menandai berkas lokal yang hilang', async () => {
      (fsSync.existsSync as jest.Mock).mockReturnValue(false);
      sessionRepository.findOne.mockResolvedValue({ id: 'ses-1' });
      materialRepository.find.mockResolvedValue([
        { id: 'm-1', file: '/asset/material/pdf/missing.pdf', fileType: 'pdf' },
        { id: 'm-2', file: 'https://cdn.example.com/ok.pdf', fileType: 'pdf' },
      ]);

      const result = await service.resolveSessionMaterialViewer(
        'pdf',
        'ses-1',
        'm-1',
      );

      expect(result).not.toBeNull();
      expect(result?.view).toBe('materi/pdf');
      expect(result?.viewData.selected?.id).toBe('m-1');
      expect(result?.viewData.selectedMissing).toBe(true);
      expect(result?.viewData.materi[1].missing).toBe(false);
    });

    it('menolak unduhan berkas bertipe video', async () => {
      materialRepository.findOne.mockResolvedValue({
        id: 'm-vid',
        fileType: 'video',
        session: { id: 'ses-1' },
      });

      const result = await service.resolveMaterialDownload('m-vid');
      expect(result).toEqual({
        action: 'error',
        message: 'Berkas video tidak dapat diunduh.',
      });
    });

    it('melakukan streaming PPTX dari Google Slides export URL', async () => {
      const fakeStream = Readable.from(['pptx-bytes']);
      const axiosGetSpy = jest
        .spyOn(axios, 'get')
        .mockResolvedValueOnce({ data: fakeStream });
      materialRepository.findOne.mockResolvedValue({
        id: 'm-ppt',
        title: 'Deck Pertemuan 1',
        fileType: 'ppt',
        downloadUrl: 'https://docs.google.com/presentation/d/deck123/edit',
        session: { id: 'ses-1' },
      });

      const result = await service.resolveMaterialDownload('m-ppt');

      expect(axiosGetSpy).toHaveBeenCalledWith(
        'https://docs.google.com/presentation/d/deck123/export/pptx',
        expect.objectContaining({ responseType: 'stream', timeout: 30000 }),
      );
      expect(result).toEqual({
        action: 'stream',
        stream: fakeStream,
        filename: 'Deck Pertemuan 1.pptx',
        contentType:
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      });
    });

    it('mengalihkan ke URL eksternal untuk PDF eksternal', async () => {
      materialRepository.findOne.mockResolvedValue({
        id: 'm-pdf',
        title: 'Modul',
        file: 'https://storage.example.com/modul.pdf',
        fileType: 'pdf',
        session: { id: 'ses-1' },
      });

      const result = await service.resolveMaterialDownload('m-pdf');
      expect(result).toEqual({
        action: 'redirect_external',
        redirectUrl: 'https://storage.example.com/modul.pdf',
      });
    });
  });
});
