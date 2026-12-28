import { Assignment } from 'src/entities/assignment.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { User } from 'src/entities/user.entity';
import { CreateSessionDto } from '../dto/create-session.dto';
import {
  SessionAssignmentItem,
  SessionLogbookItem,
  SessionStudentAttendanceItem,
} from '../sessions.types';

export function parseIsFinalFlag(isFinalCheck?: string): boolean {
  return isFinalCheck === 'true';
}

export function buildWeekRedirectUrl(weeksId: string): string {
  return `/week/${weeksId}`;
}

export function extractSessionErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string' &&
    (error as { message: string }).message.length > 0
  ) {
    return (error as { message: string }).message;
  }
  return fallback;
}

export function buildCreateSessionPayload(
  dto: CreateSessionDto,
  weeksId: string,
  sessionOrder: number,
): CreateSessionDto {
  return {
    ...dto,
    weeksId,
    sessionOrder,
  };
}

export function extractUniqueLogbookUserIds(
  logbooks: Array<{ user?: { id?: string } | null }>,
): string[] {
  return Array.from(
    new Set(
      logbooks
        .map((lb) => lb.user?.id)
        .filter((id): id is string => Boolean(id)),
    ),
  );
}

export function mapStudentsWithAttendanceDeleteFlag(
  users: User[],
  approvedUserIds: Set<string>,
): SessionStudentAttendanceItem[] {
  return users.map((user) => {
    const hasApprovedLogbook = approvedUserIds.has(user.id);
    const canDelete = !hasApprovedLogbook;
    return {
      ...user,
      canDelete,
      absent: (user.absent || []).map((att) => ({
        ...att,
        canDelete,
      })),
      attendance: (user.absent || []).map((att) => ({
        ...att,
        canDelete,
      })),
    };
  });
}

export function mapLogbooksWithDeleteFlag(
  logbooks: Logbook[],
  activeUserIds: Set<string>,
): SessionLogbookItem[] {
  return logbooks.map((lb) => ({
    ...lb,
    canDelete: !activeUserIds.has(lb.user?.id),
  }));
}

export function mapAssignmentsWithApprovalFlag(
  assignments: Assignment[],
  approvedAssignmentIds: Set<string>,
): SessionAssignmentItem[] {
  return assignments.map((assignment) => ({
    ...assignment,
    hasApprovedSubmission: approvedAssignmentIds.has(assignment.id),
  }));
}
