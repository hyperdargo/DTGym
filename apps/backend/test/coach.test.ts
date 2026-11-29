import { describe, expect, it } from 'vitest';
import { classifyIntent } from '../src/ai/coach/coach.js';
import { buildCoachContext } from '../src/ai/coach/context.js';
import { generateMotivation, inQuietHours } from '../src/ai/coach/motivation.js';
import { buildProgress } from '../src/ai/coach/progress.js';
import { decideRecommendation, generateRecommendations, proposeAlternative } from '../src/ai/coach/recommendations.js';
import { isSafeMotivation } from '../src/ai/coach/safety.js';
import { estimateOneRepMax, nextTarget } from '../src/ai/coach/stats.js';
import { completeWorkout, logSet, startWorkout } from '../src/core/workouts.js';
import type { AppContext } from '../src/core/context.js';
import type { User } from '../src/store/types.js';
import { exerciseId, seeded } from './helpers.js';
import { logWeight } from '../src/wellness/body.js';
import { updateWellnessPrefs } from '../src/wellness/hydration.js';

async function doWorkout(ctx: AppContext, member: User, sets: [string, number, number][], pain = false) {
  const session = await startWorkout(ctx, member);
  for (const [name, kg, reps] of sets) await logSet(ctx, member, session.id, { exerciseId: await exerciseId(ctx, name), weightKg: kg, reps });
  return completeWorkout(ctx, member, session.id, { painReported: pain, notes: '' });
}

describe('intent + safety', () => {
  it('classifies today/pain/general questions', () => {
    expect(classifyIntent('What should I train today?')).toBe('today_workout');
    expect(classifyIntent("today's workout please")).toBe('today_workout');
    expect(classifyIntent('My shoulder hurts when I bench')).toBe('pain');
    expect(classifyIntent('How much protein do I need?')).toBe('general');
  });

  it('blocks guilt, insults and unhealthy pressure', () => {
    expect(isSafeMotivation('Great job today!')).toBe(true);
    for (const bad of ["Don't be lazy", 'No excuses!', 'push through the pain', 'You should feel ashamed', 'Skip meals to cut faster', '']) {
      expect(isSafeMotivation(bad)).toBe(false);
    }
  });

  it('progressive overload rule matches the spec example (50 kg × 8 → 55)', () => {
    expect(nextTarget({ weightKg: 50, reps: 8 }, 8)).toMatchObject({ weightKg: 55, reps: 8 });
    expect(nextTarget({ weightKg: 20, reps: 10 }, 10)).toMatchObject({ weightKg: 22.5 });
    expect(nextTarget({ weightKg: 50, reps: 6 }, 8)).toMatchObject({ weightKg: 50, reps: 7 });
    expect(estimateOneRepMax(100, 1)).toBe(100);
    expect(estimateOneRepMax(50, 8)).toBe(63.3);
  });

  it('pain questions get a healthcare referral, never AI training advice', async () => {
    const { ctx, member, fake } = await seeded();
    const { sendMessage } = await import('../src/ai/coach/chat.js');
    const reply = await sendMessage(ctx, member, null, 'I have sharp knee pain, should I still squat?');
    expect(reply.source).toBe('safety');
    expect(reply.content).toMatch(/doctor or physiotherapist/);
    expect(fake.calls).toHaveLength(0);
  });
});

describe('context minimisation and consent', () => {
  it('omits workout history, profile and trainer notes without consent and never sends identity', async () => {
    const { ctx, member } = await seeded();
    const noConsent = await ctx.store.users.update(member.id, { aiSettings: { ...member.aiSettings, consent: { useWorkoutData: false, useProfile: false, useTrainerNotes: false, acceptedNoticeAt: null } } });
    const context = await buildCoachContext(ctx, noConsent, 'chat');
    expect(context).not.toHaveProperty('recentSessions');
    expect(context).not.toHaveProperty('profile');
    expect(context).not.toHaveProperty('trainerInstructions');
    const all = JSON.stringify(await buildCoachContext(ctx, member, 'chat'));
    expect(all).not.toContain(member.email);
    expect(all).not.toContain(member.name);
    expect(all).not.toContain(member.id);
    expect(all).toContain('Keep 2 reps in reserve');
  });

  it('sends body stats only with both opt-ins, minimal fields, and never sex or for motivation', async () => {
    const { ctx, member } = await seeded();
    await updateWellnessPrefs(ctx, member.id, { bodyConsent: true, heightCm: 175, birthYear: 1990, sex: 'female', bodyGoal: 'muscle' });
    await logWeight(ctx, member, 70);
    expect(await buildCoachContext(ctx, member, 'chat')).not.toHaveProperty('body');
    const opted = await ctx.store.users.update(member.id, { aiSettings: { ...member.aiSettings, consent: { ...member.aiSettings.consent, useBodyStats: true } } });
    const context = await buildCoachContext(ctx, opted, 'chat');
    expect(context.body).toMatchObject({ goal: 'Build muscle', heightCm: 175, latestWeightKg: 70 });
    expect(JSON.stringify(context)).not.toContain('female');
    expect(await buildCoachContext(ctx, opted, 'motivation')).not.toHaveProperty('body');
  });
});

describe('body-aware intents', () => {
  it('routes crash-diet requests to a referral and body tuning to the deterministic proposal', () => {
    expect(classifyIntent('how do I lose 10 kg in 2 weeks')).toBe('diet_safety');
    expect(classifyIntent('should I skip meals to cut faster')).toBe('diet_safety');
    expect(classifyIntent('can I eat only 800 calories a day')).toBe('diet_safety');
    expect(classifyIntent('adjust my workout for my weight and age')).toBe('body_adjust');
    expect(classifyIntent('tune my plan to my goal')).toBe('body_adjust');
    expect(classifyIntent('what should I eat after training')).toBe('general');
  });
});

describe('motivation engine', () => {
  it('pre-workout message cites the last top set and the next target', async () => {
    const { ctx, member, fake, clock } = await seeded();
    await doWorkout(ctx, member, [['Bench Press', 50, 8]]);
    clock.now = new Date('2026-12-07T08:00:00Z');
    fake.behaviour = {}; // force the template so the text is deterministic
    const out = await generateMotivation(ctx, member, { trigger: 'preWorkout' });
    expect(out.delivered && out.message.text).toContain('Last time on Bench Press: 50 kg × 8. Today, aim for 55 kg × 8');
  });

  it('respects quiet hours, frequency caps, per-trigger toggles and "off"', async () => {
    const { ctx, member, clock } = await seeded();
    clock.now = new Date('2026-11-30T23:30:00Z');
    expect(await generateMotivation(ctx, member, { trigger: 'morning' })).toEqual({ delivered: false, reason: 'quiet_hours' });
    clock.now = new Date('2026-11-30T09:00:00Z');
    const low = await ctx.store.users.update(member.id, { aiSettings: { ...member.aiSettings, motivation: { ...member.aiSettings.motivation, frequency: 'low' } } });
    expect((await generateMotivation(ctx, low, { trigger: 'morning' })).delivered).toBe(true);
    expect(await generateMotivation(ctx, low, { trigger: 'inactivity' })).toEqual({ delivered: false, reason: 'daily_cap' });
    expect((await generateMotivation(ctx, low, { trigger: 'duringWorkout', progress: { setsDone: 3, setsPlanned: 10 } })).delivered).toBe(true);
    const muted = await ctx.store.users.update(member.id, { aiSettings: { ...low.aiSettings, motivation: { ...low.aiSettings.motivation, notifications: { ...low.aiSettings.motivation.notifications, morning: false } } } });
    expect(await generateMotivation(ctx, muted, { trigger: 'morning' })).toEqual({ delivered: false, reason: 'trigger_off' });
    const off = await ctx.store.users.update(member.id, { aiSettings: { ...low.aiSettings, motivation: { ...low.aiSettings.motivation, frequency: 'off' } } });
    expect(await generateMotivation(ctx, off, { trigger: 'morning' })).toEqual({ delivered: false, reason: 'disabled' });
  });

  it('discards unsafe AI output and uses the reviewed template', async () => {
    const { ctx, member, fake } = await seeded();
    fake.behaviour.Hermes = () => 'No excuses, stop being lazy!';
    const out = await generateMotivation(ctx, member, { trigger: 'duringWorkout', progress: { setsDone: 2, setsPlanned: 8 } });
    expect(out.delivered && out.message).toMatchObject({ source: 'template' });
    expect(out.delivered && out.message.text).toContain('2 of 8 sets done.');
  });

  it('quiet hours wrap around midnight', () => {
    const q = { start: '22:00', end: '07:00' };
    expect(inQuietHours(23 * 60, q)).toBe(true);
    expect(inQuietHours(6 * 60, q)).toBe(true);
    expect(inQuietHours(12 * 60, q)).toBe(false);
    expect(inQuietHours(13 * 60, { start: '12:00', end: '14:00' })).toBe(true);
    expect(inQuietHours(0, null)).toBe(false);
  });
});

describe('recommendations never auto-overwrite plans', () => {
  it('creates pending proposals; the plan only changes after approval (as a new version)', async () => {
    const { ctx, member, trainer } = await seeded();
    await doWorkout(ctx, member, [['Bench Press', 50, 8]]);
    const before = await ctx.store.plans.findOne({ memberId: member.id, status: 'active' });
    const recs = await generateRecommendations(ctx, member);
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({ kind: 'progressive_overload', status: 'pending', title: 'Bench Press: 50 → 55 kg' });
    expect((await ctx.store.plans.findOne({ memberId: member.id, status: 'active' }))?.id).toBe(before?.id);
    expect(await generateRecommendations(ctx, member)).toHaveLength(0); // no duplicates

    const decided = await decideRecommendation(ctx, trainer, recs[0]!.id, true);
    const after = await ctx.store.plans.findOne({ memberId: member.id, status: 'active' });
    expect(decided.appliedPlanId).toBe(after?.id);
    expect(after?.version).toBe(2);
    expect(after?.schedule[0]?.exercises[0]?.targetWeightKg).toBe(55);
    expect((await ctx.store.plans.get(before!.id))?.status).toBe('archived');
    await expect(decideRecommendation(ctx, member, recs[0]!.id, true)).rejects.toThrow(/already decided/);
  });

  it('only the member, their trainer or gym admins may decide', async () => {
    const { ctx, member } = await seeded();
    await doWorkout(ctx, member, [['Bench Press', 50, 8]]);
    const [rec] = await generateRecommendations(ctx, member);
    const stranger = { id: 'someone', gymId: member.gymId, role: 'TRAINER' as const };
    await expect(decideRecommendation(ctx, stranger, rec!.id, true)).rejects.toThrow(/access/);
    expect((await decideRecommendation(ctx, member, rec!.id, false)).status).toBe('rejected');
  });

  it('suggests recovery and no load increases after reported pain', async () => {
    const { ctx, member } = await seeded();
    await doWorkout(ctx, member, [['Bench Press', 50, 8]], true);
    const recs = await generateRecommendations(ctx, member);
    expect(recs.map((r) => r.kind)).toEqual(['recovery']);
    expect(recs[0]?.rationale).toMatch(/healthcare|doctor/);
  });

  it('proposes an equipment-aware alternative for the same muscle group', async () => {
    const { ctx, member } = await seeded();
    const rec = await proposeAlternative(ctx, member, 1, await exerciseId(ctx, 'Bench Press'), 'bench is busy');
    expect(rec.kind).toBe('exercise_swap');
    expect(rec.title).toMatch(/Swap Bench Press for (Dumbbell Bench Press|Incline Dumbbell Press)/);
  });
});

describe('progress analysis', () => {
  it('separates recorded numbers from estimates and labels AI text', async () => {
    const { ctx, member, clock } = await seeded();
    await doWorkout(ctx, member, [['Bench Press', 50, 8], ['Barbell Row', 40, 8]]);
    clock.now = new Date('2026-12-03T09:00:00Z');
    await doWorkout(ctx, member, [['Bench Press', 55, 8]]);
    const report = await buildProgress(ctx, member, 'week', true);
    expect(report.recorded).toMatchObject({ sessions: 2, plannedSessions: 4, consistencyPct: 50, totalSets: 3 });
    expect(report.recorded.bestSets).toContainEqual({ exercise: 'Bench Press', weightKg: 55, reps: 8 });
    expect(report.estimates.oneRepMaxKg[0]).toMatchObject({ exercise: 'Bench Press', first: 63.3, latest: 69.7 });
    expect(report.estimates.pushPullRatio).toBeCloseTo((400 + 440) / 320, 2);
    expect(report.estimates.imbalanceNote).toMatch(/Pushing volume/);
    expect(report.ai?.label).toBe('AI estimate');
    expect((await buildProgress(ctx, member, 'month', false)).ai).toBeNull();
  });
});
