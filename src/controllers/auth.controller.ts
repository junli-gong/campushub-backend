import type { Request } from 'express';
import type { Response } from 'express-serve-static-core';
import { authenticatedUserId } from '../middleware/auth';

export function getIdentityHandler(
  _request: Request,
  response: Response<{ userId: string }, Record<string, never>, 200>,
): void {
  response.status(200).json({ userId: authenticatedUserId(response) });
}
