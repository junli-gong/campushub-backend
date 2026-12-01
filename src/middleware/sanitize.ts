import type { NextFunction, Request, Response } from 'express';
import { DomainError } from '../types/error';

// Reject operator and path keys before data reaches a MongoDB query.
// Route params are not parsed yet at this app-level middleware; controllers
// validate path IDs with validateIdentifier.
// Never silently strip fields from a security-sensitive reservation request.
function assertSafeKeys(value: unknown): void {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const current = pending.pop();
    if (typeof current !== 'object' || current === null) continue;
    for (const [key, nested] of Object.entries(current)) {
      if (
        key.includes('$') ||
        key.includes('[') ||
        key.includes(']') ||
        key.includes('.') ||
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype'
      ) {
        throw new DomainError(
          'VALIDATION_ERROR',
          'Request contains a forbidden field name.',
        );
      }
      pending.push(nested);
    }
  }
}

export function sanitize(
  request: Request,
  _response: Response,
  next: NextFunction,
): void {
  try {
    assertSafeKeys(request.body);
    assertSafeKeys(request.query);
    next();
  } catch (error: unknown) {
    next(error);
  }
}
