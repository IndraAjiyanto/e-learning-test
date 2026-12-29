import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from 'src/entities/category.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { noGallery } from 'src/entities/types/no-gallery';
import { CreateGalleryDto } from '../dto/create-gallery.dto';
import { UpdateGalleryDto } from '../dto/update-gallery.dto';
import {
  GalleryCreateResult,
  GalleryRemoveResult,
  GalleryUpdateResult,
  GalleryUploadBody,
} from '../gallery.types';
import {
  buildCategoryRedirectUrl,
  extractGalleryErrorMessage,
  extractGalleryRawErrorMessage,
  extractUploadedGalleryImageUrl,
  pickNextGallerySlot,
} from '../mappers/gallery.mapper';
import { GalleryMediaService } from './gallery-media.service';
import { GalleryQueryService } from './gallery-query.service';

@Injectable()
export class GalleryMutationService {
  private readonly logger = new Logger(GalleryMutationService.name);

  constructor(
    @InjectRepository(Gallery)
    private readonly galleryRepository: Repository<Gallery>,
    private readonly queryService: GalleryQueryService,
    private readonly mediaService: GalleryMediaService,
  ) {}

  async create(createGalleryDto: CreateGalleryDto): Promise<Gallery> {
    const { categoryId, no, ...rest } = createGalleryDto;
    const gallery = this.galleryRepository.create({
      ...rest,
      no: no ?? (await this.nextFreeNo(categoryId)),
      category: categoryId ? { id: categoryId } : null,
    });
    return this.galleryRepository.save(gallery);
  }

  async update(
    galleryId: string,
    updateGalleryDto: UpdateGalleryDto & { filePath?: string },
  ): Promise<Gallery> {
    const gallery = await this.queryService.findOne(galleryId);
    const oldFilePath = gallery.filePath;
    const { categoryId, ...rest } = updateGalleryDto;

    Object.assign(gallery, rest);

    if (categoryId !== undefined) {
      gallery.category = categoryId ? ({ id: categoryId } as Category) : null;
    }

    const saved = await this.galleryRepository.save(gallery);

    // Hapus file lama hanya jika gambar diganti dengan yang baru
    if (rest.filePath && oldFilePath && rest.filePath !== oldFilePath) {
      await this.mediaService.deleteFile(oldFilePath);
    }

    return saved;
  }

  async remove(id: string): Promise<void> {
    const gallery = await this.queryService.findOne(id);
    await this.galleryRepository.remove(gallery);
    await this.mediaService.deleteFile(gallery.filePath);
  }

  async createWithImage(
    createGalleryDto: CreateGalleryDto,
    uploadBody?: GalleryUploadBody,
  ): Promise<GalleryCreateResult> {
    const filePath = extractUploadedGalleryImageUrl(uploadBody);
    if (!filePath) {
      return {
        status: 'error',
        message: 'No image uploaded',
        redirectUrl: buildCategoryRedirectUrl(createGalleryDto.categoryId),
      };
    }

    try {
      const gallery = await this.create({
        ...createGalleryDto,
        filePath,
      });

      return {
        status: 'ok',
        gallery,
        redirectUrl: buildCategoryRedirectUrl(
          gallery.category?.id ?? createGalleryDto.categoryId,
        ),
      };
    } catch (error: unknown) {
      await this.mediaService.deleteFile(filePath);
      return {
        status: 'error',
        message: extractGalleryErrorMessage(error, 'Gallery failed to create'),
        redirectUrl: buildCategoryRedirectUrl(createGalleryDto.categoryId),
      };
    }
  }

  async updateWithImage(
    id: string,
    updateGalleryDto: UpdateGalleryDto,
    uploadBody?: GalleryUploadBody,
  ): Promise<GalleryUpdateResult> {
    const newFilePath = extractUploadedGalleryImageUrl(uploadBody);
    const data: UpdateGalleryDto & { filePath?: string } = newFilePath
      ? { ...updateGalleryDto, filePath: newFilePath }
      : { ...updateGalleryDto };

    try {
      const gallery = await this.update(id, data);
      return {
        status: 'ok',
        gallery,
        redirectUrl: buildCategoryRedirectUrl(gallery.category?.id),
      };
    } catch (error: unknown) {
      if (newFilePath) {
        await this.mediaService.deleteFile(newFilePath);
      }

      const logMessage = extractGalleryErrorMessage(error, '') || String(error);
      this.logger.error(`[Gallery Update Failed] ${logMessage}`);

      return {
        status: 'error',
        message: extractGalleryErrorMessage(error, 'Gallery failed to update'),
        redirectUrl: buildCategoryRedirectUrl(
          updateGalleryDto.categoryId ?? '',
        ),
      };
    }
  }

  async removeWithAssets(id: string): Promise<GalleryRemoveResult> {
    try {
      const gallery = await this.queryService.findOne(id);
      await this.galleryRepository.remove(gallery);
      await this.mediaService.deleteFile(gallery.filePath);

      return {
        status: 'ok',
        redirectUrl: buildCategoryRedirectUrl(gallery.category?.id),
      };
    } catch (error: unknown) {
      return {
        status: 'error',
        message: extractGalleryRawErrorMessage(error, 'Unknown error'),
        flashMessage: extractGalleryErrorMessage(
          error,
          'Gallery failed to delete',
        ),
        redirectUrl: '/category',
      };
    }
  }

  private async nextFreeNo(categoryId?: string): Promise<noGallery> {
    if (!categoryId) return '1';

    const used = await this.galleryRepository.find({
      where: { category: { id: categoryId } },
      select: { id: true, no: true },
    });

    return pickNextGallerySlot(used.map((item) => item.no));
  }
}
