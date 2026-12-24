import { Module } from '@nestjs/common';
import { LogbookService } from './logbook.service';
import { LogbookController } from './logbook.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Course } from 'src/entities/course.entity';
import { Logbook } from 'src/entities/logbook.entity';
import { User } from 'src/entities/user.entity';
import { Session } from 'src/entities/session.entity';
import { MentorLogbook } from 'src/entities/mentor_logbook.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { CommonModule } from 'src/common/common.module';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Attendance } from 'src/entities/attendance.entity';
import { AnswerTask } from 'src/entities/answer_task.entity';
import { Score } from 'src/entities/score.entity';
import { LogbookMediaService } from './services/logbook-media.service';
import { LogbookMutationService } from './services/logbook-mutation.service';
import { LogbookProgressService } from './services/logbook-progress.service';
import { LogbookQueryService } from './services/logbook-query.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SessionProgress,
      Course,
      Logbook,
      User,
      Session,
      MentorLogbook,
      Quiz,
      QuizProgress,
      Attendance,
      AnswerTask,
      Score,
    ]),
    CommonModule,
  ],
  controllers: [LogbookController],
  providers: [
    LogbookService,
    LogbookQueryService,
    LogbookMutationService,
    LogbookProgressService,
    LogbookMediaService,
  ],
  exports: [LogbookService],
})
export class LogbookModule {}
