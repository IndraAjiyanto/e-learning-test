import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnswerTask } from 'src/entities/answer_task.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { Course } from 'src/entities/course.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { Session } from 'src/entities/session.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { User } from 'src/entities/user.entity';
import { CreateLogbookDto } from './dto/create-logbook.dto';
import { LogbookService } from './logbook.service';
import { LogbookMediaService } from './services/logbook-media.service';
import { LogbookMutationService } from './services/logbook-mutation.service';
import { LogbookProgressService } from './services/logbook-progress.service';
import { LogbookQueryService } from './services/logbook-query.service';

type RepoMock = {
  find: jest.Mock;
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  delete: jest.Mock;
  remove: jest.Mock;
  createQueryBuilder: jest.Mock;
};

const createRepoMock = (): RepoMock => ({
  find: jest.fn().mockResolvedValue([]),
  findOne: jest.fn().mockResolvedValue(null),
  create: jest.fn((data: unknown) => data),
  save: jest.fn((data: unknown) => Promise.resolve(data)),
  update: jest.fn().mockResolvedValue(undefined),
  delete: jest.fn().mockResolvedValue(undefined),
  remove: jest.fn((data: unknown) => Promise.resolve(data)),
  createQueryBuilder: jest.fn(),
});

/** Query builder chainable yang selalu mengembalikan `getCount`/`getMany`. */
const createQueryBuilderMock = (count = 0, many: unknown[] = []) => {
  const qb: Record<string, jest.Mock> = {};
  for (const method of [
    'innerJoin',
    'leftJoin',
    'where',
    'andWhere',
    'select',
    'orderBy',
  ]) {
    qb[method] = jest.fn(() => qb);
  }
  qb.getCount = jest.fn().mockResolvedValue(count);
  qb.getMany = jest.fn().mockResolvedValue(many);
  return qb;
};

describe('LogbookService', () => {
  let service: LogbookService;
  let repos: Record<string, RepoMock>;
  let mediaService: { deleteFile: jest.Mock };

  const bootcampSession = {
    id: 'session-1',
    sessionOrder: 1,
    isFinal: false,
    weeks: {
      id: 'week-1',
      weekNumber: 1,
      course: { id: 'course-1', programType: 'bootcamp' } as Course,
    },
  } as Session;

  const buildLogbook = (overrides: Partial<Logbook> = {}): Logbook =>
    ({
      id: 'logbook-1',
      process: 'process',
      documentation: '/asset/logbook_user/old.png',
      user: { id: 'user-1' } as User,
      session: bootcampSession,
      ...overrides,
    }) as Logbook;

  beforeEach(async () => {
    jest.clearAllMocks();
    repos = {
      logbook: createRepoMock(),
      user: createRepoMock(),
      session: createRepoMock(),
      course: createRepoMock(),
      mentorLogbook: createRepoMock(),
      sessionProgress: createRepoMock(),
      quiz: createRepoMock(),
      quizProgress: createRepoMock(),
      attendance: createRepoMock(),
      answerTask: createRepoMock(),
      score: createRepoMock(),
    };
    mediaService = { deleteFile: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LogbookService,
        LogbookQueryService,
        LogbookMutationService,
        LogbookProgressService,
        { provide: LogbookMediaService, useValue: mediaService },
        { provide: getRepositoryToken(Logbook), useValue: repos.logbook },
        { provide: getRepositoryToken(User), useValue: repos.user },
        { provide: getRepositoryToken(Session), useValue: repos.session },
        { provide: getRepositoryToken(Course), useValue: repos.course },
        {
          provide: getRepositoryToken(MentorLogbook),
          useValue: repos.mentorLogbook,
        },
        {
          provide: getRepositoryToken(SessionProgress),
          useValue: repos.sessionProgress,
        },
        { provide: getRepositoryToken(Quiz), useValue: repos.quiz },
        {
          provide: getRepositoryToken(QuizProgress),
          useValue: repos.quizProgress,
        },
        {
          provide: getRepositoryToken(Attendance),
          useValue: repos.attendance,
        },
        {
          provide: getRepositoryToken(AnswerTask),
          useValue: repos.answerTask,
        },
        { provide: getRepositoryToken(Score), useValue: repos.score },
      ],
    }).compile();

    service = module.get<LogbookService>(LogbookService);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('submitLogbook', () => {
    const dto = {
      activity: 'Belajar',
      activityDetails: 'Detail',
      otherDocumentation: 'https://example.com',
      obstacles: '-',
    } as CreateLogbookDto;

    it('returns disabled and cleans up the upload when the program has logbook off', async () => {
      repos.session.findOne.mockResolvedValue({
        ...bootcampSession,
        weeks: {
          ...bootcampSession.weeks,
          course: {
            id: 'course-1',
            programType: 'non_bootcamp',
            logbookEnabled: false,
          } as Course,
        },
      });

      const result = await service.submitLogbook(
        'session-1',
        dto,
        { id: 'user-1', role: 'user' },
        { uploadedImageUrls: ['/asset/logbook_user/new.png'] },
      );

      expect(result).toEqual({
        status: 'disabled',
        redirectUrl: '/users/profile',
      });
      expect(repos.logbook.save).not.toHaveBeenCalled();
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/asset/logbook_user/new.png',
      );
    });

    it('creates a participant logbook in process status and redirects to myProgram', async () => {
      repos.session.findOne.mockResolvedValue(bootcampSession);
      repos.user.findOne.mockResolvedValue({ id: 'user-1' });

      const result = await service.submitLogbook(
        'session-1',
        { ...dto, process: 'approved', userId: 'someone-else' },
        { id: 'user-1', role: 'user' },
        { uploadedImageUrls: ['/asset/logbook_user/new.png'] },
      );

      expect(repos.user.findOne).toHaveBeenCalledWith({
        where: { id: 'user-1' },
      });
      expect(repos.logbook.create).toHaveBeenCalledWith(
        expect.objectContaining({
          process: 'process',
          userId: 'user-1',
          sessionId: 'session-1',
          documentation: '/asset/logbook_user/new.png',
        }),
      );
      expect(repos.sessionProgress.save).not.toHaveBeenCalled();
      expect(mediaService.deleteFile).not.toHaveBeenCalled();
      expect(result).toEqual({
        status: 'created',
        audience: 'user',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });
    });

    it('auto-approves admin logbooks and applies attendance progress', async () => {
      repos.session.findOne.mockResolvedValue(bootcampSession);
      repos.user.findOne.mockResolvedValue({ id: 'user-2' });

      const result = await service.submitLogbook(
        'session-1',
        { ...dto, userId: 'user-2' },
        { id: 'admin-1', role: 'admin' },
        {},
      );

      expect(repos.logbook.create).toHaveBeenCalledWith(
        expect.objectContaining({ process: 'approved', documentation: null }),
      );
      expect(repos.sessionProgress.save).toHaveBeenCalledWith(
        expect.objectContaining({
          user: { id: 'user-2' },
          session: { id: 'session-1' },
          logbook: true,
          isAttended: true,
        }),
      );
      expect(repos.attendance.save).toHaveBeenCalled();
      expect(result).toEqual({
        status: 'created',
        audience: 'admin',
        redirectUrl: '/session/session-1',
      });
    });

    it('returns failed and removes the orphan upload when a duplicate exists', async () => {
      repos.session.findOne.mockResolvedValue(bootcampSession);
      repos.user.findOne.mockResolvedValue({ id: 'user-1' });
      repos.logbook.findOne.mockResolvedValue({ id: 'existing' });

      const result = await service.submitLogbook(
        'session-1',
        dto,
        { id: 'user-1', role: 'user' },
        { uploadedImageUrls: ['/asset/logbook_user/new.png'] },
      );

      expect(result).toEqual({
        status: 'failed',
        audience: 'user',
        message: 'This user already has a logbook for this session.',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/asset/logbook_user/new.png',
      );
    });

    it('propagates NotFoundException when the session does not exist', async () => {
      repos.session.findOne.mockResolvedValue(null);
      repos.user.findOne.mockResolvedValue({ id: 'user-1' });

      await expect(
        service.submitLogbook('missing', dto, { id: 'user-1', role: 'user' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateWithDocumentation', () => {
    it('saves new documentation, resets status, then deletes the old file', async () => {
      const logbook = buildLogbook({ process: 'rejected' });
      repos.logbook.findOne.mockResolvedValue(logbook);
      repos.logbook.save.mockImplementation(() => {
        expect(mediaService.deleteFile).not.toHaveBeenCalled();
        return Promise.resolve(logbook);
      });

      const result = await service.updateWithDocumentation(
        'logbook-1',
        { activity: 'Updated' },
        { id: 'user-1', role: 'user' },
        {
          hasNewDocumentation: true,
          uploadBody: { uploadedImageUrls: ['/asset/logbook_user/new.png'] },
        },
      );

      expect(logbook).toMatchObject({
        activity: 'Updated',
        process: 'process',
        documentation: '/asset/logbook_user/new.png',
      });
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/asset/logbook_user/old.png',
      );
      expect(result).toEqual({
        status: 'updated',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });
    });

    it('keeps existing documentation when no new file is uploaded', async () => {
      const logbook = buildLogbook();
      repos.logbook.findOne.mockResolvedValue(logbook);

      const result = await service.updateWithDocumentation(
        'logbook-1',
        { activity: 'Updated' },
        { id: 'admin-1', role: 'super_admin' },
        { hasNewDocumentation: false, uploadBody: {} },
      );

      expect(logbook.documentation).toBe('/asset/logbook_user/old.png');
      expect(mediaService.deleteFile).not.toHaveBeenCalled();
      expect(result).toEqual({
        status: 'updated',
        redirectUrl: '/session/session-1',
      });
    });

    it('cleans up the new upload and keeps the old file when saving fails', async () => {
      repos.logbook.findOne.mockResolvedValue(buildLogbook());
      repos.logbook.save.mockRejectedValue(new Error('DB down'));

      const result = await service.updateWithDocumentation(
        'logbook-1',
        {},
        { id: 'user-1', role: 'user' },
        {
          hasNewDocumentation: true,
          uploadBody: { uploadedImageUrls: ['/asset/logbook_user/new.png'] },
        },
      );

      expect(mediaService.deleteFile).toHaveBeenCalledTimes(1);
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/asset/logbook_user/new.png',
      );
      expect(result).toEqual({
        status: 'failed',
        message: 'DB down',
        redirectUrl: '/program/myProgram/user-1?courseId=course-1',
      });
    });
  });

  describe('updateProcessStatus', () => {
    it('refuses to change an already approved logbook', async () => {
      repos.logbook.findOne.mockResolvedValue(
        buildLogbook({ process: 'approved' }),
      );

      const result = await service.updateProcessStatus(
        'logbook-1',
        {},
        'rejected',
      );

      expect(result).toEqual({
        status: 'locked',
        redirectUrl: '/session/session-1',
      });
      expect(repos.logbook.save).not.toHaveBeenCalled();
    });

    it('marks progress as rejected when rejecting a pending logbook', async () => {
      const logbook = buildLogbook();
      repos.logbook.findOne.mockResolvedValue(logbook);

      const result = await service.updateProcessStatus(
        'logbook-1',
        {},
        'rejected',
      );

      expect(repos.sessionProgress.save).toHaveBeenCalledWith({
        user: { id: 'user-1' },
        session: { id: 'session-1' },
        logbook: false,
      });
      expect(logbook.process).toBe('rejected');
      expect(result).toEqual({
        status: 'updated',
        redirectUrl: '/session/session-1',
      });
    });

    it('returns failed with fallback message on unexpected errors', async () => {
      repos.logbook.findOne.mockResolvedValue(buildLogbook());
      repos.logbook.save.mockRejectedValue('weird');

      const result = await service.updateProcessStatus(
        'logbook-1',
        {},
        'approved',
      );

      expect(result).toEqual({
        status: 'failed',
        message: 'logbooks failed to update proses',
        redirectUrl: '/session/session-1',
      });
    });
  });

  describe('removeWithAssets', () => {
    it('removes the record before deleting its documentation file', async () => {
      const logbook = buildLogbook();
      repos.logbook.findOne.mockResolvedValue(logbook);
      repos.session.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(0, []),
      );
      repos.logbook.remove.mockImplementation(() => {
        expect(mediaService.deleteFile).not.toHaveBeenCalled();
        return Promise.resolve(logbook);
      });

      await service.removeWithAssets('logbook-1');

      expect(repos.logbook.findOne).toHaveBeenCalledTimes(1);
      expect(repos.logbook.remove).toHaveBeenCalledWith(logbook);
      expect(mediaService.deleteFile).toHaveBeenCalledWith(
        '/asset/logbook_user/old.png',
      );
    });

    it('blocks deletion when the participant already progressed', async () => {
      repos.logbook.findOne.mockResolvedValue(buildLogbook());
      repos.session.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(0, [{ id: 'session-2' }]),
      );
      repos.attendance.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(1),
      );
      repos.logbook.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(0),
      );
      repos.answerTask.createQueryBuilder.mockReturnValue(
        createQueryBuilderMock(0),
      );

      await expect(service.removeWithAssets('logbook-1')).rejects.toThrow(
        BadRequestException,
      );
      expect(repos.logbook.remove).not.toHaveBeenCalled();
      expect(mediaService.deleteFile).not.toHaveBeenCalled();
    });
  });

  describe('findUsers', () => {
    it('returns unique attendees who do not have a logbook yet', async () => {
      repos.logbook.find.mockResolvedValue([{ user: { id: 'u-1' } }]);
      repos.attendance.find.mockResolvedValue([
        { user: { id: 'u-1' } },
        { user: { id: 'u-2' } },
        { user: { id: 'u-2' } },
        { user: null },
      ]);

      const users = await service.findUsers('session-1');

      expect(users).toEqual([{ id: 'u-2' }]);
    });
  });

  describe('findOne', () => {
    it('throws NotFoundException when missing', async () => {
      await expect(service.findOne('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
