import { validateIdentifier } from './validation.service';

const issuer = 'campushub';
const audience = 'campushub-reservations';
const algorithm = 'HS256';
const tokenLifetime = '2h';

function signingKey(secret: string): Uint8Array {
  const key = new TextEncoder().encode(secret);
  if (key.length < 32) throw new Error('JWT secret must be at least 32 bytes');
  return key;
}

// jose is ESM-only; dynamic import keeps the CommonJS build and Jest working.
export async function issueToken(
  userId: string,
  secret: string,
): Promise<string> {
  validateIdentifier(userId, 'userId');
  const key = signingKey(secret);
  const { SignJWT } = await import('jose');
  return new SignJWT({})
    .setProtectedHeader({ alg: algorithm, typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(tokenLifetime)
    .sign(key);
}

// Returns the verified student ID, or throws if the token is not one this API issued.
export async function verifyToken(
  token: string,
  secret: string,
): Promise<string> {
  const key = signingKey(secret);
  const { jwtVerify } = await import('jose');
  const { payload } = await jwtVerify(token, key, {
    algorithms: [algorithm],
    issuer,
    audience,
    typ: 'JWT',
  });
  return validateIdentifier(payload.sub, 'subject');
}
