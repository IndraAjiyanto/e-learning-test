import { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as fs from 'fs/promises';
import { of } from 'rxjs';
import { VALIDATE_AUDIO_KEY } from '../decorators/validate-audio.decorator';
import { ValidateAudioInterceptor } from './validate-audio.interceptor';

jest.mock('fs/promises', () => {
  const actual =
    jest.requireActual<typeof import('fs/promises')>('fs/promises');
  return {
    ...actual,
    mkdir: jest.fn().mockResolvedValue(undefined),
    writeFile: jest.fn().mockResolvedValue(undefined),
  };
});

describe('ValidateAudioInterceptor', () => {
  let interceptor: ValidateAudioInterceptor;
  const options = { folder: 'course', maxSize: 20 * 1024 * 1024 };

  beforeEach(() => {
    const reflector = {
      get: jest.fn((key: string) =>
        key === VALIDATE_AUDIO_KEY ? options : undefined,
      ),
    };
    interceptor = new ValidateAudioInterceptor(reflector as unknown as Reflector);
    jest.clearAllMocks();
  });

  it('stores supported codec-parameterized browser audio locally', async () => {
    const request = {
      body: {},
      file: {
        buffer: Buffer.from('audio'),
        mimetype: 'audio/webm;codecs=opus',
        originalname: 'voice.webm',
        size: 5,
      },
    };
    const next = { handle: jest.fn(() => of(undefined)) };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => jest.fn(),
    };

    await interceptor.intercept(
      context as unknown as ExecutionContext,
      next as CallHandler,
    );

    expect(request.body).toEqual({
      uploadedAudioUrls: [
        expect.stringMatching(/^\/asset\/course\/.+\.webm$/),
      ],
    });
    expect(fs.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/[\\/]asset[\\/]course[\\/].+\.webm$/),
      Buffer.from('audio'),
    );
  });

  it('rejects unsupported MIME type and extension combinations', async () => {
    const request = {
      body: {},
      file: {
        buffer: Buffer.from('not audio'),
        mimetype: 'application/octet-stream',
        originalname: 'voice.bin',
        size: 9,
      },
    };
    const next = { handle: jest.fn(() => of(undefined)) };
    const context = {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => jest.fn(),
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
