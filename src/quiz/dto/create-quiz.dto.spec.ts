import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CreateQuizDto,
  MAX_QUIZ_SCORE,
  validateQuizMinScore,
} from './create-quiz.dto';
import { UpdateQuizDto } from './update-quiz.dto';

describe('Quiz minScore validation', () => {
  describe('validateQuizMinScore', () => {
    it.each([0, 70, 100, '0', '100'])('menerima nilai %p', (value) => {
      expect(validateQuizMinScore(value)).toBe(Number(value));
    });

    it.each([101, '150', -1, '70.5', 'abc', '', null, undefined])(
      'menolak nilai %p',
      (value) => {
        expect(() => validateQuizMinScore(value)).toThrow(BadRequestException);
      },
    );

    it('pesan error menyebut batas maksimal', () => {
      expect(() => validateQuizMinScore(101)).toThrow(
        `Minimum score cannot exceed ${MAX_QUIZ_SCORE}`,
      );
    });
  });

  describe('CreateQuizDto', () => {
    const build = (minScore: unknown) =>
      plainToInstance(CreateQuizDto, {
        quizName: 'Quiz',
        minScore,
        duration: '30',
      });

    it('lolos validasi untuk minScore 100', async () => {
      expect(await validate(build('100'))).toHaveLength(0);
    });

    it('gagal validasi untuk minScore 101', async () => {
      const errors = await validate(build('101'));
      expect(errors.map((e) => e.property)).toContain('minScore');
    });
  });

  describe('UpdateQuizDto', () => {
    it('ikut menolak minScore di atas 100', async () => {
      const dto = plainToInstance(UpdateQuizDto, { minScore: '120' });
      const errors = await validate(dto);
      expect(errors.map((e) => e.property)).toContain('minScore');
    });
  });
});
