import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateQuestionDto } from './dto/create-question.dto';
import { UpdateQuestionDto } from './dto/update-question.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Question } from 'src/entities/question.entity';
import { Repository } from 'typeorm';
import { Session } from 'src/entities/session.entity';
import { Answer } from 'src/entities/answer.entity';
import { Quiz } from 'src/entities/quiz.entity';
import * as fs from 'fs/promises';
import * as path from 'path';

@Injectable()
export class QuestionsService {
  @InjectRepository(Question)
  private readonly questionRepository: Repository<Question>;
  @InjectRepository(Session)
  private readonly sessionRepository: Repository<Session>;
  @InjectRepository(Answer)
  private readonly answerRepository: Repository<Answer>;
  @InjectRepository(Quiz)
  private readonly quizRepository: Repository<Quiz>;

  async create(createQuestionDto: CreateQuestionDto) {
    const quiz = await this.quizRepository.findOne({
      where: { id: createQuestionDto.quizId },
    });
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }
    const questions = this.questionRepository.create({
      questionText: createQuestionDto.questionText,
      image: createQuestionDto.image,
      audio: createQuestionDto.audio,
      quiz: quiz,
    });
    return await this.questionRepository.save(questions);
  }

  async findQuestions(quizId: string) {
    return await this.questionRepository.find({
      where: { quiz: { id: quizId } },
      relations: ['answers.userAnswers'],
    });
  }

  async findOne(questionId: string) {
    const questions = await this.questionRepository.findOne({
      where: { id: questionId },
      relations: ['answers', 'quiz'],
    });
    if (!questions) {
      throw new NotFoundException('Question not found');
    }
    return questions;
  }

  async update(
    questionId: string,
    updateQuestionDto: UpdateQuestionDto,
    answerImages?: Array<string | null | undefined>,
    answerAudios?: Array<string | null | undefined>,
  ) {
    const questions = await this.findOne(questionId);
    if (!questions) {
      throw new NotFoundException('Question not found');
    }

    questions.questionText = updateQuestionDto.questionText;
    if (updateQuestionDto.image !== undefined) {
      questions.image = updateQuestionDto.image;
    }
    if (updateQuestionDto.audio !== undefined) {
      questions.audio = updateQuestionDto.audio;
    }

    const oldAnswers = await this.answerRepository.find({
      where: { question: { id: questionId } },
    });

    if (!oldAnswers || oldAnswers.length === 0) {
      throw new NotFoundException('Answer not found');
    }

    if (oldAnswers.length !== updateQuestionDto.answer.length) {
      throw new BadRequestException(
        'The number of answers cannot be changed after a user has attempted this quiz',
      );
    }

    await this.questionRepository.save(questions);

    oldAnswers.forEach((answer, index) => {
      answer.answer = updateQuestionDto.answer[index];
      answer.isCorrect = Number(updateQuestionDto.answers) === index;
      if (answerImages?.[index] !== undefined) {
        answer.image = answerImages[index] ?? null;
      }
      if (answerAudios?.[index] !== undefined) {
        answer.audio = answerAudios[index] ?? null;
      }
    });

    return await this.answerRepository.save(oldAnswers);
  }

  async remove(questionId: string) {
    const questions = await this.findOne(questionId);
    const answers = await this.answerRepository.find({
      where: { question: { id: questionId } },
    });
    if (!answers) {
      throw new NotFoundException('Answer not found');
    }
    if (!questions) {
      throw new NotFoundException('Question not found');
    }
    await this.answerRepository.remove(answers);
    await this.questionRepository.remove(questions);
  }

  async deleteFile(url: string) {
    if (!url) return;

    const publicPath = path.resolve(process.cwd(), 'public');
    const filePath = path.resolve(publicPath, url.replace(/^[/\\]+/, ''));
    if (!filePath.startsWith(`${publicPath}${path.sep}`)) {
      throw new BadRequestException('Invalid question media path');
    }

    try {
      await fs.unlink(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
