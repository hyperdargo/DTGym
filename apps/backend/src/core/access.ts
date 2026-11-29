import { forbidden, notFound } from '../lib/errors.js';
import type { Role, User } from '../store/types.js';
import type { AppContext } from './context.js';

export interface Actor {
  readonly id: string;
  readonly gymId: string;
  readonly role: Role;
}

export const isStaff = (actor: Actor) => actor.role !== 'MEMBER';
export const isAdmin = (actor: Actor) => actor.role === 'GYM_ADMIN' || actor.role === 'SUPER_ADMIN';

/** Member data access: self, the assigned trainer, gym admins of that gym, super admins. */
export function canAccessMember(actor: Actor, member: User): boolean {
  if (actor.role === 'SUPER_ADMIN') return true;
  if (actor.gymId !== member.gymId) return false;
  if (actor.id === member.id) return true;
  if (actor.role === 'GYM_ADMIN') return true;
  return actor.role === 'TRAINER' && member.trainerId === actor.id;
}

export async function loadAccessibleMember(ctx: AppContext, actor: Actor, memberId: string): Promise<User> {
  const member = await ctx.store.users.get(memberId);
  // Staff can train too: they may manage their own plan and data like a member.
  if (!member || (member.role !== 'MEMBER' && member.id !== actor.id)) throw notFound('Member');
  if (!canAccessMember(actor, member)) throw forbidden();
  return member;
}

export function requireRole(actor: Actor, roles: readonly Role[]): void {
  if (!roles.includes(actor.role)) throw forbidden();
}

/** Gym scope for staff actions; super admins may target any gym. */
export function assertSameGym(actor: Actor, gymId: string): void {
  if (actor.role !== 'SUPER_ADMIN' && actor.gymId !== gymId) throw forbidden();
}
