import type { NextFunction, Request, Response } from 'express';
import { readJwtSecret } from '../config/environment';
import { verifyToken } from '../services/token.service';
import { DomainError } from '../types/error';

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
  let userId: string;
  try {
    userId = await verifyToken(header.slice('Bearer '.length), readJwtSecret());
  } catch {
    next(
      new DomainError('UNAUTHENTICATED', 'A valid access token is required.'),
    );
    return;
  }
  response.locals['authenticatedUserId'] = userId;
  next();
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

// Creation and history must name the token's student. Confirm and cancel are
// scoped in updateReservationStatus, which looks up { id, userId } inside the
// booking transaction, so ownership is checked atomically with the change.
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
