import type { NextFunction, Request } from 'express';
import type { Response } from 'express-serve-static-core';
import { DomainError } from '../types/error';
import type { ErrorResponse } from '../../shared/contracts';

export function handleError(
  error: unknown,
  _request: Request,
  response: Response<
    ErrorResponse,
    Record<string, never>,
    400 | 401 | 403 | 404 | 409 | 500
  >,
  next: NextFunction,
): void {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof DomainError) {
    response
      .status(
        error.code === 'NOT_FOUND'
          ? 404
          : error.code === 'UNAUTHENTICATED'
            ? 401
            : error.code === 'FORBIDDEN'
              ? 403
              : error.code === 'DOUBLE_BOOKING' ||
                  error.code === 'INVALID_TRANSITION'
                ? 409
                : 400,
      )
      .json({ code: error.code, message: error.message });
    return;
  }
  // Body parsing and URL decoding failures carry a 4xx status from Express.
  if (
    error instanceof Error &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status >= 400 &&
    error.status < 500
  ) {
    response.status(400).json({
      code: 'VALIDATION_ERROR',
      message:
        'Request must have a valid URL and valid application/json within the 100 KB limit.',
    });
    return;
  }
  console.error(error);
  response
    .status(500)
    .json({ code: 'INTERNAL_ERROR', message: 'Internal server error' });
}
