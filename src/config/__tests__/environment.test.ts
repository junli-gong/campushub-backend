import { afterEach, expect, test } from '@jest/globals';
import { initializeApplication } from '../../app';
import { readClientOrigin } from '../environment';

const originalClientOrigin = process.env['CLIENT_ORIGIN'];
const invalidOrigin =
  'CLIENT_ORIGIN must be a single HTTPS origin or local HTTP origin';

afterEach((): void => {
  if (originalClientOrigin === undefined) delete process.env['CLIENT_ORIGIN'];
  else process.env['CLIENT_ORIGIN'] = originalClientOrigin;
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
