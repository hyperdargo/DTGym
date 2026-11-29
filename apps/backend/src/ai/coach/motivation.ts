import type { AppContext } from '../../core/context.js';
import { completedSessions, memberTimezone, minutesIn, todaysWorkout } from '../../core/schedule.js';
import { newId } from '../../lib/crypto.js';
import type { MotivationMessage } from '../../store/ai-types.js';
import type { Frequency, MotivationTrigger, Personality, User } from '../../store/types.js';
import { complete } from '../provider/gateway.js';
import { buildCoachContext } from './context.js';
import { isSafeMotivation, SAFETY_SYSTEM_RULES } from './safety.js';
import { lastTopSet, nextTarget } from './stats.js';

export const DAILY_CAP: Readonly<Record<Frequency, number>> = { off: 0, low: 1, normal: 3, high: 5 };

// Pre-written, reviewed copy. Used when AI is off/unavailable or AI output fails the safety filter.
const TEMPLATES: Readonly<Record<MotivationTrigger, Readonly<Record<Personality, string>>>> = {
  morning: {
    calm: 'Good morning. {workout} is on the plan today — whenever you are ready.',
    upbeat: 'Morning! {workout} today — let’s make it a good one!',
    coach: 'Today: {workout}. Warm up well and own your first set.',
    friendly: 'Hey, good morning! {workout} is waiting for you today.',
  },
  preWorkout: {
    calm: '{target}Take your time warming up.',
    upbeat: '{target}You’ve got this!',
    coach: '{target}Controlled reps, full range.',
    friendly: '{target}Have a great session!',
  },
  duringWorkout: {
    calm: '{progress} Breathe, then go again when ready.',
    upbeat: '{progress} Great rhythm — keep it going!',
    coach: '{progress} Stay tight on the next set.',
    friendly: '{progress} Nice work so far!',
  },
  postWorkout: {
    calm: 'Session complete. {summary} Rest well.',
    upbeat: 'Done! {summary} Awesome effort!',
    coach: 'Workout logged. {summary} Recover and come back stronger.',
    friendly: 'You did it! {summary} Enjoy the rest of your day.',
  },
  inactivity: {
    calm: 'It’s been a little while. Whenever it suits you, even a short session counts.',
    upbeat: 'We miss you at the gym! A quick 20-minute session is a great way back.',
    coach: 'Ready to get back to it? Start light — the habit matters more than the weight.',
    friendly: 'Hope you’re doing well! Your plan is here whenever you want to pick it back up.',
  },
};

export function inQuietHours(minutes: number, quiet: { start: string; end: string } | null): boolean {
  if (!quiet) return false;
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const start = toMin(quiet.start);
  const end = toMin(quiet.end);
  return start <= end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export interface MotivationInput {
  readonly trigger: MotivationTrigger;
  readonly progress?: { readonly setsDone: number; readonly setsPlanned: number };
  readonly summary?: string;
  readonly force?: boolean; // in-app request (not a push); bypasses daily cap, never quiet hours for pushes
}

export type MotivationOutcome =
  | { readonly delivered: true; readonly message: MotivationMessage }
  | { readonly delivered: false; readonly reason: 'disabled' | 'trigger_off' | 'quiet_hours' | 'daily_cap' };

async function templateFacts(ctx: AppContext, member: User, input: MotivationInput) {
  const today = await todaysWorkout(ctx, member.id, member.gymId);
  const workout = today.day ? today.day.title : 'A rest day';
  let target = '';
  if (input.trigger === 'preWorkout' && today.day && member.aiSettings.consent.useWorkoutData) {
    const sessions = await completedSessions(ctx, member.id);
    const main = today.day.exercises[0];
    const last = main ? lastTopSet(sessions, main.exerciseId) : null;
    if (main && last) {
      const name = (await ctx.store.exercises.get(main.exerciseId))?.name ?? 'your first lift';
      const t = nextTarget(last, main.reps);
      target = `Last time on ${name}: ${last.weightKg} kg × ${last.reps}. Today, aim for ${t.weightKg} kg × ${t.reps} if it feels right. `;
    }
  }
  const progress = input.progress ? `${input.progress.setsDone} of ${input.progress.setsPlanned} sets done.` : '';
  return { workout, target, progress, summary: input.summary ?? '' };
}

const fill = (template: string, facts: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => facts[key] ?? '').replace(/\s+/g, ' ').trim();

export async function generateMotivation(ctx: AppContext, member: User, input: MotivationInput): Promise<MotivationOutcome> {
  const settings = member.aiSettings.motivation;
  if (settings.frequency === 'off') return { delivered: false, reason: 'disabled' };
  if (!settings.notifications[input.trigger]) return { delivered: false, reason: 'trigger_off' };
  const tz = await memberTimezone(ctx, member.gymId);
  const isPush = !input.force && input.trigger !== 'duringWorkout' && input.trigger !== 'postWorkout';
  if (isPush && inQuietHours(minutesIn(ctx.now(), tz), settings.quietHours)) return { delivered: false, reason: 'quiet_hours' };
  if (isPush) {
    const since = ctx.now().getTime() - 24 * 3600 * 1000;
    const sent = (await ctx.store.motivation.find({ memberId: member.id })).filter((m) => m.at.getTime() >= since && ['morning', 'preWorkout', 'inactivity'].includes(m.trigger));
    if (sent.length >= DAILY_CAP[settings.frequency]) return { delivered: false, reason: 'daily_cap' };
  }

  const facts = await templateFacts(ctx, member, input);
  const fallback = fill(TEMPLATES[input.trigger][settings.personality], facts);
  let text = fallback;
  let source: 'ai' | 'template' = 'template';
  if (member.aiSettings.aiEnabled && !member.aiBlocked) {
    try {
      const context = await buildCoachContext(ctx, member, 'motivation');
      const res = await complete(ctx, {
        gymId: member.gymId,
        memberId: member.id,
        feature: `motivation.${input.trigger}`,
        maxTokens: 400,
        messages: [
          { role: 'system', content: `${SAFETY_SYSTEM_RULES} Write ONE short ${settings.personality} motivational message (max 2 sentences) for the "${input.trigger}" moment. Keep any numbers exactly as given in the facts.` },
          { role: 'user', content: JSON.stringify({ facts, context }) },
        ],
      });
      if (isSafeMotivation(res.text)) {
        text = res.text.trim();
        source = 'ai';
      }
    } catch {
      // AI unavailable or limited: the reviewed template is used instead.
    }
  }
  const message = await ctx.store.motivation.insert({ id: newId(), memberId: member.id, trigger: input.trigger, text, source, at: ctx.now() });
  return { delivered: true, message };
}

/** Members whose last completed workout is older than `days`. Used by the inactivity job. */
export async function inactiveMembers(ctx: AppContext, days: number): Promise<User[]> {
  const cutoff = ctx.now().getTime() - days * 24 * 3600 * 1000;
  const members = (await ctx.store.users.find({ role: 'MEMBER' })).filter((m) => m.aiSettings.motivation.notifications.inactivity);
  const result: User[] = [];
  for (const member of members) {
    const last = (await completedSessions(ctx, member.id))[0];
    if (last && (last.completedAt as Date).getTime() < cutoff) result.push(member);
  }
  return result;
}
