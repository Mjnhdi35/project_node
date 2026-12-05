import { ArgumentsHost, BadRequestException, Logger } from '@nestjs/common';
import { HttpErrorFilter } from './http-error.filter.js';

function hostFor(req: object) {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  const host = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ArgumentsHost;
  return { host, res };
}

describe('HttpErrorFilter', () => {
  const req = { originalUrl: '/api/things', id: 'req-1' };

  it('keeps the status and messages of an HttpException', () => {
    const { host, res } = hostFor(req);
    new HttpErrorFilter().catch(
      new BadRequestException(['name is required']),
      host,
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        error: 'Bad Request',
        message: ['name is required'],
        path: '/api/things',
        requestId: 'req-1',
      }),
    );
  });

  it('hides the details of an unexpected error behind a 500', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    const { host, res } = hostFor(req);
    new HttpErrorFilter().catch(new Error('db password leaked'), host);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        message: 'Internal server error',
      }),
    );
  });
});
