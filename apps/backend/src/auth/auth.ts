import { jwtVerify, SignJWT } from 'jose';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { AppError, unauthorized } from '../lib/errors.js';
import type { Role } from '../store/types.js';

/** Access tokens for clients that also hold a refresh token (see sessions.ts). */
export const ACCESS_TTL_SECONDS = 60 * 60;
/** Older apps (1.4.8 and before) sign in without a refresh token and keep the old lifetime. */
const LEGACY_TTL = '12h';
const claimsSchema = z.object({ sub: z.string(), gym: z.string(), role: z.enum(['SUPER_ADMIN', 'GYM_ADMIN', 'TRAINER', 'MEMBER']) });

const keyOf = (ctx: AppContext) => new TextEncoder().encode(ctx.env.JWT_SECRET);

export async function issueToken(ctx: AppContext, user: { id: string; gymId: string; role: Role }, ttl: 'access' | 'legacy' = 'legacy'): Promise<string> {
  return new SignJWT({ gym: user.gymId, role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(ttl === 'access' ? `${ACCESS_TTL_SECONDS}s` : LEGACY_TTL)
    .sign(keyOf(ctx));
}

/** Clients clear the session and show sign-in on this code. */
export const sessionExpired = () => new AppError(401, 'session_expired', 'Your session has expired. Please sign in again.');

export async function actorFrom(ctx: AppContext, request: FastifyRequest): Promise<Actor> {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  try {
    const { payload } = await jwtVerify(header.slice(7), keyOf(ctx), { algorithms: ['HS256'] });
    const claims = claimsSchema.parse(payload);
    const user = await ctx.store.users.get(claims.sub);
    if (!user) throw unauthorized();
    return { id: user.id, gymId: user.gymId, role: user.role };
  } catch {
    throw sessionExpired();
  }
}
