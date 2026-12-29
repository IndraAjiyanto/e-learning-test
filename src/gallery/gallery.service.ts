import { Injectable } from '@nestjs/common';
import { Gallery } from 'src/entities/gallery.entity';
import { CreateGalleryDto } from './dto/create-gallery.dto';
import { UpdateGalleryDto } from './dto/update-gallery.dto';
import {
  GalleryCreateFormViewData,
  GalleryCreateResult,
  GalleryEditFormViewData,
  GalleryIndexViewData,
  GalleryRemoveResult,
  GalleryUpdateResult,
  GalleryUploadBody,
} from './gallery.types';
import { GalleryMutationService } from './services/gallery-mutation.service';
import { GalleryQueryService } from './services/gallery-query.service';

/**
 * Facade modul galeri. Mempertahankan seluruh method publik lama dan
 * mendelegasikan orkestrasi controller ke sub-service query dan mutation.
 */
@Injectable()
export class GalleryService {
  constructor(
    private readonly queryService: GalleryQueryService,
    private readonly mutationService: GalleryMutationService,
  ) {}

  // ---------------------------------------------------------------------------
  // Method publik eksisting
  // ---------------------------------------------------------------------------

  create(createGalleryDto: CreateGalleryDto): Promise<Gallery> {
    return this.mutationService.create(createGalleryDto);
  }

  findAll(): Promise<Gallery[]> {
    return this.queryService.findAll();
  }

  findOne(id: string): Promise<Gallery> {
    return this.queryService.findOne(id);
  }

  findByKategori(categoryId: string): Promise<Gallery[]> {
    return this.queryService.findByKategori(categoryId);
  }

  update(
    galleryId: string,
    updateGalleryDto: UpdateGalleryDto & { filePath?: string },
  ): Promise<Gallery> {
    return this.mutationService.update(galleryId, updateGalleryDto);
  }

  remove(id: string): Promise<void> {
    return this.mutationService.remove(id);
  }

  // ---------------------------------------------------------------------------
  // Workflow untuk GalleryController
  // ---------------------------------------------------------------------------

  getIndexViewData(): Promise<GalleryIndexViewData> {
    return this.queryService.getIndexViewData();
  }

  getCreateFormViewData(
    categoryId: string,
  ): Promise<GalleryCreateFormViewData> {
    return this.queryService.getCreateFormViewData(categoryId);
  }

  getEditFormViewData(galleryId: string): Promise<GalleryEditFormViewData> {
    return this.queryService.getEditFormViewData(galleryId);
  }

  createWithImage(
    createGalleryDto: CreateGalleryDto,
    uploadBody?: GalleryUploadBody,
  ): Promise<GalleryCreateResult> {
    return this.mutationService.createWithImage(createGalleryDto, uploadBody);
  }

  updateWithImage(
    id: string,
    updateGalleryDto: UpdateGalleryDto,
    uploadBody?: GalleryUploadBody,
  ): Promise<GalleryUpdateResult> {
    return this.mutationService.updateWithImage(
      id,
      updateGalleryDto,
      uploadBody,
    );
  }

  removeWithAssets(id: string): Promise<GalleryRemoveResult> {
    return this.mutationService.removeWithAssets(id);
  }
}
