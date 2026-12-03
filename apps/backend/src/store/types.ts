// Domain records. Kept as plain readonly data; services return new objects instead of mutating.

export type Role = 'SUPER_ADMIN' | 'GYM_ADMIN' | 'TRAINER' | 'MEMBER';
export type Experience = 'beginner' | 'intermediate' | 'advanced';
export type Personality = 'calm' | 'upbeat' | 'coach' | 'friendly';
export type Frequency = 'off' | 'low' | 'normal' | 'high';
export type MotivationTrigger = 'morning' | 'preWorkout' | 'duringWorkout' | 'postWorkout' | 'inactivity';

export interface Gym {
  readonly id: string;
  readonly name: string;
  readonly timezone: string;
  readonly aiEnabled: boolean;
  readonly createdAt: Date;
}

export interface MemberProfile {
  readonly goals: readonly string[];
  readonly experience: Experience;
  readonly preferredExercises: readonly string[];
  readonly equipment: readonly string[];
}

export interface AiMemberSettings {
  readonly aiEnabled: boolean;
  readonly consent: {
    readonly useWorkoutData: boolean;
    readonly useProfile: boolean;
    readonly useTrainerNotes: boolean;
    /** Share age, height, weight trend and goal with the AI. Absent on older records = false. */
    readonly useBodyStats?: boolean;
    readonly acceptedNoticeAt: string | null;
  };
  readonly chatHistoryEnabled: boolean;
  /** Let the coach apply small, undoable changes (water, food, check-in) without asking. Absent = ask first. */
  readonly agentAutoApply?: boolean;
  readonly motivation: {
    readonly frequency: Frequency;
    readonly personality: Personality;
    readonly quietHours: { readonly start: string; readonly end: string } | null;
    readonly notifications: Readonly<Record<MotivationTrigger, boolean>>;
  };
}

export interface User {
  readonly id: string;
  readonly gymId: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly name: string;
  readonly role: Role;
  readonly trainerId: string | null;
  readonly profile: MemberProfile;
  readonly aiSettings: AiMemberSettings;
  readonly aiBlocked: boolean;
  readonly createdAt: Date;
}

/**
 * One refresh token of a sign-in (a "family" is one device's chain of rotated tokens). Only the
 * SHA-256 of the token is stored. `rotatedAt` = replaced by a newer token; `revokedAt` = signed out
 * or the password was reset.
 */
export interface RefreshToken {
  readonly id: string;
  readonly userId: string;
  readonly familyId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly rotatedAt: Date | null;
  readonly revokedAt: Date | null;
}

export interface Exercise {
  readonly id: string;
  readonly gymId: string | null;
  readonly name: string;
  readonly muscleGroup: string;
  readonly equipment: string;
  readonly instructions: string;
  readonly defaultVideoId: string | null;
}

export interface PlanExercise {
  readonly exerciseId: string;
  readonly sets: number;
  readonly reps: number;
  readonly targetWeightKg: number | null;
  readonly notes: string;
}

export interface PlanDay {
  readonly dayOfWeek: number; // 0 = Sunday
  readonly title: string;
  readonly focus: string; // chest, back, legs, cardio, recovery, ...
  readonly exercises: readonly PlanExercise[];
}

export interface Plan {
  readonly id: string;
  readonly gymId: string;
  readonly memberId: string;
  readonly trainerId: string | null;
  readonly name: string;
  readonly version: number;
  readonly status: 'active' | 'archived';
  readonly schedule: readonly PlanDay[];
  readonly trainerNotes: string;
  readonly createdAt: Date;
}

export interface LoggedSet {
  readonly exerciseId: string;
  readonly weightKg: number;
  readonly reps: number;
  readonly at: string;
}

export interface WorkoutSession {
  readonly id: string;
  readonly gymId: string;
  readonly memberId: string;
  readonly planId: string | null;
  readonly dayOfWeek: number;
  readonly focus: string;
  readonly startedAt: Date;
  readonly completedAt: Date | null;
  readonly sets: readonly LoggedSet[];
  readonly painReported: boolean;
  readonly notes: string;
}
