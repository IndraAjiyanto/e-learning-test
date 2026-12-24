import { Assignment } from 'src/entities/assignment.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { User } from 'src/entities/user.entity';
import { CreateSessionDto } from '../dto/create-session.dto';
import {
  buildCreateSessionPayload,
  buildWeekRedirectUrl,
  extractSessionErrorMessage,
  extractUniqueLogbookUserIds,
  mapAssignmentsWithApprovalFlag,
  mapLogbooksWithDeleteFlag,
  mapStudentsWithAttendanceDeleteFlag,
  parseIsFinalFlag,
} from './session.mapper';

describe('session.mapper', () => {
  describe('parseIsFinalFlag', () => {
    it('returns true only when isFinalCheck is strictly "true"', () => {
      expect(parseIsFinalFlag('true')).toBe(true);
      expect(parseIsFinalFlag('false')).toBe(false);
      expect(parseIsFinalFlag('TRUE')).toBe(false);
      expect(parseIsFinalFlag(undefined)).toBe(false);
    });
  });

  describe('buildWeekRedirectUrl', () => {
    it('formats the week redirect url', () => {
      expect(buildWeekRedirectUrl('week-123')).toBe('/week/week-123');
    });
  });

  describe('extractSessionErrorMessage', () => {
    it('returns message from Error instance or object with message', () => {
      expect(
        extractSessionErrorMessage(new Error('DB failed'), 'fallback'),
      ).toBe('DB failed');
      expect(
        extractSessionErrorMessage({ message: 'Custom error' }, 'fallback'),
      ).toBe('Custom error');
    });

    it('falls back when message is empty or non-object', () => {
      expect(extractSessionErrorMessage(new Error(''), 'fallback')).toBe(
        'fallback',
      );
      expect(extractSessionErrorMessage(null, 'fallback')).toBe('fallback');
      expect(extractSessionErrorMessage('boom', 'fallback')).toBe('fallback');
    });
  });

  describe('buildCreateSessionPayload', () => {
    it('overrides weeksId and sessionOrder without mutating the original dto', () => {
      const original = {
        topic: 'Intro',
        location: 'Online',
        weeksId: 'old-week',
        sessionOrder: 0,
      } as CreateSessionDto;

      const result = buildCreateSessionPayload(original, 'new-week', 3);

      expect(result).toEqual({
        topic: 'Intro',
        location: 'Online',
        weeksId: 'new-week',
        sessionOrder: 3,
      });
      expect(original.weeksId).toBe('old-week');
      expect(original.sessionOrder).toBe(0);
    });
  });

  describe('extractUniqueLogbookUserIds', () => {
    it('deduplicates user ids and filters missing values', () => {
      const ids = extractUniqueLogbookUserIds([
        { user: { id: 'u-1' } },
        { user: { id: 'u-2' } },
        { user: { id: 'u-1' } },
        { user: null },
        {},
      ]);
      expect(ids).toEqual(['u-1', 'u-2']);
    });
  });

  describe('mapStudentsWithAttendanceDeleteFlag', () => {
    it('sets canDelete=false for users with approved logbook and duplicates absent into attendance', () => {
      const users = [
        {
          id: 'u-1',
          username: 'alice',
          absent: [{ id: 'a-1', status: 'present' }],
        },
        {
          id: 'u-2',
          username: 'bob',
          absent: [{ id: 'a-2', status: 'present' }],
        },
      ] as unknown as User[];

      const result = mapStudentsWithAttendanceDeleteFlag(
        users,
        new Set(['u-1']),
      );

      expect(result[0].canDelete).toBe(false);
      expect(result[0].absent).toEqual([
        { id: 'a-1', status: 'present', canDelete: false },
      ]);
      expect(result[0].attendance).toEqual([
        { id: 'a-1', status: 'present', canDelete: false },
      ]);
      expect(result[1].canDelete).toBe(true);
      expect(result[1].absent).toEqual([
        { id: 'a-2', status: 'present', canDelete: true },
      ]);
    });
  });

  describe('mapLogbooksWithDeleteFlag', () => {
    it('marks logbooks as non-deletable when user is active in subsequent activities', () => {
      const logbooks = [
        { id: 'lb-1', user: { id: 'u-1' } },
        { id: 'lb-2', user: { id: 'u-2' } },
      ] as unknown as Logbook[];

      const result = mapLogbooksWithDeleteFlag(logbooks, new Set(['u-1']));
      expect(result.map((r) => ({ id: r.id, canDelete: r.canDelete }))).toEqual(
        [
          { id: 'lb-1', canDelete: false },
          { id: 'lb-2', canDelete: true },
        ],
      );
    });
  });

  describe('mapAssignmentsWithApprovalFlag', () => {
    it('flags assignments that have approved submissions', () => {
      const assignments = [{ id: 't-1' }, { id: 't-2' }] as Assignment[];

      const result = mapAssignmentsWithApprovalFlag(
        assignments,
        new Set(['t-2']),
      );
      expect(result).toEqual([
        { id: 't-1', hasApprovedSubmission: false },
        { id: 't-2', hasApprovedSubmission: true },
      ]);
    });
  });
});
