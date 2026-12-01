import type { NextFunction, Request, Response } from 'express';
import { readJwtSecret } from '../config/environment';
import { validateIdentifier } from '../services/validation.service';
import { DomainError } from '../types/error';

const issuer = 'campushub';
const audience = 'campushub-reservations';
const algorithm = 'HS256';
const tokenLifetime = '2h';

export async function issueToken(
  userId: string,
  secret: string,
): Promise<string> {
  validateIdentifier(userId, 'userId');
  if (new TextEncoder().encode(secret).length < 32)
    throw new Error('JWT secret must be at least 32 bytes');
  const { SignJWT } = await import('jose');
  return new SignJWT({})
    .setProtectedHeader({ alg: algorithm, typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(tokenLifetime)
    .sign(new TextEncoder().encode(secret));
}

export async function requireAuth(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  const header = request.headers.authorization;
  if (
    typeof header !== 'string' ||
    !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(header)
  ) {
    next(
      new DomainError('UNAUTHENTICATED', 'A valid access token is required.'),
    );
    return;
  }
  try {
    const { jwtVerify } = await import('jose');
    const { payload } = await jwtVerify(
      header.slice('Bearer '.length),
      new TextEncoder().encode(readJwtSecret()),
      { algorithms: [algorithm], issuer, audience, typ: 'JWT' },
    );
    const userId = validateIdentifier(payload.sub, 'subject');
    response.locals['authenticatedUserId'] = userId;
    next();
  } catch {
    next(
      new DomainError('UNAUTHENTICATED', 'A valid access token is required.'),
    );
  }
}

export function authenticatedUserId(response: Response): string {
  const value: unknown = response.locals['authenticatedUserId'];
  if (typeof value !== 'string')
    throw new DomainError(
      'UNAUTHENTICATED',
      'A valid access token is required.',
    );
  return value;
}

export function assertIdentity(
  response: Response,
  requestedUserId: string,
): string {
  const userId = authenticatedUserId(response);
  if (userId !== requestedUserId)
    throw new DomainError(
      'FORBIDDEN',
      'This reservation belongs to another student.',
    );
  return userId;
}
