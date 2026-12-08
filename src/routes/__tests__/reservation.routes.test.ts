import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  jest,
  test,
} from '@jest/globals';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../app';
import { issueToken } from '../../services/token.service';
import { readJwtSecret } from '../../config/environment';
import * as environment from '../../config/environment';
import { startTestDatabase, type TestDatabase } from '../../test/setup';
import { reservationInput as input } from '../../test/fixtures';
import * as resourceService from '../../services/resource.service';

let database: TestDatabase;
let token: string;
beforeAll(async (): Promise<void> => {
  database = await startTestDatabase();
  token = await issueToken(input.userId, readJwtSecret());
});
beforeEach(async (): Promise<void> => {
  await database.reset();
});
afterAll(async (): Promise<void> => {
  if (database) await database.stop();
});
function object(value: unknown): Record<string, unknown> {
  assert.ok(
    typeof value === 'object' && value !== null && !Array.isArray(value),
  );
  return Object.fromEntries(Object.entries(value));
}
test('health 200 and JSON unknown-route 404', async (): Promise<void> => {
  await request(app)
    .get('/api/v1/health')
    .expect(200, { status: 'ok', service: 'campushub-backend' });
  const missing = await request(app).get('/api/v1/missing').expect(404);
  expect(object(missing.body)['code']).toBe('NOT_FOUND');
});
test('POST 201, conflict 409, user history, confirm and cancellation through routes', async (): Promise<void> => {
  const created = await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send(input)
    .expect(201);
  const body = object(created.body);
  const id = body['id'];
  assert.equal(typeof id, 'string');
  expect(body).toEqual({ ...input, id, status: 'PENDING' });
  const duplicate = await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send(input)
    .expect(409);
  expect(object(duplicate.body)['code']).toBe('DOUBLE_BOOKING');
  await request(app)
    .patch(`/api/v1/reservations/${String(id)}/confirm`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  await request(app)
    .patch(`/api/v1/reservations/${String(id)}/cancel`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  await request(app)
    .patch(`/api/v1/reservations/${String(id)}/confirm`)
    .set('Authorization', `Bearer ${token}`)
    .expect(409);
  const history = await request(app)
    .get(`/api/v1/reservations/user/${input.userId}`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  expect(history.body).toEqual([{ ...body, status: 'CANCELLED' }]);
  await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send(input)
    .expect(201);
});
test.each([
  ['', 4],
  ['?type=ROOM', 2],
  ['?type=EQUIPMENT', 1],
  ['?type=LAB', 1],
  ['?type=unknown', 0],
  ['?isAvailable=true', 3],
  ['?isAvailable=false', 1],
  ['?type=LAB&isAvailable=false', 0],
])(
  'resource filtering %s returns %i matches',
  async (query: string | number, count: string | number): Promise<void> => {
    const response = await request(app)
      .get(`/api/v1/resources${String(query)}`)
      .expect(200);
    const body: unknown = response.body;
    assert.ok(Array.isArray(body));
    expect(body).toHaveLength(Number(count));
    const filters = new URLSearchParams(String(query));
    for (const resource of body) {
      const item = object(resource);
      expect(Object.keys(item).sort()).toEqual([
        'id',
        'isAvailable',
        'location',
        'name',
        'type',
      ]);
      if (filters.has('type')) expect(item['type']).toBe(filters.get('type'));
      if (filters.has('isAvailable'))
        expect(item['isAvailable']).toBe(filters.get('isAvailable') === 'true');
    }
  },
);
test.each([
  '?type=',
  '?type=ROOM&type=LAB',
  '?isAvailable=',
  '?isAvailable=FALSE',
  '?isAvailable=true&isAvailable=false',
])('invalid query %s returns 400', async (query: string): Promise<void> => {
  const response = await request(app)
    .get(`/api/v1/resources${query}`)
    .expect(400);
  expect(object(response.body)['code']).toBe('VALIDATION_ERROR');
});
test('missing keys, negative times and one-millisecond overlap are enforced at HTTP boundary', async (): Promise<void> => {
  for (const payload of [
    {},
    { ...input, endTime: input.startTime },
    { ...input, endTime: '2027-01-01T09:00:00Z' },
    { ...input, resourceId: 'missing' },
    { ...input, userId: { $ne: null } },
  ]) {
    const response = await request(app)
      .post('/api/v1/reservations')
      .set('Authorization', `Bearer ${token}`)
      .send(payload)
      .expect(400);
    expect(object(response.body)['code']).toBe('VALIDATION_ERROR');
  }
  await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send(input)
    .expect(201);
  await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send({
      ...input,
      startTime: '2027-01-01T10:59:59.999Z',
      endTime: '2027-01-01T12:00:00Z',
    })
    .expect(409);
  await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send({
      ...input,
      startTime: input.endTime,
      endTime: '2027-01-01T12:00:00Z',
    })
    .expect(201);
});
test('malformed or non-JSON bodies, bad URL ID, absent reservation and internal failure are JSON errors', async (): Promise<void> => {
  const bodies: [string, string][] = [
    ['application/json', '{'],
    ['text/plain', 'resourceId=res-101'],
  ];
  for (const [type, body] of bodies) {
    const response = await request(app)
      .post('/api/v1/reservations')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', type)
      .send(body)
      .expect(400);
    expect(object(response.body)['code']).toBe('VALIDATION_ERROR');
  }
  await request(app)
    .get('/api/v1/reservations/user/bad%20id')
    .set('Authorization', `Bearer ${token}`)
    .expect(400);
  await request(app)
    .patch('/api/v1/reservations/missing/cancel')
    .set('Authorization', `Bearer ${token}`)
    .expect(404);
  jest
    .spyOn(resourceService, 'listResources')
    .mockRejectedValueOnce(new Error('private database detail'));
  jest.spyOn(console, 'error').mockImplementation((): void => {});
  await request(app)
    .get('/api/v1/resources')
    .expect(500, { code: 'INTERNAL_ERROR', message: 'Internal server error' });
});

test('reservation routes require a valid, unexpired token', async (): Promise<void> => {
  const otherSecret = 'different-lab10-test-secret-at-least-32-characters';
  const forged = await issueToken(input.userId, otherSecret);
  const { SignJWT } = await import('jose');
  const expired = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(input.userId)
    .setIssuer('campushub')
    .setAudience('campushub-reservations')
    .setIssuedAt(1)
    .setExpirationTime(2)
    .sign(new TextEncoder().encode(readJwtSecret()));
  for (const authorization of [
    undefined,
    'Bearer broken',
    `Bearer ${forged}`,
    `Bearer ${expired}`,
  ]) {
    const call = request(app).get(`/api/v1/reservations/user/${input.userId}`);
    if (authorization) call.set('Authorization', authorization);
    const response = await call.expect(401);
    expect(object(response.body)['code']).toBe('UNAUTHENTICATED');
  }
  const me = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  expect(me.body).toEqual({ userId: input.userId });
  await request(app).get('/api/v1/auth/me').expect(401);
  await request(app).get('/api/v1/resources').expect(200);
});

test('a token cannot create, list, confirm, or cancel another student’s reservations', async (): Promise<void> => {
  const visitorId = 'visitor-789';
  const visitorToken = await issueToken(visitorId, readJwtSecret());
  const created = await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .send(input)
    .expect(201);
  const id = object(created.body)['id'];
  assert.equal(typeof id, 'string');
  const crossCreate = await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${visitorToken}`)
    .send({
      ...input,
      startTime: input.endTime,
      endTime: '2027-01-01T12:00:00Z',
    })
    .expect(403);
  expect(object(crossCreate.body)['code']).toBe('FORBIDDEN');
  const crossList = await request(app)
    .get(`/api/v1/reservations/user/${input.userId}`)
    .set('Authorization', `Bearer ${visitorToken}`)
    .expect(403);
  expect(object(crossList.body)['code']).toBe('FORBIDDEN');
  for (const operation of ['confirm', 'cancel']) {
    const response = await request(app)
      .patch(`/api/v1/reservations/${String(id)}/${operation}`)
      .set('Authorization', `Bearer ${visitorToken}`)
      .expect(404);
    expect(object(response.body)['code']).toBe('NOT_FOUND');
  }
  const history = await request(app)
    .get(`/api/v1/reservations/user/${input.userId}`)
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  expect(history.body).toEqual([created.body]);
});

test('sanitization rejects MongoDB operators and dotted or prototype keys', async (): Promise<void> => {
  const unsafeBodies = [
    { ...input, userId: { $ne: null } },
    { ...input, extra: { 'nested.path': true } },
  ];
  for (const body of unsafeBodies) {
    const response = await request(app)
      .post('/api/v1/reservations')
      .set('Authorization', `Bearer ${token}`)
      .send(body)
      .expect(400);
    expect(response.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Request contains a forbidden field name.',
    });
  }
  const prototype = await request(app)
    .post('/api/v1/reservations')
    .set('Authorization', `Bearer ${token}`)
    .set('Content-Type', 'application/json')
    .send(
      JSON.stringify(input).replace(/}\s*$/, ',"__proto__":{"isAdmin":true}}'),
    )
    .expect(400);
  expect(object(prototype.body)['code']).toBe('VALIDATION_ERROR');
  const query = await request(app)
    .get('/api/v1/resources?type%5B%24ne%5D=ROOM')
    .expect(400);
  expect(object(query.body)['code']).toBe('VALIDATION_ERROR');
});

test('CORS preflight allows only the configured frontend origin', async (): Promise<void> => {
  jest
    .spyOn(environment, 'readClientOrigin')
    .mockReturnValue('https://campushub.example');
  const allowed = await request(app)
    .options('/api/v1/reservations')
    .set('Origin', 'https://campushub.example')
    .set('Access-Control-Request-Method', 'POST')
    .set('Access-Control-Request-Headers', 'authorization,content-type')
    .expect(204);
  expect(allowed.headers['access-control-allow-origin']).toBe(
    'https://campushub.example',
  );
  expect(allowed.headers['access-control-allow-headers']).toBe(
    'Authorization, Content-Type',
  );
  expect(allowed.headers['vary']).toContain('Origin');
  const rejected = await request(app)
    .get('/api/v1/health')
    .set('Origin', 'https://other.example')
    .expect(200);
  expect(rejected.headers['access-control-allow-origin']).toBeUndefined();
  expect(rejected.headers['vary']).toContain('Origin');
  const simple = await request(app)
    .get('/api/v1/health')
    .set('Origin', 'https://campushub.example')
    .expect(200);
  expect(simple.headers['access-control-allow-origin']).toBe(
    'https://campushub.example',
  );
});
