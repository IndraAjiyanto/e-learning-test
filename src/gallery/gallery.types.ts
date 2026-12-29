import { Category } from 'src/entities/category.entity';
import { Gallery } from 'src/entities/gallery.entity';

export interface GalleryUploadBody {
  uploadedImageUrls?: string[];
}

export interface GalleryIndexViewData {
  gallery: Gallery[];
  programs: Category[];
}

export interface GalleryCreateFormViewData {
  category: Category;
}

export interface GalleryEditFormViewData {
  gallery: Gallery;
  category: Category | null;
}

export type GalleryCreateResult =
  | { status: 'ok'; gallery: Gallery; redirectUrl: string }
  | { status: 'error'; message: string; redirectUrl: string };

export type GalleryUpdateResult =
  | { status: 'ok'; gallery: Gallery; redirectUrl: string }
  | { status: 'error'; message: string; redirectUrl: string };

export type GalleryRemoveResult =
  | { status: 'ok'; redirectUrl: string }
  | {
      status: 'error';
      message: string;
      flashMessage: string;
      redirectUrl: string;
    };
