import type { AppContext } from './context.js';
import { hashPassword, newId } from '../lib/crypto.js';
import { conflict } from '../lib/errors.js';
import type { AiMemberSettings, MemberProfile, Role, User } from '../store/types.js';

export const DEFAULT_AI_SETTINGS: AiMemberSettings = {
  aiEnabled: true,
  // Privacy by default: nothing personal is shared with the AI until the member opts in.
  consent: { useWorkoutData: false, useProfile: false, useTrainerNotes: false, useBodyStats: false, acceptedNoticeAt: null },
  chatHistoryEnabled: true,
  motivation: {
    frequency: 'normal',
    personality: 'friendly',
    quietHours: { start: '22:00', end: '07:00' },
    notifications: { morning: true, preWorkout: true, duringWorkout: true, postWorkout: true, inactivity: true },
  },
};

export const DEFAULT_PROFILE: MemberProfile = { goals: [], experience: 'beginner', preferredExercises: [], equipment: [] };

export interface NewUser {
  readonly gymId: string;
  readonly email: string;
  readonly password: string;
  readonly name: string;
  readonly role: Role;
  readonly trainerId?: string | null;
  readonly profile?: MemberProfile;
}

export async function createUser(ctx: AppContext, input: NewUser): Promise<User> {
  const email = input.email.trim().toLowerCase();
  if (await ctx.store.users.findOne({ email })) throw conflict('An account with that email already exists.');
  return ctx.store.users.insert({
    id: newId(),
    gymId: input.gymId,
    email,
    passwordHash: await hashPassword(input.password),
    name: input.name,
    role: input.role,
    trainerId: input.trainerId ?? null,
    profile: input.profile ?? DEFAULT_PROFILE,
    aiSettings: DEFAULT_AI_SETTINGS,
    aiBlocked: false,
    createdAt: ctx.now(),
  });
}

/** Public user shape — never includes the password hash. */
export function publicUser(user: User) {
  const { passwordHash: _omit, ...rest } = user;
  return rest;
}
