// Member-owned wellness records: day overrides, hydration, gym visits, body weight, part videos.
import type { PlanExercise } from './types.js';

/**
 * A member-owned replacement for one calendar day's workout. The trainer's plan is never edited:
 * an override only exists once the member confirms it, and removing it restores the plan day.
 */
export interface DayOverride {
  readonly id: string;
  readonly gymId: string;
  readonly memberId: string;
  readonly date: string; // YYYY-MM-DD in the gym timezone
  readonly dayOfWeek: number;
  readonly title: string;
  readonly focus: string;
  readonly exercises: readonly PlanExercise[];
  readonly source: 'ai' | 'member';
  readonly status: 'proposed' | 'active' | 'dismissed';
  readonly request: string; // what the member asked for, for the trainer's context
  readonly createdAt: Date;
}

export interface WaterLog {
  readonly id: string;
  readonly memberId: string;
  readonly date: string; // YYYY-MM-DD in the gym timezone
  readonly ml: number;
  readonly at: Date;
}

export interface WellnessPrefs {
  readonly id: string; // = memberId
  readonly waterGoalMl: number;
  readonly remindersOn: boolean;
  readonly reminderEveryMin: number;
  readonly reminderStart: string; // HH:MM
  readonly reminderEnd: string; // HH:MM
  readonly heightCm: number | null;
  // Body stats are private and opt-in: nothing below is stored or used until bodyConsent is true.
  readonly bodyConsent: boolean;
  readonly bodyConsentAt: string | null;
  readonly birthYear: number | null;
  readonly sex: BodySex | null;
  readonly bodyGoal: BodyGoal | null;
  readonly checkInSnoozedUntil: string | null; // YYYY-MM-DD
  // Food logging is opt-in too: off by default, and turning it off deletes every food entry.
  readonly foodConsent: boolean;
}

export type BodySex = 'female' | 'male' | 'other';
export type BodyGoal = 'strength' | 'muscle' | 'fat_loss' | 'fitness' | 'endurance';

export interface GymVisit {
  readonly id: string;
  readonly gymId: string;
  readonly memberId: string;
  readonly checkInAt: Date;
  readonly checkOutAt: Date | null;
  readonly autoClosed: boolean;
}

export interface BodyLog {
  readonly id: string;
  readonly memberId: string;
  readonly date: string;
  readonly weightKg: number;
  readonly at: Date;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface FoodLog {
  readonly id: string;
  readonly memberId: string;
  readonly date: string; // YYYY-MM-DD in the gym timezone
  readonly meal: MealSlot;
  readonly name: string;
  readonly kcal: number;
  readonly at: Date;
}

/** Trainer-curated or search-found YouTube video for a specific muscle part (e.g. upper chest). */
export interface PartVideo {
  readonly id: string;
  readonly gymId: string | null; // null = platform default
  readonly part: string; // key from MUSCLE_PARTS
  readonly youtubeId: string;
  readonly title: string;
  readonly channelTitle: string;
  readonly source: 'curated' | 'search';
  readonly addedBy: string | null;
  readonly fetchedAt: Date;
}

/** A gym's change to one exercise's how-to poster: edited text and/or its own uploaded image. */
export interface PosterOverride {
  readonly id: string; // `${gymId}:${exerciseId}`
  readonly gymId: string;
  readonly exerciseId: string;
  readonly content: PosterTextOverride;
  readonly imageKey: string | null;
  readonly imageMime: string | null;
  readonly updatedBy: string;
  readonly updatedAt: Date;
}

export interface PosterTextOverride {
  readonly title?: string;
  readonly setup?: readonly string[];
  readonly steps?: readonly string[];
  readonly breathing?: string;
  readonly mistakes?: readonly string[];
  readonly safety?: string;
}
