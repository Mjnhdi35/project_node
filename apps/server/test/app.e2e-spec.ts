import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { configureApp } from './../src/app.setup.js';

describe('App (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = configureApp(
      moduleFixture.createNestApplication<NestExpressApplication>(),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves routes under /api', () => {
    return request(app.getHttpServer())
      .get('/api')
      .expect(200)
      .expect('Hello World!');
  });

  it('keeps /health at the root', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('answers /ready with the database check up', async () => {
    const res = await request(app.getHttpServer()).get('/ready').expect(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      info: { database: { status: 'up' } },
    });
  });

  it('echoes a well-formed X-Request-Id and replaces a malformed one', async () => {
    const server = app.getHttpServer();
    await request(server)
      .get('/health')
      .set('X-Request-Id', 'abc-123')
      .expect('X-Request-Id', 'abc-123');

    const res = await request(server)
      .get('/health')
      .set('X-Request-Id', 'bad id!');
    expect(res.headers['x-request-id']).not.toBe('bad id!');
  });

  it('answers unknown routes with the shared error body', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/nope')
      .set('X-Request-Id', 'req-1')
      .expect(404);

    expect(res.body).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      path: '/api/nope',
      requestId: 'req-1',
    });
    expect(typeof res.body.timestamp).toBe('string');
  });

  it('serves the OpenAPI document', async () => {
    const res = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    expect(res.body.paths).toHaveProperty('/health');
    expect(res.body.paths).toHaveProperty('/api');
  });
});
