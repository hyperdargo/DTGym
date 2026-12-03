// Self-service account changes for every role (member, trainer, gym admin, super admin).
// Email and password changes require the current password. Responses never include the hash.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { actorFrom } from '../auth/auth.js';
import { revokeUserSessions, signInResponse } from '../auth/sessions.js';
import type { AppContext } from '../core/context.js';
import { publicUser } from '../core/users.js';
import { hashPassword, verifyPassword } from '../lib/crypto.js';
import { badRequest, conflict, notFound, unauthorized } from '../lib/errors.js';
import { parse } from '../lib/validate.js';

const ok = <T>(data: T) => ({ success: true, data });
const limited = { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } };

export function registerAccountRoutes(app: FastifyInstance, ctx: AppContext): void {
  const self = async (req: FastifyRequest) => {
    const actor = await actorFrom(ctx, req);
    const user = await ctx.store.users.get(actor.id);
    if (!user) throw notFound('User');
    return user;
  };
  const checkCurrent = async (password: string, hash: string) => {
    if (!(await verifyPassword(password, hash))) throw unauthorized('Your current password is incorrect.');
  };

  app.patch('/api/me', async (req) => {
    const user = await self(req);
    const body = parse(z.object({ name: z.string().trim().min(1).max(120) }), req.body);
    return ok(publicUser(await ctx.store.users.update(user.id, { name: body.name })));
  });

  app.post('/api/me/email', limited, async (req) => {
    const user = await self(req);
    const body = parse(z.object({ email: z.string().trim().email().max(200), currentPassword: z.string().min(1) }), req.body);
    await checkCurrent(body.currentPassword, user.passwordHash);
    const email = body.email.toLowerCase();
    if (email === user.email) throw badRequest('That is already your email.');
    if (await ctx.store.users.findOne({ email })) throw conflict('An account with that email already exists.');
    return ok(publicUser(await ctx.store.users.update(user.id, { email })));
  });

  app.post('/api/me/password', limited, async (req) => {
    const user = await self(req);
    const body = parse(z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(10, 'Use at least 10 characters.').max(200), refresh: z.boolean().optional() }), req.body);
    await checkCurrent(body.currentPassword, user.passwordHash);
    if (body.currentPassword === body.newPassword) throw badRequest('Choose a password different from your current one.');
    await ctx.store.users.update(user.id, { passwordHash: await hashPassword(body.newPassword) });
    // Every other device is signed out; this one gets a fresh sign-in if it uses refresh tokens.
    await revokeUserSessions(ctx, user.id);
    return ok({ changed: true, ...(body.refresh === true ? await signInResponse(ctx, user, true) : {}) });
  });
}
