// The member's own weekly routine: view all seven days, generate one from setup answers, and save
// a routine they confirmed (from setup or from the coach).
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actorFrom } from '../auth/auth.js';
import type { AppContext } from '../core/context.js';
import { parse } from '../lib/validate.js';
import { logWeight } from '../wellness/body.js';
import { setBodyConsent } from '../wellness/body-stats.js';
import { updateWellnessPrefs } from '../wellness/hydration.js';
import { loadSuggestions } from '../wellness/training-insights.js';
import { statsOverview } from '../wellness/stats-overview.js';
import { saveLoggedWorkout } from '../wellness/log-workout.js';
import { applyOwnPlan, experienceFor, proposeWeek, routineFromAnswers, weekView } from '../wellness/routine-service.js';

const ok = <T>(data: T) => ({ success: true, data });

const planExercise = z.object({
  exerciseId: z.string().max(64), sets: z.number().int().min(1).max(10), reps: z.number().int().min(1).max(50),
  targetWeightKg: z.number().min(0).max(1000).nullable().default(null), notes: z.string().max(300).default(''),
});
const ownPlanSchema = z.object({
  name: z.string().trim().min(1).max(80),
  schedule: z.array(z.object({
    dayOfWeek: z.number().int().min(0).max(6), title: z.string().min(1).max(80), focus: z.string().min(1).max(40),
    exercises: z.array(planExercise).min(1).max(20),
  })).min(1).max(7),
});

const setupSchema = z.object({
  gymDays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  trainingMonths: z.number().int().min(0).max(600),
  goal: z.enum(['strength', 'muscle', 'fat_loss', 'fitness', 'endurance']),
  heightCm: z.number().min(100).max(250).nullable().optional(),
  weightKg: z.number().min(25).max(350).nullable().optional(),
  birthYear: z.number().int().min(1920).max(2015).nullable().optional(),
  sex: z.enum(['female', 'male', 'other']).nullable().optional(),
  /** Height/weight/age are only stored when the member agrees to body tracking. */
  saveBodyStats: z.boolean().default(false),
});

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function registerRoutineRoutes(app: FastifyInstance, ctx: AppContext): void {
  const limited = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };

  app.get('/api/workouts/week', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await weekView(ctx, actor));
  });

  app.get('/api/workouts/suggestions', async (req) => {
    const actor = await actorFrom(ctx, req);
    return ok(await loadSuggestions(ctx, actor));
  });

  app.post('/api/workouts/log-completed', limited, async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      minutes: z.number().int().min(1).max(300).nullable().default(null),
      cardioMinutes: z.number().int().min(1).max(300).nullable().default(null),
      replace: z.boolean().default(false),
      title: z.string().trim().max(80).default('Workout'),
      exercises: z.array(z.object({ exerciseId: z.string().max(64), sets: z.number().int().min(1).max(10), reps: z.number().int().min(1).max(50), weightKg: z.number().min(0).max(1000) })).min(1).max(20),
    }), req.body);
    return ok(await saveLoggedWorkout(ctx, actor, body));
  });

  app.get('/api/stats', async (req) => {
    const actor = await actorFrom(ctx, req);
    const { weeks } = parse(z.object({ weeks: z.coerce.number().int().min(4).max(52).default(12) }), req.query ?? {});
    return ok(await statsOverview(ctx, actor, weeks));
  });

  app.post('/api/me/plan', limited, async (req) => {
    const actor = await actorFrom(ctx, req);
    const body = parse(ownPlanSchema, req.body);
    await applyOwnPlan(ctx, actor, body);
    return ok(await weekView(ctx, actor));
  });

  app.post('/api/me/routine/setup', limited, async (req) => {
    const actor = await actorFrom(ctx, req);
    const a = parse(setupSchema, req.body);
    const user = await ctx.store.users.get(actor.id);
    if (user) await ctx.store.users.update(user.id, { profile: { ...user.profile, experience: experienceFor(a.trainingMonths) } });
    if (a.saveBodyStats) {
      await setBodyConsent(ctx, actor.id, true);
      await updateWellnessPrefs(ctx, actor.id, {
        ...(a.heightCm !== undefined ? { heightCm: a.heightCm } : {}),
        ...(a.birthYear !== undefined ? { birthYear: a.birthYear } : {}),
        ...(a.sex !== undefined ? { sex: a.sex } : {}),
        bodyGoal: a.goal,
      });
      if (a.weightKg) await logWeight(ctx, actor, a.weightKg);
    }
    const age = a.birthYear ? ctx.now().getUTCFullYear() - a.birthYear : null;
    const request = routineFromAnswers({ gymDays: a.gymDays, trainingMonths: a.trainingMonths, goal: a.goal, age });
    const trainDays = request.days.filter((d) => d.groups.length > 0).map((d) => DAY[d.dayOfWeek]);
    const name = `${trainDays.length}-day ${a.goal.replace('_', ' ')} routine`;
    const proposal = await proposeWeek(ctx, actor, request, name);
    const skipped = a.gymDays.length - trainDays.length;
    const note = skipped > 0 ? `\n\n_You're newer to training, so I kept rest days between sessions (${trainDays.join(', ')}). Ask the coach for more days any time._` : '';
    return ok({ ...proposal, text: proposal.text + note });
  });
}
