import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnswerTask } from 'src/entities/answer_task.entity';
import { Assignment } from 'src/entities/assignment.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { Course } from 'src/entities/course.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { Question } from 'src/entities/question.entity';
import { Score } from 'src/entities/score.entity';
import { Session } from 'src/entities/session.entity';
import { User } from 'src/entities/user.entity';
import { WeekProgress } from 'src/entities/week_progress.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { MaterialService } from 'src/materials/material.service';
import { CreateSessionDto } from './dto/create-session.dto';
import { SessionService } from './session.service';
import { SessionMutationService } from './services/session-mutation.service';
import { SessionQueryService } from './services/session-query.service';

const createMockQueryBuilder = (
  result: { getOne?: unknown; getMany?: unknown; getRawMany?: unknown } = {},
) => {
  const qb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    innerJoinAndSelect: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    distinct: jest.fn().mockReturnThis(),
    groupBy: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
    getOne: jest.fn().mockResolvedValue(result.getOne ?? null),
    getMany: jest.fn().mockResolvedValue(result.getMany ?? []),
    getRawMany: jest.fn().mockResolvedValue(result.getRawMany ?? []),
  };
  return qb;
};

describe('SessionService', () => {
  let service: SessionService;
  let sessionRepo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    find: jest.Mock;
    count: jest.Mock;
    remove: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let courseRepo: { findOne: jest.Mock; find: jest.Mock };
  let weeksRepo: { findOne: jest.Mock; find: jest.Mock };
  let userRepo: { find: jest.Mock };
  let logBookRepo: {
    find: jest.Mock;
    count: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let questionRepo: { find: jest.Mock };
  let mentorLogbookRepo: { find: jest.Mock };
  let weekProgressRepo: { createQueryBuilder: jest.Mock };
  let assignmentRepo: { find: jest.Mock };
  let answerTaskRepo: { createQueryBuilder: jest.Mock };
  let attendanceRepo: { createQueryBuilder: jest.Mock };
  let scoreRepo: { createQueryBuilder: jest.Mock };
  let materialService: {
    findMaterialPdf: jest.Mock;
    findMaterialVideo: jest.Mock;
    findMaterialPpt: jest.Mock;
  };

  beforeEach(async () => {
    sessionRepo = {
      create: jest.fn((v: unknown) => v),
      save: jest.fn((v: unknown) => Promise.resolve(v)),
      findOne: jest.fn(),
      find: jest.fn(),
      count: jest.fn(),
      remove: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    courseRepo = { findOne: jest.fn(), find: jest.fn() };
    weeksRepo = { findOne: jest.fn(), find: jest.fn() };
    userRepo = { find: jest.fn() };
    logBookRepo = {
      find: jest.fn(),
      count: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    questionRepo = { find: jest.fn() };
    mentorLogbookRepo = { find: jest.fn() };
    weekProgressRepo = { createQueryBuilder: jest.fn() };
    assignmentRepo = { find: jest.fn() };
    answerTaskRepo = { createQueryBuilder: jest.fn() };
    attendanceRepo = { createQueryBuilder: jest.fn() };
    scoreRepo = { createQueryBuilder: jest.fn() };
    materialService = {
      findMaterialPdf: jest.fn(),
      findMaterialVideo: jest.fn(),
      findMaterialPpt: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SessionService,
        SessionQueryService,
        SessionMutationService,
        { provide: getRepositoryToken(Session), useValue: sessionRepo },
        { provide: getRepositoryToken(Course), useValue: courseRepo },
        { provide: getRepositoryToken(Weeks), useValue: weeksRepo },
        { provide: getRepositoryToken(User), useValue: userRepo },
        { provide: getRepositoryToken(Logbook), useValue: logBookRepo },
        { provide: getRepositoryToken(Question), useValue: questionRepo },
        {
          provide: getRepositoryToken(MentorLogbook),
          useValue: mentorLogbookRepo,
        },
        {
          provide: getRepositoryToken(WeekProgress),
          useValue: weekProgressRepo,
        },
        { provide: getRepositoryToken(Assignment), useValue: assignmentRepo },
        { provide: getRepositoryToken(AnswerTask), useValue: answerTaskRepo },
        { provide: getRepositoryToken(Attendance), useValue: attendanceRepo },
        { provide: getRepositoryToken(Score), useValue: scoreRepo },
        { provide: MaterialService, useValue: materialService },
      ],
    }).compile();

    service = module.get<SessionService>(SessionService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createForWeek', () => {
    it('computes next order, creates session, and returns ok with week redirect', async () => {
      weeksRepo.findOne.mockResolvedValue({
        id: 'w-1',
        course: { id: 'c-1' },
      });
      sessionRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getOne: { sessionOrder: 2 } }),
      );

      const dto = {
        topic: 'NestJS',
        location: 'Zoom',
        isFinalCheck: 'true',
        weeksId: 'w-1',
      } as CreateSessionDto;

      const result = await service.createForWeek(dto);

      expect(result).toEqual({ status: 'ok', redirectUrl: '/week/w-1' });
      expect(sessionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          topic: 'NestJS',
          weeksId: 'w-1',
          sessionOrder: 3,
          isFinal: true,
        }),
      );
      expect(sessionRepo.save).toHaveBeenCalledTimes(1);
    });

    it('uses weeksIdOverride when provided', async () => {
      weeksRepo.findOne.mockResolvedValue({ id: 'w-override' });
      sessionRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getOne: null }),
      );

      const dto = {
        topic: 'Intro',
        isFinalCheck: 'false',
      } as CreateSessionDto;

      const result = await service.createForWeek(dto, 'w-override');

      expect(result).toEqual({
        status: 'ok',
        redirectUrl: '/week/w-override',
      });
      expect(sessionRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          weeksId: 'w-override',
          sessionOrder: 1,
          isFinal: false,
        }),
      );
    });

    it('returns error result with fallback message when creation fails', async () => {
      weeksRepo.findOne.mockRejectedValue(new Error(''));

      const result = await service.createForWeek({
        weeksId: 'w-9',
      } as CreateSessionDto);

      expect(result).toEqual({
        status: 'error',
        message: 'session unsucces create',
        redirectUrl: '/week/w-9',
      });
    });
  });

  describe('getEditFormViewData', () => {
    it('loads session, courses, and maxSession', async () => {
      const session = {
        id: 's-1',
        weeks: { id: 'w-1', course: { id: 'c-1' } },
      };
      sessionRepo.findOne.mockResolvedValue(session);
      courseRepo.find.mockResolvedValue([{ id: 'c-1' }]);
      weeksRepo.findOne.mockResolvedValue({ id: 'w-1' });
      sessionRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getOne: { sessionOrder: 4 } }),
      );

      const result = await service.getEditFormViewData('s-1');

      expect(result).toEqual({
        session,
        course: [{ id: 'c-1' }],
        maxSession: 4,
      });
    });
  });

  describe('getDetailViewData', () => {
    it('loads session and completion status in parallel', async () => {
      const session = {
        id: 's-1',
        weeks: { id: 'w-1', course: { id: 'c-1' } },
      };
      sessionRepo.findOne.mockResolvedValue(session);
      logBookRepo.count.mockResolvedValue(2);

      const result = await service.getDetailViewData('s-1');

      expect(result).toEqual({
        session,
        hasCompletedUser: true,
      });
    });
  });

  describe('findSessionAttendances', () => {
    it('resolves session course and annotates attendance canDelete flags', async () => {
      sessionRepo.findOne.mockResolvedValue({
        id: 's-1',
        weeks: { id: 'w-1', course: { id: 'c-1' } },
      });
      userRepo.find.mockResolvedValue([
        { id: 'u-1', absent: [{ id: 'a-1', status: 'present' }] },
        { id: 'u-2', absent: [{ id: 'a-2', status: 'present' }] },
      ]);
      logBookRepo.find.mockResolvedValue([{ id: 'lb-1', user: { id: 'u-1' } }]);

      const result = await service.findSessionAttendances('s-1');

      expect(result).toHaveLength(2);
      expect(result[0].canDelete).toBe(false);
      expect(result[1].canDelete).toBe(true);
    });
  });

  describe('findLogBook', () => {
    it('marks users with subsequent activity or week quiz score as non-deletable', async () => {
      sessionRepo.findOne.mockResolvedValue({
        id: 's-1',
        sessionOrder: 2,
        isFinal: true,
        weeks: { id: 'w-1', weekNumber: 1, course: { id: 'c-1' } },
      });
      logBookRepo.find.mockResolvedValue([
        { id: 'lb-1', user: { id: 'u-1' } },
        { id: 'lb-2', user: { id: 'u-2' } },
        { id: 'lb-3', user: { id: 'u-3' } },
      ]);
      sessionRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getMany: [{ id: 's-2' }] }),
      );
      attendanceRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getRawMany: [{ userId: 'u-1' }] }),
      );
      logBookRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getRawMany: [] }),
      );
      answerTaskRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getRawMany: [] }),
      );
      weekProgressRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getRawMany: [] }),
      );
      scoreRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getRawMany: [{ userId: 'u-2' }] }),
      );

      const result = await service.findLogBook('s-1');

      expect(result.map((r) => ({ id: r.id, canDelete: r.canDelete }))).toEqual(
        [
          { id: 'lb-1', canDelete: false },
          { id: 'lb-2', canDelete: false },
          { id: 'lb-3', canDelete: true },
        ],
      );
    });
  });

  describe('findTugas', () => {
    it('marks assignments that have approved submissions', async () => {
      assignmentRepo.find.mockResolvedValue([{ id: 't-1' }, { id: 't-2' }]);
      answerTaskRepo.createQueryBuilder.mockReturnValue(
        createMockQueryBuilder({ getRawMany: [{ taskId: 't-1' }] }),
      );

      const result = await service.findTugas('s-1');

      expect(result).toEqual([
        { id: 't-1', hasApprovedSubmission: true },
        { id: 't-2', hasApprovedSubmission: false },
      ]);
    });
  });

  describe('material delegation', () => {
    it('delegates pdf, video, and ppt lookups to MaterialService', async () => {
      materialService.findMaterialPdf.mockResolvedValue([{ id: 'pdf-1' }]);
      materialService.findMaterialVideo.mockResolvedValue([{ id: 'vid-1' }]);
      materialService.findMaterialPpt.mockResolvedValue([{ id: 'ppt-1' }]);

      await expect(service.findSessionMaterialPdf('s-1')).resolves.toEqual([
        { id: 'pdf-1' },
      ]);
      await expect(service.findSessionMaterialVideo('s-1')).resolves.toEqual([
        { id: 'vid-1' },
      ]);
      await expect(service.findSessionMaterialPpt('s-1')).resolves.toEqual([
        { id: 'ppt-1' },
      ]);
    });
  });

  describe('updateForWeek', () => {
    it('clears sibling isFinal flags when updating to final and returns ok', async () => {
      const updateQb = createMockQueryBuilder();
      sessionRepo.findOne.mockResolvedValue({
        id: 's-1',
        topic: 'Old',
        weeks: { id: 'w-1', course: { id: 'c-1' } },
      });
      sessionRepo.createQueryBuilder.mockReturnValue(updateQb);

      const result = await service.updateForWeek('s-1', {
        topic: 'New',
        isFinalCheck: 'true',
      });

      expect(result).toEqual({ status: 'ok', redirectUrl: '/week/w-1' });
      expect(updateQb.set).toHaveBeenCalledWith({ isFinal: false });
      expect(updateQb.execute).toHaveBeenCalledTimes(1);
      expect(sessionRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 's-1',
          topic: 'New',
          isFinal: true,
        }),
      );
    });

    it('returns error result without re-querying session when save fails', async () => {
      sessionRepo.findOne.mockResolvedValue({
        id: 's-1',
        weeks: { id: 'w-2', course: { id: 'c-1' } },
      });
      sessionRepo.save.mockRejectedValue(new Error('save failed'));

      const result = await service.updateForWeek('s-1', {
        isFinalCheck: 'false',
      });

      expect(result).toEqual({
        status: 'error',
        message: 'save failed',
        redirectUrl: '/week/w-2',
      });
      expect(sessionRepo.findOne).toHaveBeenCalledTimes(1);
    });

    it('throws NotFoundException if session does not exist', async () => {
      sessionRepo.findOne.mockResolvedValue(null);

      await expect(service.updateForWeek('missing', {})).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove and removeForWeek', () => {
    it('throws BadRequestException when session already has approved logbook', async () => {
      sessionRepo.findOne.mockResolvedValue({
        id: 's-1',
        weeks: { id: 'w-1', course: { id: 'c-1' } },
      });
      logBookRepo.count.mockResolvedValue(1);

      await expect(service.remove('s-1', 'w-1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('deletes session, reorders remaining sessions, and returns ok in removeForWeek', async () => {
      const target = {
        id: 's-1',
        weeks: { id: 'w-1', course: { id: 'c-1' } },
      };
      const remaining = [
        { id: 's-2', sessionOrder: 2 },
        { id: 's-3', sessionOrder: 3 },
      ];
      sessionRepo.findOne.mockResolvedValue(target);
      logBookRepo.count.mockResolvedValue(0);
      sessionRepo.remove.mockResolvedValue(target);
      sessionRepo.find.mockResolvedValue(remaining);

      const result = await service.removeForWeek('s-1', 'w-1');

      expect(result).toEqual({ status: 'ok', redirectUrl: '/week/w-1' });
      expect(sessionRepo.remove).toHaveBeenCalledWith(target);
      expect(remaining[0].sessionOrder).toBe(1);
      expect(remaining[1].sessionOrder).toBe(2);
      expect(sessionRepo.save).toHaveBeenCalledTimes(2);
    });

    it('returns error result in removeForWeek when delete is blocked', async () => {
      sessionRepo.findOne.mockResolvedValue({
        id: 's-1',
        weeks: { id: 'w-1', course: { id: 'c-1' } },
      });
      logBookRepo.count.mockResolvedValue(1);

      const result = await service.removeForWeek('s-1', 'w-1');

      expect(result).toEqual({
        status: 'error',
        message:
          'Session cannot be deleted because it has already been completed by user',
        redirectUrl: '/week/w-1',
      });
    });
  });
});
