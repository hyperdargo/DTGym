import type { AppContext } from '../../core/context.js';
import { todaysWorkout, type TodayWorkout } from '../../core/schedule.js';
import type { User } from '../../store/types.js';
import type { ChatMessageIn } from '../provider/openai-client.js';
import { buildCoachContext } from './context.js';
import { detectsExtremeDiet, detectsPainOrInjury, HEALTHCARE_REFERRAL, SAFETY_SYSTEM_RULES } from './safety.js';
import { parseAdjustRequest } from '../../wellness/day-override.js';
import { findPart } from '../../wellness/muscle-parts.js';
import { parseWeekEdit, parseWeeklyRequest } from '../../wellness/weekly-plan.js';
import { parseLogRequest } from '../../wellness/log-workout.js';
import { parseScheduleRequest } from '../../wellness/schedule-change.js';

export type Intent = 'today_workout' | 'week_view' | 'weekly_plan' | 'edit_week' | 'pain' | 'diet_safety' | 'body_adjust' | 'log_workout' | 'adjust_day' | 'part_video' | 'schedule_change' | 'general';

const BODY_ADJUST_PATTERN = /\b(adjust|tune|update|change|adapt|fit|base[d]?)\b.*\b(workouts?|plan|training|routine)\b.*\b(weight|age|height|body|goal|stats)\b|\b(for|to) my (weight|age|height|body|goal)\b/i;

const TODAY_PATTERN = /(what|which).*(train|workout|do|exercise).*(today|now)|today'?s (workout|session|plan)|workout (for )?today/i;

const WEEK_VIEW_PATTERN = /\b(show|see|view|list|what('?s| is)|whats)\b.*\b(week(ly)?|routine|schedule|split|all (the )?days|each day|every day|full plan|whole plan)\b|\bwhat do i do on (each|every|which) day\b|\b(my|the) (weekly )?(routine|schedule|split)\b\??$/i;

const VIDEO_PATTERN = /\b(videos?|demo|tutorial|shorts?|show me|how (do|to|should) (i )?(train|do|hit|work|grow|build))\b/i;

export function classifyIntent(text: string): Intent {
  if (detectsPainOrInjury(text)) return 'pain';
  if (detectsExtremeDiet(text)) return 'diet_safety';
  if (BODY_ADJUST_PATTERN.test(text)) return 'body_adjust';
  if (parseLogRequest(text)) return 'log_workout';
  // A change to the routine ("make Tuesday legs only") vs a one-day swap ("only 3 chest today").
  const edit = parseWeekEdit(text);
  // Dated changes: "I'm sick, make today a rest day and shift the week", "swap Tuesday and Thursday".
  if (!edit?.permanent && parseScheduleRequest(text)) return 'schedule_change';
  if (parseWeeklyRequest(text)) return 'weekly_plan';
  if (WEEK_VIEW_PATTERN.test(text)) return 'week_view';
  const swap = parseAdjustRequest(text);
  if (edit && (edit.permanent || !swap)) return 'edit_week';
  if (swap) return 'adjust_day';
  if (VIDEO_PATTERN.test(text) && findPart(text)) return 'part_video';
  if (TODAY_PATTERN.test(text)) return 'today_workout';
  return 'general';
}

/** Deterministic answer from the assigned weekly schedule — never left to the model. */
export async function describeToday(ctx: AppContext, member: User): Promise<{ text: string; today: TodayWorkout }> {
  const today = await todaysWorkout(ctx, member.id, member.gymId);
  if (!today.planId) return { today, text: "You don't have an assigned plan yet. Ask your trainer to assign one, and I'll guide you through it." };
  if (!today.day) return { today, text: `Today is ${today.dayName}, a rest day in "${today.planName}". Light walking or mobility work is a great option.` };
  const names = new Map((await ctx.store.exercises.find()).map((e) => [e.id, e.name] as const));
  const lines = today.day.exercises.map((e) => {
    const load = e.targetWeightKg ? ` @ ${e.targetWeightKg} kg` : '';
    return `- **${names.get(e.exerciseId) ?? 'Exercise'}** — ${e.sets} × ${e.reps}${load}${e.notes ? ` _(${e.notes})_` : ''}`;
  });
  return {
    today,
    text: `Today is **${today.dayName}** — **${today.day.title}** (${today.day.focus}) from "${today.planName}":\n\n${lines.join('\n')}`,
  };
}

export async function coachPrompt(ctx: AppContext, member: User, history: readonly ChatMessageIn[], question: string): Promise<ChatMessageIn[]> {
  const context = await buildCoachContext(ctx, member, 'chat');
  return [
    {
      role: 'system',
      content: `${SAFETY_SYSTEM_RULES} Answer in concise markdown. When you mention an exercise from the member's plan, use its exact name. The member's full weekly routine, with every day's exercises, sets, reps and target weights, is in weeklySchedule: use it when asked about any day. To record a workout they already did, tell them to say "I did today's workout in <time>, save it" and you will show a Save button. You CAN change their schedule for specific dates: a rest or sick day, postponing a workout and shifting the following days, moving one day's workout to another day, or swapping two days. The app shows these as an Apply card, the member taps Apply or says "yes", and it is saved as their own dated change while the trainer's plan stays the same. Never tell them to change it in settings and never say you can't. If they ask for one of these, ask them to say it in one sentence, e.g. "make today a rest day and shift the rest of my week" or "swap Tuesday and Thursday". Dates and "today" use the member's local date in context.today.date. Member context (JSON): ${JSON.stringify(context)}`,
    },
    ...history.slice(-10),
    { role: 'user', content: question },
  ];
}

export const PAIN_RESPONSE = HEALTHCARE_REFERRAL;

export const SUGGESTED_QUESTIONS = [
  'What should I train today?',
  'I can only do 3 chest and 3 shoulder exercises today',
  'Show me an upper chest video',
  'How did my last workout go?',
  'How can I progress my bench press safely?',
  'Suggest an alternative to an exercise I don’t have equipment for',
  'Summarize my week',
] as const;
