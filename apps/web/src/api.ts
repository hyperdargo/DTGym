import { createApi } from '@gym/ui-core';

export const api = createApi(import.meta.env.VITE_API_BASE ?? '');

// Response shapes used by the member app (subset of backend records).
export interface PlanExercise { exerciseId: string; sets: number; reps: number; targetWeightKg: number | null; notes: string }
export interface PlanDay { dayOfWeek: number; title: string; focus: string; exercises: PlanExercise[] }
export interface DoneWorkout { sessionId: string; title: string; sets: number; kcal: number; notes: string; exercises: { exerciseId: string; name: string; sets: number; reps: number; weightKg: number }[] }
export interface Today { date: string; dayName: string; planId: string | null; planName: string | null; day: PlanDay | null; done?: DoneWorkout[]; tomorrow?: string | null; override: { id: string; source: 'ai' | 'member'; request: string; planDay: PlanDay | null } | null }
export type GoalKey = 'strength' | 'muscle' | 'fat_loss' | 'endurance' | 'fitness';
export type ExerciseKind = 'compound' | 'isolation' | 'bodyweight' | 'cardio' | 'conditioning' | 'mobility';
export interface Exercise { id: string; name: string; muscleGroup: string; equipment: string; instructions: string; defaultVideoId: string | null; kind?: ExerciseKind; ratings?: Record<GoalKey, number>; parts?: string[] }
export interface LoadSuggestion { exerciseId: string; name: string; sets: number; reps: number; weightKg: number | null; action: 'start' | 'increase' | 'hold' | 'deload' | 'more_reps'; reason: string; last: { weightKg: number; reps: number; date: string } | null; sessionsThisMonth: number; monthChangePct: number | null; today: boolean }
export interface Suggestions { basedOnSessions: number; bodyKg: number; bodyKgMeasured: boolean; suggestions: LoadSuggestion[] }
export interface LoggedSet { exerciseId: string; weightKg: number; reps: number; at: string }
export interface Session { id: string; focus: string; startedAt: string; completedAt: string | null; sets: LoggedSet[] }
export interface Track { id: string; title: string; artist: string; category: string; durationSec: number | null; mimeType: string }
export interface MusicPlaylist { id: string; name: string; category?: string | null; workoutFocus: string | null; shared: boolean; items: ({ source: 'library'; trackId: string } | { source: 'youtube'; playlistRef: string })[] }
export interface YtPlaylist { id: string; youtubePlaylistId: string; title: string; thumbnailUrl: string; status: string; itemsKnown: boolean; items: { youtubeId: string; title: string }[] }
export type Playback =
  | { kind: 'native-stream'; url: string; mimeType: string }
  | { kind: 'youtube-embed'; youtubePlaylistId: string; notice: string };
export interface MusicOffer { offer: boolean; playlist?: MusicPlaylist; remembered?: boolean }
export interface Video { id: string; youtubeId: string; title: string; description: string; channelTitle: string; status: string; thumbnailUrl: string }
/** One date in a coach schedule change (rest day, shift, move or swap). `was` null = it was a rest day. */
export interface ScheduleChange { date: string; dayName: string; rest: boolean; title: string; was: string | null }

/** A change the coach made or proposed through its tools (one row of the coach log). */
export interface AgentActionView {
  id: string; tool: string; summary: string; effect: 'write' | 'destructive';
  status: 'proposed' | 'applied' | 'undone' | 'rejected' | 'failed' | 'expired';
  autoApplied: boolean; canUndo: boolean; error: string | null; createdAt: string; decidedAt: string | null; actorId: string; subjectId: string;
}

export type ChatAction =
  | { type: 'agent_actions'; items: AgentActionView[] }
  | { type: 'day_override'; overrideId: string; date: string; dayName: string; title: string }
  | { type: 'schedule_change'; status: 'proposed' | 'applied' | 'undone'; overrideIds: string[]; changes: ScheduleChange[]; sick: boolean }
  | { type: 'part_videos'; part: { key: string; label: string }; videos: { youtubeId: string; title: string; source: string }[] }
  | { type: 'weekly_plan'; name: string; schedule: PlanDay[]; replacesTrainerPlan: boolean }
  | { type: 'log_workout'; date: string; dayName: string; title: string; minutes: number | null; cardioMinutes?: number | null; replace?: boolean; exercises: { exerciseId: string; name: string; sets: number; reps: number; weightKg: number }[] };

export interface StatTotals { sessions: number; sets: number; volumeKg: number; kcal: number; minutes: number }
export interface StatsOverview {
  range: { weeks: number; from: string; to: string };
  streak: { current: number; best: number };
  activeDays: number;
  totals: StatTotals;
  previous: StatTotals;
  weekly: (StatTotals & { weekStart: string })[];
  days: { date: string; sets: number; minutes: number; active: boolean; restDay: boolean }[];
  muscles: { group: string; sets: number; volumeKg: number }[];
  records: { exerciseId: string; name: string; muscleGroup: string; best: { weightKg: number; reps: number; e1rmKg: number; date: string }; changePct: number | null; sessions: number; trend: { date: string; e1rmKg: number }[] }[];
  weight: { logs: { date: string; weightKg: number }[]; startKg: number | null; latestKg: number | null; changeKg: number | null; rangeChangeKg: number | null; minKg: number | null; maxKg: number | null; heightCm?: number | null; bmi?: { value: number; category: string } | null; recent?: { date: string; weightKg: number }[] } | null;
  achievements?: Achievements;
  bodyKg: number;
  bodyKgMeasured: boolean;
}
export type AchievementTier = 'spark' | 'forge' | 'steel' | 'titan';
export interface Achievements {
  unlocked: number; total: number; points: number; maxPoints: number; rank: string;
  nextRank: { name: string; points: number } | null; nextUp: string | null;
  items: { id: string; tier: AchievementTier; icon: string; name: string; desc: string; value: number; target: number; unlocked: boolean }[];
}
export interface WeekViewDay { dayOfWeek: number; dayName: string; isToday: boolean; title: string | null; focus: string | null; exercises: { exerciseId: string; name: string; sets: number; reps: number; targetWeightKg: number | null }[] }
export interface WeekView { planId: string | null; planName: string | null; selfMade: boolean; days: WeekViewDay[] }
export interface RoutineProposal { name: string; schedule: PlanDay[]; text: string; replacesTrainerPlan: boolean }
export interface ChatReply { threadId: string | null; content: string; intent: string; source: 'recorded' | 'ai' | 'safety'; exerciseRefs: { id: string; name: string }[]; model: { requested: string; served: string | null; fallback: boolean } | null; action?: ChatAction | null }

export interface WellnessPrefs { waterGoalMl: number; remindersOn: boolean; reminderEveryMin: number; reminderStart: string; reminderEnd: string }
export interface WaterDay { date: string; totalMl: number; goalMl: number; percent: number; glasses: number; glassesGoal: number; logs: { id: string; ml: number; at: string }[]; prefs: WellnessPrefs; nextReminderAt: string | null }
export interface VisitSummary {
  active: { id: string; checkInAt: string; elapsedSec: number } | null;
  todayMinutes: number; weekMinutes: number; monthMinutes: number; totalHours: number; visitCount: number;
  streak: { current: number; best: number };
  calendar: { date: string; minutes: number; visited: boolean; restDay: boolean }[];
  recent: { id: string; checkInAt: string; checkOutAt: string | null; minutes: number; autoClosed: boolean }[];
}
export type BodyGoal = 'strength' | 'muscle' | 'fat_loss' | 'fitness' | 'endurance';
export interface BodyProfile { consent: boolean; consentAt: string | null; heightCm: number | null; birthYear: number | null; age: number | null; sex: 'female' | 'male' | 'other' | null; goal: BodyGoal | null }
export interface CheckIn { consent: boolean; due: boolean; notifyNow: boolean; lastDate: string | null; daysSince: number | null; nextDue: string; prompt: string; careNote: string }
export interface BodyAdjustment { override: DayOverride | null; message: string; reasons: string[]; careNotes: string[] }
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export interface FoodEntry { id: string; date: string; meal: MealSlot; name: string; kcal: number; at: string }
export interface CalorieTarget { kcal: number; restingKcal: number; maintenanceKcal: number; adjustment: number; basis: string[] }
export interface FoodDay {
  consent: boolean; date: string; today: string;
  meals: { meal: MealSlot; kcal: number; items: FoodEntry[] }[];
  eatenKcal: number; burned: { kcal: number; workouts: number };
  target: CalorieTarget | null; missing: string[]; targetNote: string | null; remainingKcal: number | null;
  week: { date: string; kcal: number }[]; careNote: string;
}
export interface BodySummary { logs: { id: string; date: string; weightKg: number }[]; latest: { weightKg: number; date: string } | null; changeKg: number | null; heightCm: number | null; bmi: { value: number; category: string } | null; note: string; profile: BodyProfile; trendKgPerWeek: number | null; careNote: string; checkIn: CheckIn; adjustment?: BodyAdjustment | null }
export interface DayOverride { id: string; date: string; dayOfWeek: number; title: string; focus: string; exercises: PlanExercise[]; status: 'proposed' | 'active' | 'dismissed'; request: string }
export interface PartVideos { part: { key: string; label: string }; videos: { youtubeId: string; title: string; channelTitle: string; source: string }[]; searchEnabled: boolean }
