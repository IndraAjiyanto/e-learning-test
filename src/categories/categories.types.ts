import { Alumni } from 'src/entities/alumni.entity';
import { BenefitCategory } from 'src/entities/benefit_category.entity';
import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { CategoryFaq } from 'src/entities/faqs.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { Portofolios } from 'src/entities/portofolios.entity';

export interface CategoryUploadedFilesMap {
  icon?: Express.Multer.File[];
  hero_section_image?: Express.Multer.File[];
}

export interface CategoryUploadFiles {
  iconFile?: Express.Multer.File;
  heroFile?: Express.Multer.File;
}

export interface CategoryFormViewData {
  courseTypes: CourseType[];
  noNumbers: number[];
  takenNumbers: number[];
  takenCategoryNames: string[];
}

export interface CategoryEditFormViewData extends CategoryFormViewData {
  category: Category;
}

export interface CategoryProgramBaseViewData {
  category: Category;
  courses: Course[];
  courseTypes: CourseType[];
  alumni: Alumni[];
  benefit_category: BenefitCategory[];
  faqs: CategoryFaq[];
  gallery: (Gallery | null)[];
}

export type CategoryProgramPageResult =
  | {
      template: 'special_program';
      viewData: CategoryProgramBaseViewData & { isJapan: boolean };
    }
  | {
      template: 'paid_program';
      viewData: CategoryProgramBaseViewData & {
        portfolio: Portofolios[] | null;
      };
    }
  | {
      template: 'free_program';
      viewData: CategoryProgramBaseViewData;
    }
  | null;

export interface CategoryImageValidationOptions {
  maxSize: number;
  allowedTypes: string[];
}

export interface CategoryImageDimensionOptions {
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
}
