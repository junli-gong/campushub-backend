import express, { type Express } from 'express';
import { readClientOrigin, readJwtSecret } from './config/environment';
import { allowClientOrigin } from './middleware/cors.middleware';
import { sanitize } from './middleware/sanitize';
import { authRouter } from './routes/auth.routes';
import { connectDatabase } from './config/database';
import type { Environment } from './config/environment';
import { handleError } from './middleware/errorHandler';
import { handleNotFound } from './middleware/not-found.middleware';
import { healthRouter } from './routes/health.routes';
import { reservationRouter } from './routes/reservation.routes';
import { resourceRouter } from './routes/resource.routes';
import { initializeModels } from './services/persistence.service';

export const app: Express = express();
app.disable('x-powered-by');
app.use(allowClientOrigin);
app.use(express.json({ limit: '100kb' }));
app.use(sanitize);
app.use('/api/v1', healthRouter);
app.use('/api/v1', authRouter);
app.use('/api/v1', resourceRouter);
app.use('/api/v1', reservationRouter);
app.use(handleNotFound);
app.use(handleError);

export async function initializeApplication(
  config: Environment,
): Promise<void> {
  readJwtSecret();
  readClientOrigin();
  await connectDatabase(config.mongodbUri, config.databaseTimeoutMs);
  await initializeModels();
}
