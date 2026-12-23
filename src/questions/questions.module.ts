import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnswersModule } from 'src/answers/answers.module';
import { CommonModule } from 'src/common/common.module';
import { Answer } from 'src/entities/answer.entity';
import { Question } from 'src/entities/question.entity';
import { Quiz } from 'src/entities/quiz.entity';
import { Session } from 'src/entities/session.entity';
import { QuizModule } from 'src/quiz/quiz.module';
import { SessionsModule } from 'src/sessions/session.module';
import { UserAnswersModule } from 'src/user_answers/user_answers.module';
import { QuestionMediaInterceptor } from './interceptors/question-media.interceptor';
import { QuestionsController } from './questions.controller';
import { QuestionsService } from './questions.service';
import { QuestionMediaService } from './services/question-media.service';
import { QuestionMutationService } from './services/question-mutation.service';
import { QuestionQueryService } from './services/question-query.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Question, Session, Answer, Quiz]),
    SessionsModule,
    AnswersModule,
    UserAnswersModule,
    QuizModule,
    CommonModule,
  ],
  controllers: [QuestionsController],
  providers: [
    QuestionsService,
    QuestionQueryService,
    QuestionMutationService,
    QuestionMediaService,
    QuestionMediaInterceptor,
  ],
  exports: [QuestionsService],
})
export class QuestionsModule {}
