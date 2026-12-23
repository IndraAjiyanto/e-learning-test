import { Alumni } from 'src/entities/alumni.entity';
import { Course } from 'src/entities/course.entity';

export interface AlumniUploadBody {
  uploadedImageUrls?: string[];
}

export interface RawAlumniFilterQuery {
  category_id?: unknown;
  course_id?: unknown;
  search?: unknown;
  page?: unknown;
  limit?: unknown;
}

export interface AlumniFilterQuery {
  categoryId?: string;
  courseId?: string;
  search?: string;
  page: number;
  limit: number;
}

export interface AlumniFilterResult {
  data: Alumni[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AlumniPaginatedResponse {
  data: Alumni[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
}

export interface AlumniCreateByCategoryViewData {
  course: Course[];
}

export interface AlumniEditByCategoryViewData {
  alumni: Alumni;
  course: Course[];
}
