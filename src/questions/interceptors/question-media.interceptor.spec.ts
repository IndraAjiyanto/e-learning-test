import { CallHandler, ExecutionContext } from '@nestjs/common';
import * as fs from 'fs/promises';
import { of } from 'rxjs';
import { QuestionMediaInterceptor } from './question-media.interceptor';

jest.mock('fs/promises', () => {
  const actual =
    jest.requireActual<typeof import('fs/promises')>('fs/promises');
  return {
    ...actual,
    mkdir: jest.fn().mockResolvedValue(undefined),
    writeFile: jest.fn().mockResolvedValue(undefined),
  };
});

describe('QuestionMediaInterceptor', () => {
  let interceptor: QuestionMediaInterceptor;

  beforeEach(() => {
    interceptor = new QuestionMediaInterceptor();
    jest.clearAllMocks();
  });

  it('stores question and answer images and audio locally', async () => {
    const request = {
      body: {},
      files: {
        image: [
          {
            buffer: Buffer.from('image'),
            mimetype: 'image/png',
            originalname: 'question.png',
            size: 5,
          },
        ],
        audio: [
          {
            buffer: Buffer.from('audio'),
            mimetype: 'audio/webm;codecs=opus',
            originalname: 'prompt.webm',
            size: 5,
          },
        ],
        answerImageB: [
          {
            buffer: Buffer.from('answer image'),
            mimetype: 'image/jpeg',
            originalname: 'answer.jpg',
            size: 12,
          },
        ],
        answerAudioC: [
          {
            buffer: Buffer.from('answer voice'),
            mimetype: 'audio/mpeg',
            originalname: 'answer.mp3',
            size: 12,
          },
        ],
      },
    };
    const next = { handle: jest.fn(() => of(undefined)) };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    };

    await interceptor.intercept(
      context as unknown as ExecutionContext,
      next as CallHandler,
    );

    expect(request.body).toEqual({
      uploadedImageUrls: [
        expect.stringMatching(/^\/asset\/quiz_question\/.+\.png$/),
      ],
      uploadedAudioUrls: [
        expect.stringMatching(/^\/asset\/quiz_question\/audio\/.+\.webm$/),
      ],
      uploadedAnswerImageUrls: [
        null,
        expect.stringMatching(/^\/asset\/quiz_answer\/.+\.jpg$/),
        null,
        null,
      ],
      uploadedAnswerAudioUrls: [
        null,
        null,
        expect.stringMatching(/^\/asset\/quiz_answer\/audio\/.+\.mp3$/),
        null,
      ],
    });
    expect(fs.writeFile).toHaveBeenCalledTimes(4);
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/[\\/]quiz_question[\\/].+\.png$/),
      Buffer.from('image'),
    );
    expect(fs.mkdir).toHaveBeenCalledWith(expect.stringContaining('public'), {
      recursive: true,
    });
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/[\\/]quiz_question[\\/]audio[\\/].+\.webm$/),
      Buffer.from('audio'),
    );
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/[\\/]quiz_answer[\\/].+\.jpg$/),
      Buffer.from('answer image'),
    );
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/[\\/]quiz_answer[\\/]audio[\\/].+\.mp3$/),
      Buffer.from('answer voice'),
    );
  });

  it('rejects audio whose MIME type and file extension are not supported', async () => {
    const request = {
      body: {},
      files: {
        audio: [
          {
            buffer: Buffer.from('not audio'),
            mimetype: 'application/octet-stream',
            originalname: 'prompt.bin',
            size: 9,
          },
        ],
      },
    };
    const next = { handle: jest.fn(() => of(undefined)) };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
    };

    await expect(
      interceptor.intercept(
        context as unknown as ExecutionContext,
        next as CallHandler,
      ),
    ).rejects.toThrow('Invalid audio format');
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});
