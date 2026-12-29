import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CategoriesService } from 'src/categories/categories.service';
import { Gallery } from 'src/entities/gallery.entity';
import {
  GalleryCreateFormViewData,
  GalleryEditFormViewData,
  GalleryIndexViewData,
} from '../gallery.types';

@Injectable()
export class GalleryQueryService {
  constructor(
    @InjectRepository(Gallery)
    private readonly galleryRepository: Repository<Gallery>,
    private readonly categoriesService: CategoriesService,
  ) {}

  async findAll(): Promise<Gallery[]> {
    return this.galleryRepository.find({
      relations: ['category'],
      order: { no: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Gallery> {
    const gallery = await this.galleryRepository.findOne({
      where: { id },
      relations: ['category'],
    });

    if (!gallery) {
      throw new NotFoundException(`Gallery dengan id ${id} tidak ditemukan`);
    }

    return gallery;
  }

  async findByKategori(categoryId: string): Promise<Gallery[]> {
    return this.galleryRepository.find({
      where: { category: { id: categoryId } },
      relations: ['category'],
      order: { no: 'ASC' },
    });
  }

  async getIndexViewData(): Promise<GalleryIndexViewData> {
    const [gallery, programs] = await Promise.all([
      this.findAll(),
      this.categoriesService.findAll(),
    ]);
    return { gallery, programs };
  }

  async getCreateFormViewData(
    categoryId: string,
  ): Promise<GalleryCreateFormViewData> {
    const category = await this.categoriesService.findOne(categoryId);
    return { category };
  }

  async getEditFormViewData(
    galleryId: string,
  ): Promise<GalleryEditFormViewData> {
    const gallery = await this.findOne(galleryId);
    return {
      gallery,
      category: gallery.category,
    };
  }
}
