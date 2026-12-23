import type { Request, Response } from 'express';
import { preserveFlashMessages } from './toast.util';

describe('preserveFlashMessages', () => {
  it('re-flashes toast payloads and legacy flash arrays from res.locals', () => {
    const flash = jest.fn();
    const req = { flash } as unknown as Request;
    const res = {
      locals: {
        toast: {
          title: 'Question Created',
          description: 'The new question has been added to this quiz.',
        },
        toastError: { title: 'Failed', description: 'Oops' },
        toastWarning: { title: 'Warn', description: 'Careful' },
        toastInfo: { title: 'Info', description: 'Heads up' },
        success: ['ok-1'],
        error: ['err-1'],
        info: ['info-1'],
        warning: ['warn-1'],
      },
    } as unknown as Response;

    preserveFlashMessages(req, res);

    expect(flash).toHaveBeenCalledWith(
      'toast',
      JSON.stringify({
        title: 'Question Created',
        description: 'The new question has been added to this quiz.',
      }),
    );
    expect(flash).toHaveBeenCalledWith(
      'toastError',
      JSON.stringify({ title: 'Failed', description: 'Oops' }),
    );
    expect(flash).toHaveBeenCalledWith(
      'toastWarning',
      JSON.stringify({ title: 'Warn', description: 'Careful' }),
    );
    expect(flash).toHaveBeenCalledWith(
      'toastInfo',
      JSON.stringify({ title: 'Info', description: 'Heads up' }),
    );
    expect(flash).toHaveBeenCalledWith('success', 'ok-1');
    expect(flash).toHaveBeenCalledWith('error', 'err-1');
    expect(flash).toHaveBeenCalledWith('info', 'info-1');
    expect(flash).toHaveBeenCalledWith('warning', 'warn-1');
  });

  it('does nothing when res.locals is missing or empty', () => {
    const flash = jest.fn();
    const req = { flash } as unknown as Request;

    preserveFlashMessages(req, {} as Response);
    preserveFlashMessages(req, { locals: {} } as unknown as Response);

    expect(flash).not.toHaveBeenCalled();
  });
});
