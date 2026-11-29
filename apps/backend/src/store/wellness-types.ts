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
}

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
