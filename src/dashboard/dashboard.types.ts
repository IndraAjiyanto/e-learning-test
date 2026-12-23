import { About } from 'src/entities/about.entity';
import { Alumni } from 'src/entities/alumni.entity';
import { Award } from 'src/entities/award.entity';
import { Background } from 'src/entities/background.entity';
import { Benefit } from 'src/entities/benefit.entity';
import { Category } from 'src/entities/category.entity';
import { CategoryPartner } from 'src/entities/category_partner.entity';
import { Commitment } from 'src/entities/commitment.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Experience } from 'src/entities/experience.entity';
import { Faq } from 'src/entities/faq.entity';
import { Gallery } from 'src/entities/gallery.entity';
import { Mission } from 'src/entities/mission.entity';
import { Paragraph } from 'src/entities/paragraph.entity';
import { Partner } from 'src/entities/partner.entity';
import { Social } from 'src/entities/social.entity';
import { Team } from 'src/entities/team.entity';
import { TeamLead } from 'src/entities/team_lead.entity';
import { Value } from 'src/entities/value.entity';
import { Vision } from 'src/entities/visions.entity';
import {
  corporateTrainingFaqs,
  corporateTrainingPrograms,
} from './corporate-training.data';

export interface PaginationParams {
  page: number;
  limit: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
}

export interface CourseFilterQuery {
  userId?: string;
  category?: string;
  courseType?: string;
  method?: string;
  search?: string;
  status?: string;
  page?: string;
  limit?: string;
}

export interface PortfolioFilterQuery {
  userId?: string;
  categoryId?: string;
  courseTypeId?: string;
  role?: string;
  search?: string;
  page?: string;
  limit?: string;
}

export interface AlumniFilterQuery {
  courseId?: string;
  categoryId?: string;
  search?: string;
  page?: string;
  limit?: string;
}

export interface DashboardHomeViewData {
  partners: Partner[];
  gallery: Gallery[];
  programs: Category[];
  faq: Faq[];
  category: Category[];
  alumni: Alumni[];
  categoryPartner: CategoryPartner[];
  benefits: Benefit[];
  about: About[];
}

export type DashboardHomeResult =
  | {
      status: 'redirect';
      redirectUrl: string;
    }
  | {
      status: 'render';
      data: DashboardHomeViewData;
    };

export interface PortfolioPageViewData {
  category: Category[];
  courseType: CourseType[];
}

export interface AlumniPageViewData {
  course: Course[];
  kategoriList: Category[];
  totalAlumni: number;
}

export interface AboutPageViewData {
  team: Team[];
  social: Social[];
  visions: Vision[];
  commitment: Commitment[];
  value: Value[];
  teamLead: TeamLead[];
  mission: Mission[];
  experience: Experience[];
  award: Award[];
  background: Background[];
  paragraphs: Paragraph[];
}

export interface AboutTeamLeadViewData {
  teamLead: TeamLead[];
  background: Background[];
  experience: Experience[];
  award: Award[];
}

export interface GalleryPageViewData {
  gallery: Gallery[];
  programs: Category[];
}

export interface CorporateTrainingViewData {
  benefits: Benefit[];
  alumni: Alumni[];
  gallery: Gallery[];
  faq: Faq[];
  social: Social[];
  category: Category[];
  programs: Category[];
  courseType: CourseType[];
  categoryPartner: CategoryPartner[];
  partners: Partner[];
  corporateTrainingPrograms: typeof corporateTrainingPrograms;
  corporateTrainingFaqs: typeof corporateTrainingFaqs;
}
