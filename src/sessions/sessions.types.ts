import { Assignment } from 'src/entities/assignment.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { Course } from 'src/entities/course.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { Session } from 'src/entities/session.entity';
import { User } from 'src/entities/user.entity';

export interface SessionEditFormViewData {
  course: Course[];
  session: Session;
  maxSession: number;
}

export interface SessionDetailViewData {
  session: Session;
  hasCompletedUser: boolean;
}

export type SessionActionResult =
  | {
      status: 'ok';
      redirectUrl: string;
    }
  | {
      status: 'error';
      message: string;
      redirectUrl: string;
    };

type DataProperties<T> = {
  [K in keyof T as T[K] extends (...args: never[]) => unknown
    ? never
    : K]: T[K];
};

export type SessionAttendanceEntry = Attendance & {
  canDelete: boolean;
};

export type SessionStudentAttendanceItem = Omit<
  DataProperties<User>,
  'absent'
> & {
  canDelete: boolean;
  absent: SessionAttendanceEntry[];
  attendance: SessionAttendanceEntry[];
};

export type SessionLogbookItem = Logbook & {
  canDelete: boolean;
};

export type SessionAssignmentItem = Assignment & {
  hasApprovedSubmission: boolean;
};
