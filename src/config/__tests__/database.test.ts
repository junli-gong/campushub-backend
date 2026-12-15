import { expect, test } from '@jest/globals';
import { supportsTransactions } from '../database';

test.each([
  ['replica set', { setName: 'rs0' }, true],
  ['sharded cluster', { msg: 'isdbgrid' }, true],
  ['standalone server', { isWritablePrimary: true }, false],
  ['invalid replica set name', { setName: 42 }, false],
  ['invalid cluster marker', { msg: 'standalone' }, false],
  ['null response', null, false],
  ['non-object response', 'rs0', false],
])(
  'supportsTransactions identifies %s',
  (_case: string, hello: unknown, expected: boolean): void => {
    expect(supportsTransactions(hello)).toBe(expected);
  },
);
