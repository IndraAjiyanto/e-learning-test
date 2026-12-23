import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Res,
  Req,
  UsePipes,
  ValidationPipe,
  ParseUUIDPipe,
  NotFoundException,
} from '@nestjs/common';
import { QuizService } from './quiz.service';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { UpdateQuizDto } from './dto/update-quiz.dto';
import { AuthenticatedGuard } from 'src/common/guards/authentication.guard';
import { Roles } from 'src/common/decorators/roles.decorator';
import { Request, Response } from 'express';
import { UsersService } from 'src/users/users.service';
import {
  flashToast,
  flashToastError,
  preserveFlashMessages,
} from 'src/common/utils/toast.util';

@UseGuards(AuthenticatedGuard)
@Controller('quiz')
export class QuizController {
  constructor(
    private readonly quizService: QuizService,
    private readonly usersService: UsersService,
  ) {}

  @Roles('admin', 'super_admin')
  @Post(':weeksId')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async create(
    @Param('weeksId', new ParseUUIDPipe()) weeksId: string,
    @Body() createQuizDto: CreateQuizDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      createQuizDto.weeksId = weeksId;
      await this.quizService.create(createQuizDto);
      flashToast(
        req,
        'Quiz Created',
        'The new quiz has been added to this week.',
      );
      res.redirect(`/week/${weeksId}`);
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Failed to Create Quiz',
        err.message || 'Unable to create quiz.',
      );
      res.redirect(`/week/${weeksId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Get('formCreate/:weeksId')
  formCreate(
    @Param('weeksId', new ParseUUIDPipe()) weeksId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    res.render('admin/quiz/create', { weeksId, user: req.user });
  }

  @Roles('admin', 'super_admin')
  @Get(':quizId')
  async findOne(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const quiz = await this.quizService.findOne(quizId);
    if (quiz?.syllabus) {
      preserveFlashMessages(req, res);
      return res.redirect(`/syllabus/quiz/detail/${quiz.id}`);
    }
    const [scoreCount, questions] = await Promise.all([
      this.quizService.countScores(quizId),
      this.quizService.findQuestions(quizId),
    ]);
    const isAttempted = scoreCount > 0;
    res.render('admin/quiz/detail', {
      user: req.user,
      quiz,
      questions,
      isAttempted,
    });
  }

  @Roles('admin', 'super_admin')
  @Get('formEdit/:quizId')
  async formEdit(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const quiz = await this.quizService.findOne(quizId);
    res.render('admin/quiz/edit', { user: req.user, quiz });
  }

  @Roles('user')
  @Get('form/:quizId')
  async formQuiz(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const quiz = await this.quizService.findOne(quizId);
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    if (quiz.weeks || quiz.syllabus) {
      const isUnlocked = await this.quizService.isQuizUnlocked(
        req.user!.id,
        quizId,
      );
      if (!isUnlocked) {
        req.flash(
          'error',
          quiz.syllabus
            ? 'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.'
            : 'Complete the previous session before taking this quiz.',
        );
        const courseId = quiz.weeks?.course?.id || quiz.syllabus?.course?.id;
        return res.redirect(
          courseId
            ? `/program/myProgram/${req.user!.id}?courseId=${courseId}`
            : '/learning',
        );
      }
    }

    // Bersihkan sesi kuis usang jika ada saat user mengakses halaman ikhtisar,
    // tetapi pertahankan jika user masih dalam sesi kuis aktif (belum expired)
    await this.quizService.resetQuizState(req.user!.id, quizId);
    const isOngoing = await this.quizService.isQuizOngoing(
      req.user!.id,
      quizId,
    );

    const scores = await this.quizService.findUserScore(req.user!.id, quizId);
    const questions = await this.quizService.findQuestions(quizId);

    // Riwayat nilai dulu hanya dua kolom - angka dan lencana lulus/gagal -
    // tanpa nomor percobaan maupun tanggal, jadi empat baris "0 Failed"
    // tidak bisa dibedakan satu sama lain. Nomor percobaan dihitung dari
    // urutan waktu (terlama = percobaan 1), lalu dibalik supaya yang terbaru
    // tampil paling atas.
    const minScore = quiz?.minScore ?? 0;
    const byTime = [...scores].sort(
      (a, b) => +new Date(a.createdAt) - +new Date(b.createdAt),
    );
    const attempts = byTime
      .map((score, index) => ({
        ...score,
        attempt: index + 1,
        passed: score.score >= minScore,
      }))
      .reverse();
    const best = byTime.reduce((max, s) => Math.max(max, s.score), 0);
    const passed = byTime.length > 0 && best >= minScore;

    const hasVoiceNote = questions.some((q) => q.questionType === 'voice_note');
    const hasMultipleChoice = questions.some(
      (q) => q.questionType !== 'voice_note',
    );

    res.render('user/quiz/quiz', {
      user: req.user,
      quiz,
      scores,
      questions,
      attempts,
      best,
      isOngoing,
      passed,
      hasVoiceNote,
      hasMultipleChoice,
      questionCount: questions.length,
      bareShell: true,
    });
  }

  @Roles('user')
  @Get('start/:quizId')
  async startQuiz(
    @Param('quizId') quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    const quiz = await this.quizService.findOne(quizId);
    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    if (quiz.weeks || quiz.syllabus) {
      const isUnlocked = await this.quizService.isQuizUnlocked(
        req.user!.id,
        quizId,
      );
      if (!isUnlocked) {
        req.flash(
          'error',
          quiz.syllabus
            ? 'Selesaikan kuis pada silabus sebelumnya terlebih dahulu.'
            : 'Complete the previous session before taking this quiz.',
        );
        const courseId = quiz.weeks?.course?.id || quiz.syllabus?.course?.id;
        return res.redirect(
          courseId
            ? `/program/myProgram/${req.user!.id}?courseId=${courseId}`
            : '/learning',
        );
      }
    }

    // Jika nilai kuis sudah memenuhi batas minimum (passed), kuis tidak boleh dikerjakan lagi
    const isPassed = await this.quizService.isQuizPassed(req.user!.id, quizId);
    if (isPassed) {
      flashToast(
        req,
        'Quiz Already Completed',
        'You have already passed this quiz and cannot take it again.',
      );
      return res.redirect(`/quiz/form/${quizId}`);
    }

    const questions = await this.quizService.findQuestions(quizId);
    if (!questions || questions.length === 0) {
      flashToast(req, 'Quiz Unavailable', 'Soal kuis belum tersedia.');
      return res.redirect(`/quiz/form/${quizId}`);
    }

    const [check, isOngoing] = await Promise.all([
      this.quizService.checkStartQuestion(req.user!.id, quizId),
      this.quizService.isQuizOngoing(req.user!.id, quizId),
    ]);

    let remainingTime: number | undefined;
    if (!check) {
      remainingTime = await this.quizService.getRemainingTime(
        req.user!.id,
        quizId,
      );
    }

    // Ambil jawaban tersimpan SETELAH getRemainingTime dipanggil.
    // Jika ini sesi baru / pengerjaan ulang (retake), getRemainingTime sudah membersihkan jawaban lama.
    // Jika sesi sedang berjalan (resume pengerjaan kuis), jawaban aktif saat ini tetap ada.
    const savedUserAnswers = await this.quizService.findUserAnswersForQuiz(
      quizId,
      req.user!.id,
    );

    const savedAnswers: Record<string, string> = {};
    const savedVoiceAnswers: Record<
      string,
      {
        voiceAudioUrl: string | null;
        transcriptText: string | null;
        similarityScore: number | null;
        similarityThreshold: number;
        isCorrect: boolean | null;
        attemptCount: number;
        maxAttempts: number;
      }
    > = {};
    for (const ua of savedUserAnswers) {
      if (ua.question?.id && ua.answer?.id) {
        savedAnswers[ua.question.id] = ua.answer.id;
      }
      if (ua.question?.id && (ua.voiceAudioUrl || ua.transcriptText)) {
        savedVoiceAnswers[ua.question.id] = {
          voiceAudioUrl: ua.voiceAudioUrl ?? null,
          transcriptText: ua.transcriptText ?? null,
          similarityScore: ua.similarityScore ?? null,
          similarityThreshold: ua.question.similarityThreshold ?? 75,
          isCorrect: ua.isCorrect ?? null,
          attemptCount: ua.voiceAttemptCount ?? 0,
          maxAttempts: 3,
        };
      }
    }

    // Jangan kirim expectedAnswerText ke browser selama pengerjaan kuis
    const safeQuestions = questions.map((q) => ({
      ...q,
      isVoiceNote: q.questionType === 'voice_note',
      expectedAnswerText: undefined,
    }));
    const hasVoiceNote = questions.some((q) => q.questionType === 'voice_note');
    const hasMultipleChoice = questions.some(
      (q) => q.questionType !== 'voice_note',
    );

    if (check) {
      res.render('user/quiz/start', {
        user: req.user,
        quizId,
        quiz,
        pertanyaan: safeQuestions,
        savedAnswers,
        savedVoiceAnswers,
        hasVoiceNote,
        hasMultipleChoice,
        isOngoing,
        check,
        bareShell: true,
      });
    } else {
      res.render('user/quiz/start', {
        user: req.user,
        quizId,
        quiz,
        pertanyaan: safeQuestions,
        savedAnswers,
        savedVoiceAnswers,
        hasVoiceNote,
        hasMultipleChoice,
        isOngoing,
        remainingTime,
        check,
        bareShell: true,
      });
    }
  }

  @Roles('admin', 'super_admin')
  @Patch(':quizId')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async update(
    @Param('quizId') quizId: string,
    @Body() updateQuizDto: UpdateQuizDto,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      const updatedQuiz = await this.quizService.update(quizId, updateQuizDto);
      flashToast(
        req,
        'Changes Saved',
        'The quiz information has been updated.',
      );
      if (updatedQuiz?.syllabus) {
        return res.redirect(`/syllabus/quiz/detail/${quizId}`);
      }
      res.redirect(`/quiz/${quizId}`);
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Failed to Update Quiz',
        err.message || 'Unable to update quiz.',
      );
      res.redirect(`/quiz/${quizId}`);
    }
  }

  @Roles('admin', 'super_admin')
  @Delete(':quizId/:weeksId')
  async remove(
    @Param('weeksId', new ParseUUIDPipe()) weeksId: string,
    @Param('quizId', new ParseUUIDPipe()) quizId: string,
    @Res() res: Response,
    @Req() req: Request,
  ) {
    try {
      await this.quizService.remove(quizId);
      flashToast(req, 'Quiz Deleted', 'The quiz has been permanently removed.');
      res.redirect(`/week/${weeksId}`);
    } catch (error: unknown) {
      const err = error as Error;
      flashToastError(
        req,
        'Failed to Delete Quiz',
        err.message || 'Unable to delete quiz.',
      );
      res.redirect(`/week/${weeksId}`);
    }
  }
}
