// Muscle parts the coach and video library understand, plus catalog additions they rely on.
import type { AppContext } from '../core/context.js';
import { newId } from '../lib/crypto.js';
import type { Exercise } from '../store/types.js';
import { exerciseInfo, LIBRARY_ADDITIONS } from './exercise-library.js';

export interface MusclePart {
  readonly key: string;
  readonly label: string;
  readonly group: string; // Exercise.muscleGroup
  readonly aliases: readonly string[];
  readonly query: string; // YouTube search query (backend only)
}

export const MUSCLE_PARTS: readonly MusclePart[] = [
  { key: 'upper-chest', label: 'Upper chest', group: 'chest', aliases: ['upper chest', 'upper pecs', 'clavicular'], query: 'upper chest exercise proper form' },
  { key: 'mid-chest', label: 'Middle chest', group: 'chest', aliases: ['middle chest', 'mid chest', 'chest'], query: 'chest press proper form' },
  { key: 'lower-chest', label: 'Lower chest', group: 'chest', aliases: ['lower chest', 'lower pecs'], query: 'lower chest exercise proper form' },
  { key: 'front-delts', label: 'Front shoulders', group: 'shoulders', aliases: ['front delts', 'front shoulder', 'anterior delt'], query: 'front delt raise proper form' },
  { key: 'side-delts', label: 'Side shoulders', group: 'shoulders', aliases: ['side delts', 'lateral delts', 'side shoulder', 'shoulders', 'shoulder', 'delts'], query: 'lateral raise proper form' },
  { key: 'rear-delts', label: 'Rear shoulders', group: 'shoulders', aliases: ['rear delts', 'rear shoulder', 'posterior delt'], query: 'rear delt fly proper form' },
  { key: 'lats', label: 'Lats', group: 'back', aliases: ['lats', 'lat', 'back width'], query: 'lat pulldown proper form' },
  { key: 'upper-back', label: 'Upper back', group: 'back', aliases: ['upper back', 'traps', 'rhomboids', 'back'], query: 'barbell row proper form' },
  { key: 'lower-back', label: 'Lower back', group: 'back', aliases: ['lower back', 'erectors'], query: 'back extension proper form' },
  { key: 'biceps', label: 'Biceps', group: 'biceps', aliases: ['biceps', 'bicep', 'arms'], query: 'biceps curl proper form' },
  { key: 'triceps', label: 'Triceps', group: 'triceps', aliases: ['triceps', 'tricep'], query: 'triceps pushdown proper form' },
  { key: 'quads', label: 'Quads', group: 'legs', aliases: ['quads', 'quadriceps', 'legs', 'leg', 'thighs'], query: 'squat proper form' },
  { key: 'hamstrings', label: 'Hamstrings', group: 'legs', aliases: ['hamstrings', 'hamstring', 'hams'], query: 'romanian deadlift proper form' },
  { key: 'glutes', label: 'Glutes', group: 'legs', aliases: ['glutes', 'glute', 'butt'], query: 'hip thrust proper form' },
  { key: 'calves', label: 'Calves', group: 'legs', aliases: ['calves', 'calf'], query: 'calf raise proper form' },
  { key: 'abs', label: 'Abs', group: 'core', aliases: ['abs', 'core', 'stomach', 'six pack'], query: 'core exercise proper form' },
  { key: 'cardio', label: 'Cardio', group: 'cardio', aliases: ['cardio', 'running', 'conditioning'], query: 'treadmill running form' },
];

/** Longest alias first, so "upper chest" wins over "chest". */
const ALIAS_INDEX = MUSCLE_PARTS.flatMap((p) => p.aliases.map((alias) => ({ alias, part: p }))).sort((a, b) => b.alias.length - a.alias.length);

export function findPart(text: string): MusclePart | null {
  const lower = ` ${text.toLowerCase().replace(/[^a-z\s-]/g, ' ')} `;
  return ALIAS_INDEX.find(({ alias }) => lower.includes(` ${alias} `))?.part ?? null;
}

export const partByKey = (key: string) => MUSCLE_PARTS.find((p) => p.key === key) ?? null;

/** Which parts each catalog exercise trains (name → part keys). */
export const EXERCISE_PARTS: Readonly<Record<string, readonly string[]>> = {
  'Bench Press': ['mid-chest'], 'Dumbbell Bench Press': ['mid-chest'], 'Push-up': ['mid-chest'],
  'Incline Dumbbell Press': ['upper-chest'], 'Low-to-High Cable Fly': ['upper-chest'], 'Incline Barbell Press': ['upper-chest'],
  'Cable Fly': ['mid-chest'], 'Chest Dip': ['lower-chest'], 'Decline Push-up': ['upper-chest'],
  'Overhead Press': ['front-delts'], 'Front Raise': ['front-delts'], 'Arnold Press': ['front-delts', 'side-delts'],
  'Lateral Raise': ['side-delts'], 'Rear Delt Fly': ['rear-delts'], 'Face Pull': ['rear-delts', 'upper-back'],
  'Barbell Row': ['upper-back'], 'Lat Pulldown': ['lats'], 'Pull-up': ['lats'], 'Back Extension': ['lower-back'],
  'Biceps Curl': ['biceps'], 'Hammer Curl': ['biceps'], 'Triceps Pushdown': ['triceps'], 'Skull Crusher': ['triceps'],
  'Back Squat': ['quads'], 'Goblet Squat': ['quads'], 'Leg Press': ['quads'], 'Walking Lunge': ['quads', 'glutes'],
  'Romanian Deadlift': ['hamstrings'], 'Leg Curl': ['hamstrings'], 'Hip Thrust': ['glutes'], 'Calf Raise': ['calves'],
  'Plank': ['abs'], 'Hanging Leg Raise': ['abs'], 'Treadmill Run': ['cardio'],
};

export const CATALOG_ADDITIONS: readonly Omit<Exercise, 'id'>[] = [
  { gymId: null, name: 'Incline Barbell Press', muscleGroup: 'chest', equipment: 'barbell', instructions: 'Bench at 30°, lower the bar to the upper chest, press back over the shoulders.', defaultVideoId: null },
  { gymId: null, name: 'Low-to-High Cable Fly', muscleGroup: 'chest', equipment: 'cable', instructions: 'Handles low, sweep up and in to eye level with soft elbows.', defaultVideoId: null },
  { gymId: null, name: 'Cable Fly', muscleGroup: 'chest', equipment: 'cable', instructions: 'Hug a wide arc, squeeze the chest, control the return.', defaultVideoId: null },
  { gymId: null, name: 'Chest Dip', muscleGroup: 'chest', equipment: 'bodyweight', instructions: 'Lean forward slightly, lower until a stretch in the chest, press up.', defaultVideoId: null },
  { gymId: null, name: 'Decline Push-up', muscleGroup: 'chest', equipment: 'bodyweight', instructions: 'Feet on a bench, body straight, chest to just above the floor.', defaultVideoId: null },
  { gymId: null, name: 'Lateral Raise', muscleGroup: 'shoulders', equipment: 'dumbbell', instructions: 'Raise to shoulder height leading with the elbows, no swinging.', defaultVideoId: null },
  { gymId: null, name: 'Front Raise', muscleGroup: 'shoulders', equipment: 'dumbbell', instructions: 'Raise to eye level with straight arms, lower slowly.', defaultVideoId: null },
  { gymId: null, name: 'Rear Delt Fly', muscleGroup: 'shoulders', equipment: 'dumbbell', instructions: 'Hinge forward, open the arms wide, squeeze the rear shoulders.', defaultVideoId: null },
  { gymId: null, name: 'Arnold Press', muscleGroup: 'shoulders', equipment: 'dumbbell', instructions: 'Start palms in, rotate as you press overhead.', defaultVideoId: null },
  { gymId: null, name: 'Face Pull', muscleGroup: 'shoulders', equipment: 'cable', instructions: 'Rope to the face, elbows high, pull the ends apart.', defaultVideoId: null },
  { gymId: null, name: 'Back Extension', muscleGroup: 'back', equipment: 'machine', instructions: 'Hinge at the hips, rise to a straight line, do not hyperextend.', defaultVideoId: null },
  { gymId: null, name: 'Hammer Curl', muscleGroup: 'biceps', equipment: 'dumbbell', instructions: 'Neutral grip, elbows still, full range.', defaultVideoId: null },
  { gymId: null, name: 'Skull Crusher', muscleGroup: 'triceps', equipment: 'barbell', instructions: 'Lower the bar toward the forehead, elbows fixed, extend.', defaultVideoId: null },
  { gymId: null, name: 'Walking Lunge', muscleGroup: 'legs', equipment: 'dumbbell', instructions: 'Long stride, back knee toward the floor, drive through the front heel.', defaultVideoId: null },
  { gymId: null, name: 'Leg Curl', muscleGroup: 'legs', equipment: 'machine', instructions: 'Curl the pad toward the glutes, slow on the way back.', defaultVideoId: null },
  { gymId: null, name: 'Hip Thrust', muscleGroup: 'legs', equipment: 'barbell', instructions: 'Upper back on a bench, drive hips up, squeeze the glutes at the top.', defaultVideoId: null },
  { gymId: null, name: 'Calf Raise', muscleGroup: 'legs', equipment: 'machine', instructions: 'Full stretch at the bottom, pause at the top.', defaultVideoId: null },
  { gymId: null, name: 'Plank', muscleGroup: 'core', equipment: 'bodyweight', instructions: 'Forearms down, body straight, brace and breathe.', defaultVideoId: null },
  { gymId: null, name: 'Hanging Leg Raise', muscleGroup: 'core', equipment: 'bodyweight', instructions: 'Hang still, raise the legs with control, no swinging.', defaultVideoId: null },
];

/** Adds missing platform exercises by name. Safe to run on every start. */
export async function ensureCatalog(ctx: AppContext): Promise<number> {
  const existing = new Set((await ctx.store.exercises.find({ gymId: null })).map((e) => e.name));
  const missing = [...CATALOG_ADDITIONS, ...LIBRARY_ADDITIONS].filter((e) => !existing.has(e.name));
  for (const e of missing) await ctx.store.exercises.insert({ ...e, id: newId() });
  return missing.length;
}

export function partsOf(exercise: Pick<Exercise, 'name' | 'muscleGroup'>): readonly string[] {
  const known = EXERCISE_PARTS[exercise.name] ?? exerciseInfo({ ...exercise, equipment: '' }).parts.filter((k) => partByKey(k));
  if (known.length > 0) return known;
  return MUSCLE_PARTS.filter((p) => p.group === exercise.muscleGroup).map((p) => p.key).slice(0, 1);
}
