import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { QuizProgress } from 'src/entities/quiz_progress.entity';
import { Score } from 'src/entities/score.entity';
import { SessionProgress } from 'src/entities/session_progress.entity';
import { User } from 'src/entities/user.entity';
import { UserAnswer } from 'src/entities/user_answer.entity';
import { Weeks } from 'src/entities/weeks.entity';
import { QuizController } from './quiz.controller';
import { QuizService } from './quiz.service';
import { QuizMediaService } from './services/quiz-media.service';
import { QuizMutationService } from './services/quiz-mutation.service';
import { QuizQueryService } from './services/quiz-query.service';
import { QuizSessionService } from './services/quiz-session.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Quiz,
      Weeks,
      Score,
      User,
      Question,
      QuizProgress,
      SessionProgress,
      UserAnswer,
    ]),
  ],
  controllers: [QuizController],
  providers: [
    QuizService,
    QuizQueryService,
    QuizSessionService,
    QuizMutationService,
    QuizMediaService,
  ],
  exports: [QuizService],
})
export class QuizModule {}
