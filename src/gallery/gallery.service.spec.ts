import { Logger, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as fs from 'fs/promises';
import * as path from 'path';
import { CategoriesService } from 'src/categories/categories.service';
import { Category } from 'src/entities/category.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { GalleryService } from './gallery.service';
import { GalleryMediaService } from './services/gallery-media.service';
import { GalleryMutationService } from './services/gallery-mutation.service';
import { GalleryQueryService } from './services/gallery-query.service';

jest.mock('fs/promises', () => ({
  unlink: jest.fn(),
}));

describe('GalleryService', () => {
  let service: GalleryService;
  let mediaService: GalleryMediaService;
  let galleryRepo: ReturnType<typeof createMockRepo>;
  let categoriesService: {
    findAll: jest.Mock;
    findOne: jest.Mock;
  };

  const createMockRepo = () => ({
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn((v: unknown) => v),
    save: jest.fn((v: unknown) => Promise.resolve(v)),
    remove: jest.fn((v: unknown) => Promise.resolve(v)),
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    galleryRepo = createMockRepo();
    categoriesService = {
      findAll: jest.fn(),
      findOne: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GalleryService,
        GalleryQueryService,
        GalleryMutationService,
        GalleryMediaService,
        {
          provide: getRepositoryToken(Gallery),
          useValue: galleryRepo,
        },
        {
          provide: CategoriesService,
          useValue: categoriesService,
        },
      ],
    }).compile();

    service = module.get(GalleryService);
    mediaService = module.get(GalleryMediaService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('query methods', () => {
    it('findAll returns galleries ordered by no ASC with category relation', async () => {
      const items = [{ id: 'g-1', no: '1' }] as Gallery[];
      galleryRepo.find.mockResolvedValue(items);

      await expect(service.findAll()).resolves.toBe(items);
      expect(galleryRepo.find).toHaveBeenCalledWith({
        relations: ['category'],
        order: { no: 'ASC' },
      });
    });

    it('findOne throws NotFoundException when gallery does not exist', async () => {
      galleryRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('getIndexViewData fetches gallery and programs in parallel', async () => {
      const gallery = [{ id: 'g-1' }] as Gallery[];
      const programs = [{ id: 'c-1' }] as Category[];
      galleryRepo.find.mockResolvedValue(gallery);
      categoriesService.findAll.mockResolvedValue(programs);

      await expect(service.getIndexViewData()).resolves.toEqual({
        gallery,
        programs,
      });
    });

    it('getCreateFormViewData returns the category object', async () => {
      const category = { id: 'c-1' } as Category;
      categoriesService.findOne.mockResolvedValue(category);

      await expect(service.getCreateFormViewData('c-1')).resolves.toEqual({
        category,
      });
    });

    it('getEditFormViewData returns gallery and its category', async () => {
      const category = { id: 'c-1' } as Category;
      const gallery = { id: 'g-1', category } as Gallery;
      galleryRepo.findOne.mockResolvedValue(gallery);

      await expect(service.getEditFormViewData('g-1')).resolves.toEqual({
        gallery,
        category,
      });
    });
  });

  describe('createWithImage', () => {
    it('returns error without touching DB when no image was uploaded', async () => {
      const result = await service.createWithImage(
        { title: 'Test', description: 'Desc', categoryId: 'cat-1' },
        { uploadedImageUrls: [] },
      );

      expect(result).toEqual({
        status: 'error',
        message: 'No image uploaded',
        redirectUrl: '/category/cat-1',
      });
      expect(galleryRepo.save).not.toHaveBeenCalled();
    });

    it('creates gallery with next free slot and returns ok redirect', async () => {
      galleryRepo.find.mockResolvedValue([{ id: 'existing', no: '1' }]);
      galleryRepo.save.mockResolvedValue({
        id: 'g-new',
        no: '2',
        filePath: '/uploads/program/new.png',
        category: { id: 'cat-1' },
      });

      const result = await service.createWithImage(
        { title: 'New', description: 'Desc', categoryId: 'cat-1' },
        { uploadedImageUrls: ['/uploads/program/new.png'] },
      );

      expect(galleryRepo.create).toHaveBeenCalledWith({
        title: 'New',
        description: 'Desc',
        filePath: '/uploads/program/new.png',
        no: '2',
        category: { id: 'cat-1' },
      });
      expect(result.status).toBe('ok');
      expect(result.redirectUrl).toBe('/category/cat-1');
    });

    it('cleans up orphan uploaded file when save fails', async () => {
      galleryRepo.find.mockResolvedValue([]);
      galleryRepo.save.mockRejectedValue(new Error('DB write failed'));

      const result = await service.createWithImage(
        { title: 'New', description: 'Desc', categoryId: 'cat-1' },
        { uploadedImageUrls: ['/uploads/program/orphan.png'] },
      );

      expect(result).toEqual({
        status: 'error',
        message: 'DB write failed',
        redirectUrl: '/category/cat-1',
      });
      expect(fs.unlink).toHaveBeenCalledWith(
        path.resolve(process.cwd(), 'public', 'uploads/program/orphan.png'),
      );
    });
  });

  describe('updateWithImage', () => {
    it('deletes old file only after DB save succeeds when image is replaced', async () => {
      const existing = {
        id: 'g-1',
        title: 'Old',
        filePath: '/uploads/program/old.png',
        category: { id: 'cat-1' },
      } as Gallery;
      galleryRepo.findOne.mockResolvedValue(existing);
      galleryRepo.save.mockImplementation((entity: Gallery) =>
        Promise.resolve(entity),
      );

      const result = await service.updateWithImage(
        'g-1',
        { title: 'Updated' },
        { uploadedImageUrls: ['/uploads/program/new.png'] },
      );

      expect(result.status).toBe('ok');
      expect(result.redirectUrl).toBe('/category/cat-1');
      expect(fs.unlink).toHaveBeenCalledWith(
        path.resolve(process.cwd(), 'public', 'uploads/program/old.png'),
      );
      expect(galleryRepo.save).toHaveBeenCalledTimes(1);
    });

    it('does not delete old file when image is unchanged', async () => {
      const existing = {
        id: 'g-1',
        title: 'Old',
        filePath: '/uploads/program/old.png',
        category: { id: 'cat-1' },
      } as Gallery;
      galleryRepo.findOne.mockResolvedValue(existing);
      galleryRepo.save.mockResolvedValue(existing);

      const result = await service.updateWithImage(
        'g-1',
        { title: 'Updated' },
        {},
      );

      expect(result.status).toBe('ok');
      expect(fs.unlink).not.toHaveBeenCalled();
    });

    it('cleans up orphan new file and redirects with fallback when update fails', async () => {
      galleryRepo.findOne.mockResolvedValue({
        id: 'g-1',
        filePath: '/uploads/program/old.png',
        category: { id: 'cat-1' },
      });
      galleryRepo.save.mockRejectedValue(new Error('Update failed'));

      const result = await service.updateWithImage(
        'g-1',
        { title: 'Updated' },
        { uploadedImageUrls: ['/uploads/program/orphan.png'] },
      );

      expect(result).toEqual({
        status: 'error',
        message: 'Update failed',
        redirectUrl: '/category/',
      });
      expect(fs.unlink).toHaveBeenCalledWith(
        path.resolve(process.cwd(), 'public', 'uploads/program/orphan.png'),
      );
    });
  });

  describe('removeWithAssets', () => {
    it('queries once, deletes DB record before file, and returns category redirect', async () => {
      const gallery = {
        id: 'g-1',
        filePath: '/uploads/program/item.png',
        category: { id: 'cat-1' },
      } as Gallery;
      galleryRepo.findOne.mockResolvedValue(gallery);

      const result = await service.removeWithAssets('g-1');

      expect(galleryRepo.findOne).toHaveBeenCalledTimes(1);
      expect(galleryRepo.remove).toHaveBeenCalledWith(gallery);
      expect(fs.unlink).toHaveBeenCalledWith(
        path.resolve(process.cwd(), 'public', 'uploads/program/item.png'),
      );
      expect(result).toEqual({
        status: 'ok',
        redirectUrl: '/category/cat-1',
      });
    });

    it('returns both raw message and flash fallback on error', async () => {
      galleryRepo.findOne.mockRejectedValue(new Error(''));

      const result = await service.removeWithAssets('g-1');

      expect(result).toEqual({
        status: 'error',
        message: '',
        flashMessage: 'Gallery failed to delete',
        redirectUrl: '/category',
      });
      expect(fs.unlink).not.toHaveBeenCalled();
    });
  });

  describe('GalleryMediaService.deleteFile', () => {
    it('ignores path traversal attempts outside public directory', async () => {
      await mediaService.deleteFile('../../secret.txt');
      expect(fs.unlink).not.toHaveBeenCalled();
    });
  });
});
