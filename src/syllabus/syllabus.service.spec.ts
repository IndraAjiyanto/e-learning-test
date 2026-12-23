import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import axios from 'axios';
import * as fsSync from 'node:fs';
import { Readable } from 'node:stream';
import { CoursesService } from 'src/courses/courses.service';
import { Course } from 'src/entities/course.entity';
import { Material } from 'src/entities/materials.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Score } from 'src/entities/score.entity';
import { Syllabus } from 'src/entities/syllabus.entity';
import { SyllabusProgress } from 'src/entities/syllabus_progress.entity';
import { UserCourse } from 'src/entities/user_course.entity';
import { QuizService } from 'src/quiz/quiz.service';
import { SyllabusLearningService } from './services/syllabus-learning.service';
import { SyllabusMutationService } from './services/syllabus-mutation.service';
import { SyllabusQueryService } from './services/syllabus-query.service';
import { SyllabusService } from './syllabus.service';

jest.mock('node:fs', () => ({
  ...jest.requireActual<typeof import('node:fs')>('node:fs'),
  existsSync: jest.fn(),
}));

describe('SyllabusService', () => {
  let service: SyllabusService;

  const syllabusRepository = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((data: Record<string, unknown>) => ({ ...data })),
    save: jest.fn((data: Record<string, unknown>) =>
      Promise.resolve({ id: 'syl-new', ...data }),
    ),
    remove: jest.fn((data: Record<string, unknown>) => Promise.resolve(data)),
  };
  const courseRepository = { findOne: jest.fn() };
  const syllabusProgressRepository = {
    findOne: jest.fn(),
    save: jest.fn((data: Record<string, unknown>) => Promise.resolve(data)),
  };
  const userCourseRepository = { find: jest.fn() };
  const quizRepository = {
    find: jest.fn(),
    create: jest.fn((data: Record<string, unknown>) => ({ ...data })),
    save: jest.fn((data: Record<string, unknown>) =>
      Promise.resolve({ id: 'quiz-new', ...data }),
    ),
  };
  const scoreRepository = { find: jest.fn() };
  const materialRepository = { find: jest.fn() };
  const quizService = {
    findOne: jest.fn(),
    findQuestions: jest.fn(),
    findScore: jest.fn(),
    remove: jest.fn(),
  };
  const coursesService = { findSyllabusForUser: jest.fn() };

  const viewer = { id: 'user-1', role: 'user' };
  const existsSyncMock = fsSync.existsSync as unknown as jest.Mock;

  const buildSyllabus = (materials: Partial<Material>[] = []) => ({
    id: 'syl-1',
    title: 'Silabus 1',
    course: { id: 'course-1' },
    quiz: [],
    materials,
  });

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SyllabusService,
        SyllabusQueryService,
        SyllabusMutationService,
        SyllabusLearningService,
        { provide: getRepositoryToken(Syllabus), useValue: syllabusRepository },
        { provide: getRepositoryToken(Course), useValue: courseRepository },
        {
          provide: getRepositoryToken(SyllabusProgress),
          useValue: syllabusProgressRepository,
        },
        {
          provide: getRepositoryToken(UserCourse),
          useValue: userCourseRepository,
        },
        { provide: getRepositoryToken(Quiz), useValue: quizRepository },
        { provide: getRepositoryToken(Score), useValue: scoreRepository },
        { provide: getRepositoryToken(Material), useValue: materialRepository },
        { provide: QuizService, useValue: quizService },
        { provide: CoursesService, useValue: coursesService },
      ],
    }).compile();

    service = module.get<SyllabusService>(SyllabusService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('menolak bila course tidak ditemukan', async () => {
      courseRepository.findOne.mockResolvedValue(null);
      await expect(
        service.create({ title: 't', description: 'd' }, 'course-x'),
      ).rejects.toThrow(NotFoundException);
    });

    it('menolak bila program sudah memiliki silabus final', async () => {
      courseRepository.findOne.mockResolvedValue({ id: 'course-1' });
      syllabusRepository.findOne.mockResolvedValue({ id: 'final' });
      await expect(
        service.create(
          { title: 't', description: 'd', syllabusNumber: 1 },
          'course-1',
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('menyimpan silabus, mem-parse content & membuat progres peserta', async () => {
      courseRepository.findOne.mockResolvedValue({ id: 'course-1' });
      syllabusRepository.findOne
        .mockResolvedValueOnce({ syllabusNumber: 2 }) // findCourseSyllabus
        .mockResolvedValueOnce(null) // hasFinal
        .mockResolvedValueOnce({ isFinal: false }); // previousSyllabus
      userCourseRepository.find.mockResolvedValue([
        { user: { id: 'u1' } },
        { user: { id: 'u2' } },
      ]);
      syllabusProgressRepository.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'existing' });

      const result = await service.create(
        {
          title: 'Judul',
          description: 'Desc',
          content: '{"blocks":[]}',
          isFinal: 'true' as unknown as boolean,
        },
        'course-1',
      );

      expect(syllabusRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content: { blocks: [] },
          syllabusNumber: 3,
          isFinal: true,
        }),
      );
      expect(result.id).toBe('syl-new');
      expect(syllabusProgressRepository.save).toHaveBeenCalledTimes(1);
    });
  });

  describe('update', () => {
    it('mempertahankan isFinal lama bila tidak dikirim', async () => {
      syllabusRepository.findOne.mockResolvedValue({
        id: 'syl-1',
        isFinal: true,
        content: { old: true },
      });

      await service.update('syl-1', { title: 'Baru' });

      expect(syllabusRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Baru',
          isFinal: true,
          content: { old: true },
        }),
      );
    });
  });

  describe('remove', () => {
    it('menolak hapus silabus yang sudah diselesaikan user', async () => {
      syllabusRepository.findOne.mockResolvedValue({ id: 'syl-1' });
      quizRepository.find.mockResolvedValue([
        { minScore: 60, scores: [{ score: 80 }] },
      ]);
      await expect(service.remove('syl-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(syllabusRepository.remove).not.toHaveBeenCalled();
    });

    it('menghapus silabus yang belum diselesaikan', async () => {
      syllabusRepository.findOne.mockResolvedValue({ id: 'syl-1' });
      quizRepository.find.mockResolvedValue([]);
      await service.remove('syl-1');
      expect(syllabusRepository.remove).toHaveBeenCalledWith({ id: 'syl-1' });
    });
  });

  describe('createQuiz', () => {
    it('membuat quiz & mereset status quiz progres peserta', async () => {
      syllabusRepository.findOne.mockResolvedValue(buildSyllabus());
      userCourseRepository.find.mockResolvedValue([{ user: { id: 'u1' } }]);
      syllabusProgressRepository.findOne.mockResolvedValue({
        id: 'p1',
        quiz: true,
      });

      const quiz = await service.createQuiz('syl-1', {
        title: 'Kuis',
        minScore: '70',
        duration: '30',
      });

      expect(quiz).toMatchObject({ quizName: 'Kuis', minScore: 70 });
      expect(syllabusProgressRepository.save).toHaveBeenCalledWith({
        id: 'p1',
        quiz: false,
      });
    });

    it('menolak minScore di atas 100 tanpa menyimpan quiz', async () => {
      syllabusRepository.findOne.mockResolvedValue(buildSyllabus());

      await expect(
        service.createQuiz('syl-1', {
          title: 'Kuis',
          minScore: '101',
          duration: '30',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(quizRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('removeQuiz', () => {
    it('menghapus quiz dan mengembalikan id silabus induk', async () => {
      quizService.findOne.mockResolvedValue({ syllabus: { id: 'syl-1' } });
      await expect(service.removeQuiz('quiz-1')).resolves.toEqual({
        syllabusId: 'syl-1',
      });
      expect(quizService.remove).toHaveBeenCalledWith('quiz-1');
    });
  });

  describe('getEditFormViewData', () => {
    it('fallback ke silabus pertama milik course bila id bukan silabus', async () => {
      syllabusRepository.findOne
        .mockRejectedValueOnce(new Error('invalid uuid')) // findOne(id)
        .mockResolvedValueOnce({ syllabusNumber: 4 }); // findCourseSyllabus
      syllabusRepository.find.mockResolvedValue([
        { id: 'syl-a', course: { id: 'course-1' }, quiz: [] },
      ]);

      const viewData = await service.getEditFormViewData('course-1');

      expect(viewData).toMatchObject({
        syllabus: { id: 'syl-a', isCompleted: false },
        courseId: 'course-1',
        maxSyllabus: 4,
      });
    });

    it('mengembalikan null bila silabus tidak ditemukan', async () => {
      syllabusRepository.findOne.mockResolvedValue(null);
      syllabusRepository.find.mockResolvedValue([]);
      await expect(service.getEditFormViewData('x')).resolves.toBeNull();
    });
  });

  describe('resolveQuizDetailPage', () => {
    it('merender detail quiz bila id adalah id quiz', async () => {
      quizService.findOne.mockResolvedValue({
        id: 'quiz-1',
        syllabus: { id: 'syl-1', course: { id: 'course-1' } },
      });
      quizService.findQuestions.mockResolvedValue([{ id: 'q1' }]);
      quizService.findScore.mockResolvedValue([{ id: 's1' }]);

      const result = await service.resolveQuizDetailPage('quiz-1');

      expect(result).toMatchObject({
        action: 'render',
        viewData: {
          courseId: 'course-1',
          questions: [{ id: 'q1' }],
          isAttempted: true,
        },
      });
    });

    it('mengarahkan ke detail silabus bila silabus belum punya quiz', async () => {
      quizService.findOne.mockResolvedValue(null);
      syllabusRepository.findOne.mockResolvedValue({
        id: 'syl-1',
        course: { id: 'course-1' },
        quiz: [],
      });
      syllabusRepository.find.mockResolvedValue([]);

      await expect(service.resolveQuizDetailPage('syl-1')).resolves.toEqual({
        action: 'not_found',
        redirectUrl: '/syllabus/syl-1',
      });
    });
  });

  describe('findDetailForUser', () => {
    it('merakit status quiz, silabus berikutnya, dan materi', async () => {
      syllabusRepository.findOne.mockResolvedValue({
        ...buildSyllabus([
          { id: 'pdf-1', fileType: 'pdf', file: '/a.pdf', fileSizeBytes: 2048 },
          {
            id: 'ppt-1',
            fileType: 'ppt',
            file: 'https://docs.google.com/presentation/d/e/X/pub?start',
          },
        ]),
        quiz: [{ id: 'quiz-1', minScore: 70, questions: [{}, {}] }],
      });
      scoreRepository.find.mockResolvedValue([{ score: 60 }, { score: '75' }]);
      syllabusRepository.find.mockResolvedValue([
        { id: 'syl-1', title: 'Silabus 1' },
        { id: 'syl-2', title: 'Silabus 2' },
      ]);

      const detail = await service.findDetailForUser('syl-1', 'user-1');

      expect(detail.quizStatus).toEqual({
        hasAttempt: true,
        bestScore: 75,
        isPassed: true,
      });
      expect(detail.questionCount).toBe(2);
      expect(detail.next).toEqual({ id: 'syl-2', title: 'Silabus 2' });
      expect(detail.firstPdf?.formattedSize).toBe('2.0 KB');
      expect(detail.firstPpt).toMatchObject({
        isGoogleSlides: true,
        embedUrl: 'https://docs.google.com/presentation/d/e/X/pubembed?start',
      });
      expect(detail.hasDocMaterial).toBe(true);
      expect(detail.hasVideo).toBe(false);
    });

    it('melempar NotFoundException bila silabus tidak ada', async () => {
      syllabusRepository.findOne.mockResolvedValue(null);
      await expect(service.findDetailForUser('x', 'u')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('learning workflow', () => {
    const mockDetail = (materials: Partial<Material>[]) => {
      syllabusRepository.findOne.mockResolvedValue(buildSyllabus(materials));
      syllabusRepository.find.mockResolvedValue([]);
    };

    it('menolak peserta bila silabus masih terkunci', async () => {
      mockDetail([]);
      coursesService.findSyllabusForUser.mockResolvedValue([
        { id: 'syl-1', isUnlocked: false },
      ]);

      await expect(
        service.resolveLearnDetailPage('syl-1', viewer),
      ).resolves.toEqual({
        action: 'redirect_error',
        message: 'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });
    });

    it('melewati cek kunci untuk admin dan merender dengan bareShell', async () => {
      mockDetail([]);
      const result = await service.resolveLearnDetailPage('syl-1', {
        id: 'admin-1',
        role: 'admin',
      });
      expect(coursesService.findSyllabusForUser).not.toHaveBeenCalled();
      expect(result).toMatchObject({
        action: 'render',
        viewData: { bareShell: true, hasAnyMaterial: false },
      });
    });

    it('viewer PPT mengarahkan kembali bila slide belum tersedia', async () => {
      mockDetail([]);
      coursesService.findSyllabusForUser.mockResolvedValue([]);
      await expect(
        service.resolvePptViewerPage('syl-1', undefined, viewer),
      ).resolves.toEqual({
        action: 'redirect_error',
        message: 'Slide presentasi belum tersedia.',
        redirectUrl: '/syllabus/learn/syl-1',
      });
    });

    it('viewer PPT memilih slide sesuai materialId', async () => {
      mockDetail([
        { id: 'ppt-1', fileType: 'ppt', file: '/uploads/a.pptx' },
        { id: 'ppt-2', fileType: 'ppt', file: '/uploads/b.pptx' },
      ]);
      coursesService.findSyllabusForUser.mockResolvedValue([]);

      const result = await service.resolvePptViewerPage(
        'syl-1',
        'ppt-2',
        viewer,
      );

      expect(result).toMatchObject({
        action: 'render',
        viewData: {
          selected: { id: 'ppt-2', isLocalFile: true, isGoogleSlides: false },
          bareShell: true,
        },
      });
    });

    it('unduhan PPT di-stream dari URL export Google Slides', async () => {
      mockDetail([
        {
          id: 'ppt-1',
          fileType: 'ppt',
          file: 'https://docs.google.com/presentation/d/e/X/pub',
          downloadUrl: 'https://docs.google.com/presentation/d/DOC/edit',
          originalFileName: 'deck',
        },
      ]);
      coursesService.findSyllabusForUser.mockResolvedValue([]);
      const stream = Readable.from(['x']);
      const getSpy = jest
        .spyOn(axios, 'get')
        .mockResolvedValue({ data: stream });

      const result = await service.resolveLearnMaterialDownload(
        'syl-1',
        'ppt-1',
        viewer,
      );

      expect(getSpy).toHaveBeenCalledWith(
        'https://docs.google.com/presentation/d/DOC/export/pptx',
        expect.objectContaining({ responseType: 'stream' }),
      );
      expect(result).toMatchObject({
        action: 'stream',
        stream,
        filename: 'deck.pptx',
      });
    });

    it('unduhan PPT gagal bila tautan unduhan belum disediakan', async () => {
      mockDetail([{ id: 'ppt-1', fileType: 'ppt', file: '/a.pptx' }]);
      coursesService.findSyllabusForUser.mockResolvedValue([]);

      await expect(
        service.resolveLearnMaterialDownload('syl-1', 'ppt-1', viewer),
      ).resolves.toEqual({
        action: 'redirect_error',
        message: 'Tautan unduhan belum disediakan untuk materi slide ini.',
        redirectUrl: '/syllabus/learn/syl-1',
      });
    });

    it('unduhan PDF eksternal diarahkan langsung ke URL asal', async () => {
      mockDetail([
        { id: 'pdf-1', fileType: 'pdf', file: 'https://cdn.example.com/a.pdf' },
      ]);
      coursesService.findSyllabusForUser.mockResolvedValue([]);

      await expect(
        service.resolveLearnMaterialDownload('syl-1', 'pdf-1', viewer),
      ).resolves.toEqual({
        action: 'redirect_external',
        redirectUrl: 'https://cdn.example.com/a.pdf',
      });
    });

    it('unduhan PDF lokal memakai berkas fisik yang ditemukan', async () => {
      mockDetail([
        {
          id: 'pdf-1',
          fileType: 'pdf',
          file: '/asset/a.pdf',
          originalFileName: 'modul.pdf',
        },
      ]);
      coursesService.findSyllabusForUser.mockResolvedValue([]);
      existsSyncMock.mockReturnValueOnce(false).mockReturnValueOnce(true);

      const result = await service.resolveLearnMaterialDownload(
        'syl-1',
        'pdf-1',
        viewer,
      );

      expect(result).toMatchObject({
        action: 'download_local',
        filename: 'modul.pdf',
      });
    });

    it('unduhan gagal bila materi tidak ditemukan', async () => {
      mockDetail([]);
      coursesService.findSyllabusForUser.mockResolvedValue([]);

      await expect(
        service.resolveLearnMaterialDownload('syl-1', 'missing', viewer),
      ).resolves.toEqual({
        action: 'redirect_error',
        message: 'Berkas materi tidak ditemukan.',
        redirectUrl: '/syllabus/learn/syl-1',
      });
    });
  });
});
