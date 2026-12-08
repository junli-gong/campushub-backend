import type { NextFunction, Request, Response } from 'express';
import { readClientOrigin } from '../config/environment';

export function allowClientOrigin(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const allowedOrigin = readClientOrigin();
  if (allowedOrigin === undefined) {
    next();
    return;
  }
  response.vary('Origin');
  if (request.headers.origin !== allowedOrigin) {
    next();
    return;
  }
  response.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  if (request.method === 'OPTIONS') {
    response.setHeader(
      'Access-Control-Allow-Methods',
      'GET, POST, PATCH, OPTIONS',
    );
    response.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type',
    );
    response.setHeader('Access-Control-Max-Age', '600');
    response.status(204).end();
    return;
  }
  next();
}
