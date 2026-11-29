import { jwtVerify, SignJWT } from 'jose';
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor } from '../core/access.js';
import type { AppContext } from '../core/context.js';
import { unauthorized } from '../lib/errors.js';
import type { Role } from '../store/types.js';

const TOKEN_TTL = '12h';
const claimsSchema = z.object({ sub: z.string(), gym: z.string(), role: z.enum(['SUPER_ADMIN', 'GYM_ADMIN', 'TRAINER', 'MEMBER']) });

const keyOf = (ctx: AppContext) => new TextEncoder().encode(ctx.env.JWT_SECRET);

export async function issueToken(ctx: AppContext, user: { id: string; gymId: string; role: Role }): Promise<string> {
  return new SignJWT({ gym: user.gymId, role: user.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime(TOKEN_TTL)
    .sign(keyOf(ctx));
}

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
    throw unauthorized('Invalid or expired session');
  }
}
