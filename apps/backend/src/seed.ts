import type { AppContext } from './core/context.js';
import { createUser } from './core/users.js';
import { newId } from './lib/crypto.js';
import type { Exercise, Gym, User } from './store/types.js';

export const SEED_EXERCISES: readonly Omit<Exercise, 'id'>[] = [
  { gymId: null, name: 'Bench Press', muscleGroup: 'chest', equipment: 'barbell', instructions: 'Feet planted, shoulder blades retracted, bar to mid-chest.', defaultVideoId: null },
  { gymId: null, name: 'Dumbbell Bench Press', muscleGroup: 'chest', equipment: 'dumbbell', instructions: 'Press dumbbells up and slightly together.', defaultVideoId: null },
  { gymId: null, name: 'Push-up', muscleGroup: 'chest', equipment: 'bodyweight', instructions: 'Body in a straight line, chest to just above the floor.', defaultVideoId: null },
  { gymId: null, name: 'Incline Dumbbell Press', muscleGroup: 'chest', equipment: 'dumbbell', instructions: 'Bench at 30°, press over upper chest.', defaultVideoId: null },
  { gymId: null, name: 'Overhead Press', muscleGroup: 'shoulders', equipment: 'barbell', instructions: 'Brace, press overhead, head through at lockout.', defaultVideoId: null },
  { gymId: null, name: 'Triceps Pushdown', muscleGroup: 'triceps', equipment: 'cable', instructions: 'Elbows pinned, extend fully.', defaultVideoId: null },
  { gymId: null, name: 'Barbell Row', muscleGroup: 'back', equipment: 'barbell', instructions: 'Hinge, flat back, row to lower ribs.', defaultVideoId: null },
  { gymId: null, name: 'Lat Pulldown', muscleGroup: 'back', equipment: 'cable', instructions: 'Pull bar to upper chest, control the return.', defaultVideoId: null },
  { gymId: null, name: 'Pull-up', muscleGroup: 'back', equipment: 'bodyweight', instructions: 'Full hang to chin over bar.', defaultVideoId: null },
  { gymId: null, name: 'Biceps Curl', muscleGroup: 'biceps', equipment: 'dumbbell', instructions: 'Elbows still, full range.', defaultVideoId: null },
  { gymId: null, name: 'Back Squat', muscleGroup: 'legs', equipment: 'barbell', instructions: 'Brace, sit between the hips, knees track toes.', defaultVideoId: null },
  { gymId: null, name: 'Goblet Squat', muscleGroup: 'legs', equipment: 'dumbbell', instructions: 'Hold dumbbell at chest, squat upright.', defaultVideoId: null },
  { gymId: null, name: 'Romanian Deadlift', muscleGroup: 'legs', equipment: 'barbell', instructions: 'Soft knees, hinge until hamstring stretch.', defaultVideoId: null },
  { gymId: null, name: 'Leg Press', muscleGroup: 'legs', equipment: 'machine', instructions: 'Full foot on platform, controlled depth.', defaultVideoId: null },
  { gymId: null, name: 'Treadmill Run', muscleGroup: 'cardio', equipment: 'machine', instructions: 'Easy conversational pace.', defaultVideoId: null },
];

export interface SeedResult {
  readonly gym: Gym;
  readonly admin: User;
  readonly trainer: User;
  readonly member: User;
}

/** Demo data for local development. Passwords come from the caller, never hardcoded defaults in prod. */
export async function seedDemo(ctx: AppContext, password: string): Promise<SeedResult> {
  const gym = await ctx.store.gyms.insert({ id: newId(), name: 'Demo Gym', timezone: 'UTC', aiEnabled: true, createdAt: ctx.now() });
  for (const e of SEED_EXERCISES) await ctx.store.exercises.insert({ ...e, id: newId() });
  const admin = await createUser(ctx, { gymId: gym.id, email: 'admin@demo.gym', password, name: 'Demo Admin', role: 'GYM_ADMIN' });
  const trainer = await createUser(ctx, { gymId: gym.id, email: 'trainer@demo.gym', password, name: 'Demo Trainer', role: 'TRAINER' });
  const member = await createUser(ctx, {
    gymId: gym.id, email: 'member@demo.gym', password, name: 'Demo Member', role: 'MEMBER', trainerId: trainer.id,
    profile: { goals: ['build strength'], experience: 'intermediate', preferredExercises: ['Bench Press'], equipment: ['barbell', 'dumbbell'] },
  });
  const byName = new Map((await ctx.store.exercises.find()).map((e) => [e.name, e.id] as const));
  const ex = (name: string, sets: number, reps: number, kg: number | null) => ({ exerciseId: byName.get(name) as string, sets, reps, targetWeightKg: kg, notes: '' });
  await ctx.store.plans.insert({
    id: newId(), gymId: gym.id, memberId: member.id, trainerId: trainer.id, name: 'Strength Foundations', version: 1, status: 'active',
    trainerNotes: 'Keep 2 reps in reserve on compound lifts.', createdAt: ctx.now(),
    schedule: [
      { dayOfWeek: 1, title: 'Chest & Triceps', focus: 'chest', exercises: [ex('Bench Press', 4, 8, 50), ex('Incline Dumbbell Press', 3, 10, 20), ex('Triceps Pushdown', 3, 12, null)] },
      { dayOfWeek: 2, title: 'Back & Biceps', focus: 'back', exercises: [ex('Barbell Row', 4, 8, 50), ex('Lat Pulldown', 3, 10, 45), ex('Biceps Curl', 3, 12, 10)] },
      { dayOfWeek: 4, title: 'Legs', focus: 'legs', exercises: [ex('Back Squat', 4, 6, 70), ex('Romanian Deadlift', 3, 8, 60), ex('Leg Press', 3, 12, null)] },
      { dayOfWeek: 6, title: 'Cardio & Recovery', focus: 'cardio', exercises: [ex('Treadmill Run', 1, 1, null)] },
    ],
  });
  return { gym, admin, trainer, member };
}
