import { afterEach, expect, test } from '@jest/globals';
import { initializeApplication } from '../../app';
import {
  readClientOrigin,
  readEnvironment,
  readJwtSecret,
  readTestDatabaseUri,
} from '../environment';

const originalClientOrigin = process.env['CLIENT_ORIGIN'];
const originalPort = process.env['PORT'];
const originalMongoUri = process.env['MONGODB_URI'];
const originalJwtSecret = process.env['JWT_SECRET'];
const originalTestMongoUri = process.env['TEST_MONGODB_URI'];
const invalidOrigin =
  'CLIENT_ORIGIN must be a single HTTPS origin or local HTTP origin';

afterEach((): void => {
  if (originalClientOrigin === undefined) delete process.env['CLIENT_ORIGIN'];
  else process.env['CLIENT_ORIGIN'] = originalClientOrigin;
  if (originalPort === undefined) delete process.env['PORT'];
  else process.env['PORT'] = originalPort;
  if (originalMongoUri === undefined) delete process.env['MONGODB_URI'];
  else process.env['MONGODB_URI'] = originalMongoUri;
  if (originalJwtSecret === undefined) delete process.env['JWT_SECRET'];
  else process.env['JWT_SECRET'] = originalJwtSecret;
  if (originalTestMongoUri === undefined)
    delete process.env['TEST_MONGODB_URI'];
  else process.env['TEST_MONGODB_URI'] = originalTestMongoUri;
});

test.each([
  ['unset', undefined, undefined],
  ['empty', '', undefined],
  ['an HTTPS origin', 'https://campushub.example', 'https://campushub.example'],
  ['localhost over HTTP', 'http://localhost:3000', 'http://localhost:3000'],
  ['127.0.0.1 over HTTP', 'http://127.0.0.1:5173', 'http://127.0.0.1:5173'],
])(
  'CLIENT_ORIGIN accepts %s',
  (
    _case: string,
    value: string | undefined,
    expected: string | undefined,
  ): void => {
    if (value === undefined) delete process.env['CLIENT_ORIGIN'];
    else process.env['CLIENT_ORIGIN'] = value;
    expect(readClientOrigin()).toBe(expected);
  },
);

test.each([
  ['plain HTTP for a public host', 'http://campushub.example'],
  ['a trailing slash', 'https://campushub.example/'],
  ['a path', 'https://campushub.example/app'],
  ['a list of origins', 'https://a.example https://b.example'],
  ['a value that is not a URL', 'campushub.example'],
])('CLIENT_ORIGIN rejects %s', (_case: string, value: string): void => {
  process.env['CLIENT_ORIGIN'] = value;
  expect(readClientOrigin).toThrow(invalidOrigin);
});

test('startup rejects an invalid CLIENT_ORIGIN before connecting', async (): Promise<void> => {
  process.env['CLIENT_ORIGIN'] = 'https://campushub.example/';
  await expect(
    initializeApplication({
      port: 0,
      mongodbUri: 'mongodb://127.0.0.1:9/never-contacted',
      databaseTimeoutMs: 100,
    }),
  ).rejects.toThrow(invalidOrigin);
});

test.each([
  [
    'default port and regular URI',
    undefined,
    'mongodb://localhost:27017/campushub',
    3000,
  ],
  [
    'explicit high port and Atlas URI',
    '65535',
    'mongodb+srv://example.invalid/campushub',
    65535,
  ],
])(
  'readEnvironment accepts %s',
  (
    _case: string,
    port: string | undefined,
    uri: string,
    expectedPort: number,
  ): void => {
    if (port === undefined) delete process.env['PORT'];
    else process.env['PORT'] = port;
    process.env['MONGODB_URI'] = uri;
    expect(readEnvironment()).toEqual({
      port: expectedPort,
      mongodbUri: uri,
      databaseTimeoutMs: 5000,
    });
  },
);

test.each(['0', '65536', '3.5', 'not-a-port'])(
  'readEnvironment rejects invalid port %s before connecting',
  (port: string): void => {
    process.env['PORT'] = port;
    process.env['MONGODB_URI'] = 'mongodb://localhost:27017/campushub';
    expect(readEnvironment).toThrow(
      'PORT must be an integer between 1 and 65535',
    );
  },
);

test.each([undefined, '', 'http://localhost:27017/campushub'])(
  'readEnvironment rejects missing or non-MongoDB URI %s',
  (uri: string | undefined): void => {
    delete process.env['PORT'];
    if (uri === undefined) delete process.env['MONGODB_URI'];
    else process.env['MONGODB_URI'] = uri;
    expect(readEnvironment).toThrow(
      'MONGODB_URI must be set to a MongoDB connection string',
    );
  },
);

test.each([undefined, '', 'too-short'])(
  'readJwtSecret rejects missing or weak secret %s',
  (secret: string | undefined): void => {
    if (typeof secret !== 'string') delete process.env['JWT_SECRET'];
    else process.env['JWT_SECRET'] = secret;
    expect(readJwtSecret).toThrow(
      'JWT_SECRET must be a random secret of at least 32 bytes',
    );
  },
);

test('readJwtSecret accepts a 32-byte secret', (): void => {
  const secret = '0123456789abcdef0123456789abcdef';
  process.env['JWT_SECRET'] = secret;
  expect(readJwtSecret()).toBe(secret);
});

test('readTestDatabaseUri never falls back to MONGODB_URI', (): void => {
  delete process.env['TEST_MONGODB_URI'];
  process.env['MONGODB_URI'] = 'mongodb://localhost:27017/production';
  expect(readTestDatabaseUri).toThrow(
    'Set TEST_MONGODB_URI to a MongoDB replica set for integration tests',
  );
});

test.each([
  'mongodb://localhost:27017/campushub_test',
  'mongodb+srv://example.invalid/campushub_test',
])(
  'readTestDatabaseUri accepts a test connection string %s',
  (uri: string): void => {
    process.env['TEST_MONGODB_URI'] = uri;
    expect(readTestDatabaseUri()).toBe(uri);
  },
);

test('readTestDatabaseUri rejects a non-MongoDB URI', (): void => {
  process.env['TEST_MONGODB_URI'] = 'https://example.invalid';
  expect(readTestDatabaseUri).toThrow(
    'Set TEST_MONGODB_URI to a MongoDB replica set for integration tests',
  );
});
