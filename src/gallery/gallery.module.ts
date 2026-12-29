import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoriesModule } from 'src/categories/categories.module';
import { CommonModule } from 'src/common/common.module';
import { Gallery } from '../entities/gallery.entity';
import { GalleryController } from './gallery.controller';
import { GalleryService } from './gallery.service';
import { GalleryMediaService } from './services/gallery-media.service';
import { GalleryMutationService } from './services/gallery-mutation.service';
import { GalleryQueryService } from './services/gallery-query.service';

@Module({
  imports: [
    CommonModule,
    TypeOrmModule.forFeature([Gallery]),
    CategoriesModule,
  ],
  controllers: [GalleryController],
  providers: [
    GalleryService,
    GalleryQueryService,
    GalleryMutationService,
    GalleryMediaService,
  ],
  exports: [GalleryService],
})
export class GalleryModule {}
