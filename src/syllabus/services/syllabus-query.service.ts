import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { Material } from 'src/entities/materials.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Score } from 'src/entities/score.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { QuizService } from 'src/quiz/quiz.service';
import {
  buildPptEmbedInfo,
  formatMaterialBytes,
  formatVideoDuration,
  hasPassingQuizScore,
  isYoutubeUrl,
  toVideoEmbedUrl,
} from '../mappers/syllabus.mapper';
import type {
  SyllabusAdminDetailViewData,
  SyllabusCreateQuizFormViewData,
  SyllabusEditFormViewData,
  SyllabusLookupResult,
  SyllabusQuizDetailResult,
  SyllabusWithCompletion,
} from '../syllabus.types';

export type SyllabusUserDetail = Awaited<
  ReturnType<SyllabusQueryService['findDetailForUser']>
>;

/**
 * Query & perakitan View-Model silabus (admin & peserta). Tidak melakukan
 * mutasi data apa pun.
 */
@Injectable()
export class SyllabusQueryService {
  constructor(
    @InjectRepository(Syllabus)
    private readonly syllabusRepository: Repository<Syllabus>,

    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,

    @InjectRepository(Score)
    private readonly scoreRepository: Repository<Score>,

    @InjectRepository(Material)
    private readonly materialRepository: Repository<Material>,

    private readonly quizService: QuizService,
  ) {}

  async findCourseSyllabus(courseId: string): Promise<number> {
    const syllabus = await this.syllabusRepository.findOne({
      where: { course: { id: courseId } },
      order: { syllabusNumber: 'DESC' },
    });
    if (!syllabus) {
      return 0;
    }
    return syllabus.syllabusNumber;
  }

  async getSyllabusNumber(courseId: string): Promise<number> {
    const lastNumber = await this.findCourseSyllabus(courseId);
    return lastNumber + 1;
  }

  async findByCourse(courseId: string): Promise<SyllabusWithCompletion[]> {
    const list = await this.syllabusRepository.find({
      where: { course: { id: courseId } },
      order: { syllabusNumber: 'ASC', createdAt: 'ASC' },
      relations: ['quiz', 'quiz.questions', 'quiz.scores'],
    });

    return list.map((syllabus) => ({
      ...syllabus,
      isCompleted: hasPassingQuizScore(syllabus.quiz),
    }));
  }

  async findOne(syllabusId: string) {
    return await this.syllabusRepository.findOne({
      where: { id: syllabusId },
      relations: ['course', 'quiz', 'quiz.questions', 'quiz.questions.answers'],
    });
  }

  async findQuiz(syllabusId: string) {
    return await this.quizRepository.find({
      where: { syllabus: { id: syllabusId } },
      relations: ['questions'],
    });
  }

  async findMaterialsByType(
    syllabusId: string,
    fileType: Material['fileType'],
  ) {
    return await this.materialRepository.find({
      where: { syllabus: { id: syllabusId }, fileType },
      order: { id: 'ASC' },
    });
  }

  async isSyllabusCompleted(syllabusId: string): Promise<boolean> {
    const quizzes = await this.quizRepository.find({
      where: { syllabus: { id: syllabusId } },
      relations: ['scores'],
    });
    return hasPassingQuizScore(quizzes);
  }

  /**
   * Cari silabus berdasarkan ID; bila gagal, anggap `id` sebagai ID course dan
   * ambil silabus pertamanya (fallback tautan lama).
   */
  async resolveSyllabusWithCourseFallback(
    id: string,
  ): Promise<SyllabusLookupResult | null> {
    const syllabus = await this.findOne(id).catch(() => null);
    if (syllabus) {
      return syllabus;
    }
    const syllabusList = await this.findByCourse(id).catch(
      (): SyllabusWithCompletion[] => [],
    );
    return syllabusList && syllabusList.length > 0 ? syllabusList[0] : null;
  }

  async getEditFormViewData(
    id: string,
  ): Promise<SyllabusEditFormViewData | null> {
    const syllabus = await this.resolveSyllabusWithCourseFallback(id);
    if (!syllabus) {
      return null;
    }
    const maxSyllabus = await this.findCourseSyllabus(syllabus.course?.id);
    return {
      syllabus,
      course: syllabus.course,
      courseId: syllabus.course?.id,
      maxSyllabus,
    };
  }

  async getCreateQuizFormViewData(
    id: string,
  ): Promise<SyllabusCreateQuizFormViewData | null> {
    const syllabus = await this.resolveSyllabusWithCourseFallback(id);
    if (!syllabus) {
      return null;
    }
    return {
      syllabus,
      syllabusId: syllabus.id,
      course: syllabus.course,
      courseId: syllabus.course?.id,
    };
  }

  async getAdminDetailViewData(
    syllabusId: string,
  ): Promise<SyllabusAdminDetailViewData | null> {
    const [syllabus, isCompleted] = await Promise.all([
      this.findOne(syllabusId),
      this.isSyllabusCompleted(syllabusId),
    ]);
    if (!syllabus) {
      return null;
    }
    return {
      syllabus,
      course: syllabus.course,
      courseId: syllabus.course?.id,
      isCompleted,
    };
  }

  /**
   * Resolusi halaman detail quiz admin. `id` dapat berupa ID quiz, ID silabus,
   * atau ID course (dicari berurutan).
   */
  async resolveQuizDetailPage(id: string): Promise<SyllabusQuizDetailResult> {
    let quiz: Quiz | null = null;
    let syllabus: Syllabus | null = null;
    let course: Course | null = null;

    // 1. Cek apakah id adalah id Quiz
    const foundQuiz = await this.quizService.findOne(id).catch(() => null);
    if (foundQuiz) {
      quiz = foundQuiz;
      syllabus = foundQuiz.syllabus || null;
      course = syllabus?.course || foundQuiz.weeks?.course || null;
    }

    // 2. Jika bukan quiz, cek apakah id adalah id Syllabus
    if (!quiz) {
      const foundSyllabus = await this.findOne(id).catch(() => null);
      if (foundSyllabus) {
        syllabus = foundSyllabus;
        course = foundSyllabus.course || null;
        quiz = foundSyllabus.quiz?.[0] || null;
      }
    }

    // 3. Jika bukan syllabus, cek apakah id adalah id Course
    if (!quiz) {
      const syllabusList =
        (await this.findByCourse(id).catch(
          (): SyllabusWithCompletion[] => [],
        )) || [];
      const syllabusWithQuiz = syllabusList.find(
        (s) => s?.quiz && s.quiz.length > 0,
      );
      if (syllabusWithQuiz) {
        syllabus = await this.findOne(syllabusWithQuiz.id);
        quiz = syllabus?.quiz?.[0] || null;
        course = syllabus?.course || null;
      }
    }

    if (!quiz) {
      return {
        action: 'not_found',
        redirectUrl: syllabus ? `/syllabus/${syllabus.id}` : '/program',
      };
    }

    const [questions, scores] = await Promise.all([
      this.quizService.findQuestions(quiz.id),
      this.quizService.findScore(quiz.id),
    ]);

    return {
      action: 'render',
      viewData: {
        quiz,
        syllabus,
        course,
        courseId: course?.id,
        questions,
        scores,
        isAttempted: (scores || []).length > 0,
      },
    };
  }

  async findDetailForUser(syllabusId: string, userId: string) {
    const syllabus = await this.syllabusRepository.findOne({
      where: { id: syllabusId },
      relations: ['course', 'quiz', 'quiz.questions', 'materials'],
    });
    if (!syllabus) {
      throw new NotFoundException('Syllabus not found');
    }

    const quiz = syllabus.quiz?.[0] || null;
    const minScore = quiz?.minScore ?? 80;
    const questionCount = quiz?.questions?.length ?? 0;

    // Skor user & daftar silabus saudara tidak saling bergantung.
    const [scores, siblings] = await Promise.all([
      quiz
        ? this.scoreRepository.find({
            where: { user: { id: userId }, quiz: { id: quiz.id } },
          })
        : Promise.resolve([] as Score[]),
      // Silabus berikutnya, agar quiz-card bisa menyebutkan tujuan setelah lulus.
      this.syllabusRepository.find({
        where: { course: { id: syllabus.course?.id } },
        order: { syllabusNumber: 'ASC', createdAt: 'ASC' },
        select: ['id', 'title'],
      }),
    ]);

    const hasAttempt = quiz ? scores.length > 0 : false;
    const bestScore: number | null = hasAttempt
      ? Math.max(...scores.map((s) => Number(s.score)))
      : null;
    const isPassed = quiz ? bestScore !== null && bestScore >= minScore : false;

    const idx = siblings.findIndex((s) => s.id === syllabus.id);
    const next = idx >= 0 ? siblings[idx + 1] || null : null;

    const materials = syllabus.materials || [];
    const pdfMaterials = materials
      .filter((m) => m.fileType === 'pdf')
      .map((m) => ({
        id: m.id,
        fileType: 'pdf' as const,
        title: m.title || 'Modul PDF',
        file: m.file,
        originalFileName: m.originalFileName || 'Modul.pdf',
        fileSizeBytes: m.fileSizeBytes,
        formattedSize: formatMaterialBytes(m.fileSizeBytes),
      }));

    const pptMaterials = materials
      .filter((m) => m.fileType === 'ppt')
      .map((m) => {
        const fileUrl = m.file || '';
        return {
          id: m.id,
          fileType: 'ppt' as const,
          title: m.title || 'Slide PPTX',
          file: fileUrl,
          ...buildPptEmbedInfo(fileUrl),
          originalFileName: m.originalFileName || 'Slide.pptx',
          fileSizeBytes: m.fileSizeBytes,
          formattedSize: formatMaterialBytes(m.fileSizeBytes),
          driveFileId: m.driveFileId,
        };
      });

    const videoMaterialRow = materials.find((m) => m.fileType === 'video');
    const rawVideoUrl = videoMaterialRow?.file || null;
    const videoDuration = videoMaterialRow?.durationSeconds || null;
    const videoTitle = videoMaterialRow?.title || 'Video Pembelajaran';

    const hasVideo = !!(rawVideoUrl && rawVideoUrl.trim().length > 0);
    const videoEmbedUrl = hasVideo ? toVideoEmbedUrl(rawVideoUrl) : null;
    const isYoutube = isYoutubeUrl(rawVideoUrl);

    const videoMaterial = hasVideo
      ? {
          id: videoMaterialRow?.id,
          fileType: 'video' as const,
          title: videoMaterialRow?.title || 'Video Pembelajaran',
          file: rawVideoUrl,
          embedUrl: videoEmbedUrl,
          isYoutube,
          durationSeconds: videoDuration,
          originalFileName: videoMaterialRow?.originalFileName || '',
          formattedSize: formatMaterialBytes(videoMaterialRow?.fileSizeBytes),
        }
      : null;

    const hasPdf = pdfMaterials.length > 0;
    const hasPpt = pptMaterials.length > 0;
    const hasAnyMaterial = hasPdf || hasPpt || hasVideo;
    const firstPdf = pdfMaterials[0] || null;
    const firstPpt = pptMaterials[0] || null;

    return {
      syllabus,
      course: syllabus.course,
      quiz,
      questionCount,
      minScore,
      quizStatus: { hasAttempt, bestScore, isPassed },
      next,
      materials,
      pdfMaterials,
      pptMaterials,
      firstPdf,
      firstPpt,
      hasVideo,
      videoEmbedUrl,
      videoDuration,
      videoTitle,
      isYoutube,
      videoMaterial,
      videoDurationFormatted: formatVideoDuration(videoDuration),
      hasPdf,
      hasPpt,
      hasDocMaterial: hasPdf || hasPpt,
      hasAnyMaterial,
    };
  }
}
