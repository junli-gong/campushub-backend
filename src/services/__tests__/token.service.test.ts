import { expect, test } from '@jest/globals';
import { issueToken, verifyToken } from '../token.service';

const secret = 'token-service-test-secret-at-least-32-chars';

async function signed(
  claims: { issuer: string; audience: string; typ: string },
  subject = 'test-student',
): Promise<string> {
  const { SignJWT } = await import('jose');
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256', typ: claims.typ })
    .setSubject(subject)
    .setIssuer(claims.issuer)
    .setAudience(claims.audience)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(secret));
}

const valid = {
  issuer: 'campushub',
  audience: 'campushub-reservations',
  typ: 'JWT',
};

test('an issued token verifies to its student ID', async (): Promise<void> => {
  expect(
    await verifyToken(await issueToken('test-student', secret), secret),
  ).toBe('test-student');
  expect(await verifyToken(await signed(valid), secret)).toBe('test-student');
});

test.each([
  ['iss', { ...valid, issuer: 'someone-else' }],
  ['aud', { ...valid, audience: 'another-api' }],
  ['typ', { ...valid, typ: 'at+jwt' }],
])(
  'rejects a correctly signed token with the wrong %s',
  async (
    claim: string,
    claims: { issuer: string; audience: string; typ: string },
  ): Promise<void> => {
    await expect(
      verifyToken(await signed(claims), secret),
    ).rejects.toMatchObject({ code: 'ERR_JWT_CLAIM_VALIDATION_FAILED', claim });
  },
);

test('rejects an invalid subject and secrets shorter than 32 bytes', async (): Promise<void> => {
  await expect(
    verifyToken(await signed(valid, 'bad id'), secret),
  ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  await expect(issueToken('test-student', 'short')).rejects.toThrow(
    'JWT secret must be at least 32 bytes',
  );
  await expect(verifyToken('a.b.c', 'short')).rejects.toThrow(
    'JWT secret must be at least 32 bytes',
  );
});
