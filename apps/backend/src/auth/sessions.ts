// Long-lived sign-ins for the apps: a short access token (auth.ts) plus a rotating refresh token.
//
// - The refresh token is 32 random bytes; only its SHA-256 is stored.
// - Every refresh replaces it (rotation) and pushes the expiry 30 days out (sliding).
// - A replaced token presented again within REUSE_GRACE_MS still works (a phone that lost the
//   response on a bad connection retries). Later than that it looks stolen, so the whole family
//   (that device's sign-in) is revoked.
// - Signing out revokes the family; a password change or admin reset revokes all of the user's.
import { createHash, randomBytes } from 'node:crypto';
import type { AppContext } from '../core/context.js';
import { newId } from '../lib/crypto.js';
import type { RefreshToken, Role } from '../store/types.js';
import { ACCESS_TTL_SECONDS, issueToken, sessionExpired } from './auth.js';

export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const REUSE_GRACE_MS = 60 * 1000;

type SessionUser = { id: string; gymId: string; role: Role };

export interface SessionTokens { token: string; refreshToken?: string; expiresIn?: number }

const hashOf = (raw: string) => createHash('sha256').update(raw).digest('base64url');

async function newRefreshToken(ctx: AppContext, userId: string, familyId: string): Promise<string> {
  const raw = randomBytes(32).toString('base64url');
  const now = Date.now();
  await ctx.store.refreshTokens.insert({
    id: newId(), userId, familyId, tokenHash: hashOf(raw),
    createdAt: new Date(now), expiresAt: new Date(now + REFRESH_TTL_MS), rotatedAt: null, revokedAt: null,
  });
  return raw;
}

/** Drops this user's rows that can never be used again, so the table does not grow forever. */
async function pruneUser(ctx: AppContext, userId: string): Promise<void> {
  const now = Date.now();
  const dead = (await ctx.store.refreshTokens.find({ userId })).filter((t) =>
    t.expiresAt.getTime() <= now || t.revokedAt !== null || (t.rotatedAt !== null && now - t.rotatedAt.getTime() > REUSE_GRACE_MS * 10));
  for (const t of dead) await ctx.store.refreshTokens.remove(t.id);
}

/** Login / register response. `withRefresh` = a current app that can refresh (short access token). */
export async function signInResponse(ctx: AppContext, user: SessionUser, withRefresh: boolean): Promise<SessionTokens> {
  if (!withRefresh) return { token: await issueToken(ctx, user, 'legacy') };
  await pruneUser(ctx, user.id);
  return {
    token: await issueToken(ctx, user, 'access'),
    refreshToken: await newRefreshToken(ctx, user.id, newId()),
    expiresIn: ACCESS_TTL_SECONDS,
  };
}

async function revokeFamily(ctx: AppContext, familyId: string): Promise<void> {
  const at = new Date();
  for (const t of await ctx.store.refreshTokens.find({ familyId })) {
    if (!t.revokedAt) await ctx.store.refreshTokens.update(t.id, { revokedAt: at });
  }
}

export async function revokeUserSessions(ctx: AppContext, userId: string): Promise<void> {
  const at = new Date();
  for (const t of await ctx.store.refreshTokens.find({ userId })) {
    if (!t.revokedAt) await ctx.store.refreshTokens.update(t.id, { revokedAt: at });
  }
}

const find = (ctx: AppContext, raw: string): Promise<RefreshToken | null> => ctx.store.refreshTokens.findOne({ tokenHash: hashOf(raw) });

/** Swaps a refresh token for a new access + refresh token. Any problem is a plain 401 session_expired. */
export async function refreshSession(ctx: AppContext, raw: string) {
  const row = await find(ctx, raw);
  const now = Date.now();
  if (!row || row.revokedAt || row.expiresAt.getTime() <= now) throw sessionExpired();
  if (row.rotatedAt && now - row.rotatedAt.getTime() > REUSE_GRACE_MS) {
    await revokeFamily(ctx, row.familyId);
    throw sessionExpired();
  }
  const user = await ctx.store.users.get(row.userId);
  if (!user) throw sessionExpired();
  if (!row.rotatedAt) await ctx.store.refreshTokens.update(row.id, { rotatedAt: new Date(now) });
  return {
    user,
    token: await issueToken(ctx, user, 'access'),
    refreshToken: await newRefreshToken(ctx, user.id, row.familyId),
    expiresIn: ACCESS_TTL_SECONDS,
  };
}

/** Signs this device out. Unknown tokens are ignored, so sign-out never fails. */
export async function endSession(ctx: AppContext, raw: string): Promise<void> {
  const row = await find(ctx, raw);
  if (row) await revokeFamily(ctx, row.familyId);
}
