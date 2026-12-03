// Refresh and sign-out for apps that hold a refresh token (see auth/sessions.ts).
// The refresh token itself is the credential here, so neither route needs an access token.
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { endSession, refreshSession } from '../auth/sessions.js';
import type { AppContext } from '../core/context.js';
import { publicUser } from '../core/users.js';
import { parse } from '../lib/validate.js';

const ok = <T>(data: T) => ({ success: true, data });
const body = z.object({ refreshToken: z.string().min(20).max(200) });

export function registerSessionRoutes(app: FastifyInstance, ctx: AppContext): void {
  app.post('/api/auth/refresh', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const { refreshToken } = parse(body, req.body);
    const next = await refreshSession(ctx, refreshToken);
    return ok({ token: next.token, refreshToken: next.refreshToken, expiresIn: next.expiresIn, user: publicUser(next.user) });
  });

  app.post('/api/auth/logout', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const { refreshToken } = parse(body, req.body);
    await endSession(ctx, refreshToken);
    return ok({ signedOut: true });
  });
}
