import { Category } from 'src/entities/category.entity';
import { Course } from 'src/entities/course.entity';
import { CourseType } from 'src/entities/course_type.entity';
import { Portofolios } from 'src/entities/portofolios.entity';
import { ProgramCapabilities } from 'src/courses/program-type';
import { CreatePortfolioDto } from './dto/create-portfolio.dto';
import { UpdatePortfolioDto } from './dto/update-portfolio.dto';

export interface PortfolioQuizRef {
  id: string;
  minScore?: number;
}

export interface PortfolioSyllabusRef {
  isFinal?: boolean;
  quiz?: PortfolioQuizRef[];
}

export interface PortfolioScoreRef {
  score: number | string;
  quiz?: { id: string };
}

export interface PortfolioCourseOption {
  value: string;
  label: string;
}

export interface PortfolioPanelCourse {
  id: string;
  name: string;
  startEnd: Course['startEnd'];
  month: Course['month'];
  programType: string;
  hasScheduleAndLocation: boolean;
  category: { id: string; name: string } | null;
  courseType: { id: string; name: string } | null;
  technologies: {
    id: string;
    name: string;
    svg: string | null;
    imgUrl: string | null;
  }[];
}

export interface PortfolioPanelItem {
  id: string;
  title: string;
  description: string;
  link: string;
  content: string;
  contentHtml: string;
  image: string[];
  createdAt: Date;
  user: Portofolios['user'];
  course: PortfolioPanelCourse | null;
  isMine: boolean;
}

export interface PortfolioUploadBody {
  uploadedImageUrls?: string[];
  uploadedAudioUrls?: string[];
}

export interface PortfolioCreateBody extends PortfolioUploadBody {
  from?: string;
  fromCourse?: unknown;
}

export interface PortfolioUpdateBody extends PortfolioUploadBody {
  keepImages?: string | string[];
  'keepImages[]'?: string | string[];
  from?: string;
}

export interface CreatePortfolioWorkflowInput {
  dto: CreatePortfolioDto;
  body: PortfolioCreateBody;
  paramCourseId?: string;
  queryFrom?: unknown;
  userId?: string;
}

export type CreatePortfolioWorkflowResult =
  | {
      status: 'ok';
      data: Portofolios;
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      toastMessage: string;
      redirectUrl: string;
    };

export interface UpdatePortfolioWorkflowInput {
  portfolioId: string;
  courseId: string;
  dto: UpdatePortfolioDto;
  body: PortfolioUpdateBody;
  queryFrom?: unknown;
  userId?: string;
}

export type UpdatePortfolioWorkflowResult =
  | {
      status: 'ok';
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };

export interface RemovePortfolioWorkflowInput {
  portfolioId: string;
  courseId: string;
  userId?: string;
  userRole?: string;
}

export type RemovePortfolioWorkflowResult =
  | {
      status: 'ok';
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      toastMessage: string;
      redirectUrl: string;
    };

export interface MyPortfolioViewData {
  category: Category[];
  courseType: CourseType[];
}

export type FormCreatePageResult =
  | {
      status: 'redirect';
      redirectUrl: string;
    }
  | {
      status: 'render';
      data: {
        isFromCourse: boolean;
        courseId?: string;
        course: PortfolioPanelCourse | null;
        courses: PortfolioCourseOption[];
        bareShell: true;
      };
    };

export interface PortfolioFragmentViewData {
  portfolioData: {
    currentUserId: string;
    canCreatePortfolio: boolean;
    course: PortfolioPanelCourse | null;
    items: PortfolioPanelItem[];
  };
  layout: false;
}

export interface FormEditViewData {
  portfolio: Portofolios;
  isFromCourse: boolean;
  courseId?: string;
  bareShell: true;
}

export interface PortfolioDetailViewData {
  portfolio: Portofolios;
  courseCaps: ProgramCapabilities;
  isFromCourse: boolean;
  courseId?: string;
  bareShell: true;
}
