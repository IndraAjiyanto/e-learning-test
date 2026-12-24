import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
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
import { MaterialsModule } from 'src/materials/material.module';
import { SessionController } from './session.controller';
import { SessionService } from './session.service';
import { SessionMutationService } from './services/session-mutation.service';
import { SessionQueryService } from './services/session-query.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Session,
      MentorLogbook,
      Course,
      User,
      Question,
      Weeks,
      Logbook,
      WeekProgress,
      Assignment,
      AnswerTask,
      Attendance,
      Score,
    ]),
    MaterialsModule,
  ],
  controllers: [SessionController],
  providers: [SessionService, SessionQueryService, SessionMutationService],
  exports: [SessionService],
})
export class SessionsModule {}
