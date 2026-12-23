import { Course } from 'src/entities/course.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import type { QuizService } from 'src/quiz/quiz.service';
import type { SyllabusUserDetail } from './services/syllabus-query.service';

export type { SyllabusUserDetail };

/** Identitas user yang sedang mengakses halaman belajar silabus. */
export interface SyllabusViewer {
  id: string;
  role: string;
}

export type SyllabusWithCompletion = Syllabus & { isCompleted: boolean };

export type SyllabusLookupResult = Syllabus | SyllabusWithCompletion;

export interface PptEmbedInfo {
  embedUrl: string;
  isGoogleSlides: boolean;
  isLocalFile: boolean;
}

export interface SyllabusEditFormViewData {
  syllabus: SyllabusLookupResult;
  course: Course;
  courseId: string | undefined;
  maxSyllabus: number;
}

export interface SyllabusCreateQuizFormViewData {
  syllabus: SyllabusLookupResult;
  syllabusId: string;
  course: Course;
  courseId: string | undefined;
}

export interface SyllabusAdminDetailViewData {
  syllabus: Syllabus;
  course: Course;
  courseId: string | undefined;
  isCompleted: boolean;
}

export interface SyllabusQuizDetailViewData {
  quiz: Quiz;
  syllabus: Syllabus | null;
  course: Course | null;
  courseId: string | undefined;
  questions: Awaited<ReturnType<QuizService['findQuestions']>>;
  scores: Awaited<ReturnType<QuizService['findScore']>>;
  isAttempted: boolean;
}

export type SyllabusQuizDetailResult =
  | {
      action: 'not_found';
      redirectUrl: string;
    }
  | {
      action: 'render';
      viewData: SyllabusQuizDetailViewData;
    };

export interface SyllabusQuizRemovalResult {
  syllabusId: string | undefined;
}

export interface SyllabusRedirectErrorResult {
  action: 'redirect_error';
  message: string;
  redirectUrl: string;
}

export type SyllabusLearnDetailResult =
  | SyllabusRedirectErrorResult
  | {
      action: 'render';
      viewData: SyllabusUserDetail & { bareShell: true };
    };

export type SyllabusPptMaterialItem =
  SyllabusUserDetail['pptMaterials'][number];

export interface SyllabusPptViewerViewData {
  syllabus: Syllabus;
  course: Course;
  pptList: SyllabusPptMaterialItem[];
  selected: SyllabusPptMaterialItem & PptEmbedInfo;
  bareShell: true;
}

export type SyllabusPptViewerResult =
  | SyllabusRedirectErrorResult
  | {
      action: 'render';
      viewData: SyllabusPptViewerViewData;
    };

export type SyllabusMaterialDownloadResult =
  | SyllabusRedirectErrorResult
  | {
      action: 'stream';
      stream: NodeJS.ReadableStream;
      filename: string;
      contentType: string;
    }
  | {
      action: 'download_local';
      filePath: string;
      filename: string;
    }
  | {
      action: 'redirect_external';
      redirectUrl: string;
    };
