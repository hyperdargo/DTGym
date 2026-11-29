// Body-weight log and BMI (one entry per day; logging again the same day replaces it).
import type { AppContext } from '../core/context.js';
import { localDateIn, memberTimezone } from '../core/schedule.js';
import { newId } from '../lib/crypto.js';
import type { BodyLog } from '../store/wellness-types.js';
import { getWellnessPrefs } from './hydration.js';

export function bmi(weightKg: number, heightCm: number | null): { value: number; category: string } | null {
  if (!heightCm || heightCm < 100 || heightCm > 250) return null;
  const value = Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
  const category = value < 18.5 ? 'Underweight' : value < 25 ? 'Healthy range' : value < 30 ? 'Overweight' : 'Obese range';
  return { value, category };
}

export async function logWeight(ctx: AppContext, member: { id: string; gymId: string }, weightKg: number): Promise<BodyLog> {
  const date = localDateIn(ctx.now(), await memberTimezone(ctx, member.gymId));
  const existing = await ctx.store.bodyLogs.findOne({ memberId: member.id, date });
  const record = { id: existing?.id ?? newId(), memberId: member.id, date, weightKg, at: ctx.now() };
  return ctx.store.bodyLogs.upsert(record);
}

export async function bodySummary(ctx: AppContext, memberId: string) {
  const logs = (await ctx.store.bodyLogs.find({ memberId })).sort((a, b) => a.date.localeCompare(b.date));
  const prefs = await getWellnessPrefs(ctx, memberId);
  const latest = logs.at(-1) ?? null;
  const first = logs[0] ?? null;
  return {
    logs: logs.slice(-60),
    latest,
    changeKg: latest && first ? Math.round((latest.weightKg - first.weightKg) * 10) / 10 : null,
    heightCm: prefs.heightCm,
    bmi: latest ? bmi(latest.weightKg, prefs.heightCm) : null,
    note: 'BMI is a rough population measure and does not account for muscle mass.',
  };
}
