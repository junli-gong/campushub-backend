import { Router } from 'express';
import { getIdentityHandler } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth';

export const authRouter: Router = Router();
authRouter.get('/auth/me', requireAuth, getIdentityHandler);
