import { Injectable } from '@nestjs/common';
import { Answer } from 'src/entities/answer.entity';
import { Question, VoiceLanguage } from 'src/entities/question.entity';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import {
  hasMissingMultipleChoiceAnswers,
  normalizeThreshold,
  normalizeVoiceLanguage,
} from './mappers/question.mapper';
import {
  CreateQuestionWorkflowResult,
  QuestionCreateFormViewData,
  QuestionEditFormViewData,
  QuestionSessionQuizViewData,
  QuestionUpdateBody,
  QuestionUploadBody,
  RemoveQuestionWorkflowResult,
  UpdateQuestionWorkflowResult,
} from './questions.types';
import { QuestionMediaService } from './services/question-media.service';
import { QuestionMutationService } from './services/question-mutation.service';
import { QuestionQueryService } from './services/question-query.service';

@Injectable()
export class QuestionsService {
  constructor(
    private readonly questionQueryService: QuestionQueryService,
    private readonly questionMutationService: QuestionMutationService,
    private readonly questionMediaService: QuestionMediaService,
  ) {}

  normalizeThreshold(raw?: number | string | null): number {
    return normalizeThreshold(raw);
  }

  normalizeVoiceLanguage(raw?: string | null): VoiceLanguage {
    return normalizeVoiceLanguage(raw);
  }

  hasMissingMultipleChoiceAnswers(
    question: Pick<Question, 'questionType'> & { answers?: Answer[] | null },
  ): boolean {
    return hasMissingMultipleChoiceAnswers(question);
  }

  async create(createQuestionDto: CreateQuestionDto): Promise<Question> {
    return await this.questionMutationService.create(createQuestionDto);
  }

  async findQuestions(quizId: string): Promise<Question[]> {
    return await this.questionQueryService.findQuestions(quizId);
  }

  async findOne(questionId: string): Promise<Question> {
    return await this.questionQueryService.findOne(questionId);
  }

  async update(
    questionId: string,
    updateQuestionDto: UpdateQuestionDto,
    answerImages?: Array<string | null | undefined>,
    answerAudios?: Array<string | null | undefined>,
    allowTypeSwitch = false,
  ): Promise<Question | Answer[]> {
    return await this.questionMutationService.update(
      questionId,
      updateQuestionDto,
      answerImages,
      answerAudios,
      allowTypeSwitch,
    );
  }

  async remove(questionId: string): Promise<void> {
    return await this.questionMutationService.remove(questionId);
  }

  async deleteFile(url: string): Promise<void> {
    return await this.questionMediaService.deleteFile(url);
  }

  async getCreateFormViewData(
    quizId: string,
  ): Promise<QuestionCreateFormViewData> {
    return await this.questionQueryService.getCreateFormViewData(quizId);
  }

  async getEditFormViewData(
    questionId: string,
  ): Promise<QuestionEditFormViewData> {
    return await this.questionQueryService.getEditFormViewData(questionId);
  }

  async getSessionQuizViewData(
    sessionId: string,
    courseId: string,
  ): Promise<QuestionSessionQuizViewData> {
    return await this.questionQueryService.getSessionQuizViewData(
      sessionId,
      courseId,
    );
  }

  async createForQuiz(
    quizId: string,
    createQuestionDto: CreateQuestionDto,
    uploaded: QuestionUploadBody,
  ): Promise<CreateQuestionWorkflowResult> {
    return await this.questionMutationService.createForQuiz(
      quizId,
      createQuestionDto,
      uploaded,
    );
  }

  async updateForQuiz(
    questionId: string,
    quizId: string,
    updateQuestionDto: UpdateQuestionDto,
    body: QuestionUpdateBody,
  ): Promise<UpdateQuestionWorkflowResult> {
    return await this.questionMutationService.updateForQuiz(
      questionId,
      quizId,
      updateQuestionDto,
      body,
    );
  }

  async removeForQuiz(
    questionId: string,
    quizId: string,
  ): Promise<RemoveQuestionWorkflowResult> {
    return await this.questionMutationService.removeForQuiz(questionId, quizId);
  }
}
