import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Course } from 'src/entities/course.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { SyllabusProgress } from 'src/entities/syllabus_progress.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { validateQuizMinScore } from 'src/quiz/dto/create-quiz.dto';
import { QuizService } from 'src/quiz/quiz.service';
import { CreateSyllabusDto } from '../dto/create-syllabus.dto';
import { UpdateSyllabusDto } from '../dto/update-syllabus.dto';
import {
  parseSyllabusContent,
  parseSyllabusIsFinal,
} from '../mappers/syllabus.mapper';
import type { SyllabusQuizRemovalResult } from '../syllabus.types';
import { SyllabusQueryService } from './syllabus-query.service';

export interface CreateSyllabusQuizInput {
  quizName?: string;
  title?: string;
  minScore?: number | string;
  duration?: number | string;
}

/**
 * Mutasi silabus & quiz silabus beserta aturan domain (finalisasi silabus,
 * kunci hapus bila sudah diselesaikan user, sinkronisasi progres peserta).
 */
@Injectable()
export class SyllabusMutationService {
  constructor(
    @InjectRepository(Syllabus)
    private readonly syllabusRepository: Repository<Syllabus>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(SyllabusProgress)
    private readonly syllabusProgressRepository: Repository<SyllabusProgress>,

    @InjectRepository(UserCourse)
    private readonly userCourseRepository: Repository<UserCourse>,

    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,

    private readonly queryService: SyllabusQueryService,
    private readonly quizService: QuizService,
  ) {}

  async create(createSyllabusDto: CreateSyllabusDto, courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });
    if (!course) {
      throw new NotFoundException('Course not found');
    }

    const syllabusNumber =
      createSyllabusDto.syllabusNumber ??
      (await this.queryService.getSyllabusNumber(courseId));

    const hasFinal = await this.syllabusRepository.findOne({
      where: { course: { id: courseId }, isFinal: true },
    });
    if (hasFinal) {
      throw new BadRequestException(
        'Syllabus for this program is already finalized, cannot add a new syllabus',
      );
    }

    if (syllabusNumber > 1) {
      const previousSyllabus = await this.syllabusRepository.findOne({
        where: { course: { id: courseId }, syllabusNumber: syllabusNumber - 1 },
      });
      if (previousSyllabus && previousSyllabus.isFinal) {
        throw new BadRequestException(
          'Previous syllabus is already finalized, cannot add a new syllabus',
        );
      }
    }

    const parsedContent = parseSyllabusContent(createSyllabusDto.content);

    const data = this.syllabusRepository.create({
      title: createSyllabusDto.title,
      description: createSyllabusDto.description,
      content: (parsedContent ?? undefined) as object | undefined,
      syllabusNumber: syllabusNumber,
      isFinal: parseSyllabusIsFinal(createSyllabusDto.isFinal),
      course: course,
    });
    const syllabus = await this.syllabusRepository.save(data);

    // Buat SyllabusProgress untuk semua user yang enrolled di course ini
    const userCourses = await this.userCourseRepository.find({
      where: { course: { id: course.id }, progress: false },
      relations: ['user'],
    });
    for (const userCourse of userCourses) {
      const existing = await this.syllabusProgressRepository.findOne({
        where: {
          syllabus: { id: syllabus.id },
          user: { id: userCourse.user.id },
        },
      });
      if (!existing) {
        await this.syllabusProgressRepository.save({
          syllabus: syllabus,
          user: userCourse.user,
          quiz: false,
          process: true,
        });
      }
    }

    return syllabus;
  }

  async createQuiz(syllabusId: string, createQuizDto: CreateSyllabusQuizInput) {
    const minScore = validateQuizMinScore(createQuizDto.minScore);
    const syllabus = await this.queryService.findOne(syllabusId);
    if (!syllabus) {
      throw new NotFoundException('Syllabus not found');
    }

    const quiz = this.quizRepository.create({
      quizName: createQuizDto.quizName || createQuizDto.title,
      minScore,
      duration: Number(createQuizDto.duration),
      syllabus: syllabus,
    });
    const newQuiz = await this.quizRepository.save(quiz);

    // Quiz baru: reset status lulus quiz pada progres seluruh peserta.
    if (syllabus.course) {
      const userCourses = await this.userCourseRepository.find({
        where: { course: { id: syllabus.course.id } },
        relations: ['user'],
      });
      for (const uc of userCourses) {
        const existingProgress = await this.syllabusProgressRepository.findOne({
          where: {
            syllabus: { id: syllabus.id },
            user: { id: uc.user.id },
          },
        });
        if (existingProgress) {
          existingProgress.quiz = false;
          await this.syllabusProgressRepository.save(existingProgress);
        }
      }
    }

    return newQuiz;
  }

  /** Hapus quiz silabus dan kembalikan ID silabus induknya untuk redirect. */
  async removeQuiz(quizId: string): Promise<SyllabusQuizRemovalResult> {
    const quiz = await this.quizService.findOne(quizId);
    const syllabusId = quiz?.syllabus?.id;
    await this.quizService.remove(quizId);
    return { syllabusId };
  }

  async update(id: string, updateSyllabusDto: UpdateSyllabusDto) {
    const syllabus = await this.queryService.findOne(id);
    if (!syllabus) {
      throw new NotFoundException('Syllabus not found');
    }

    const parsedContent = parseSyllabusContent(updateSyllabusDto.content);

    const isFinal =
      updateSyllabusDto.isFinal !== undefined
        ? parseSyllabusIsFinal(updateSyllabusDto.isFinal)
        : syllabus.isFinal;

    Object.assign(syllabus, {
      ...updateSyllabusDto,
      ...(parsedContent !== null ? { content: parsedContent } : {}),
      isFinal,
    });
    return await this.syllabusRepository.save(syllabus);
  }

  async remove(id: string) {
    const syllabus = await this.queryService.findOne(id);
    if (!syllabus) {
      throw new NotFoundException('Syllabus not found');
    }

    const isCompleted = await this.queryService.isSyllabusCompleted(id);
    if (isCompleted) {
      throw new BadRequestException(
        'Syllabus cannot be deleted because it has already been completed by a user',
      );
    }

    return await this.syllabusRepository.remove(syllabus);
  }
}
