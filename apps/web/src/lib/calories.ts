// Same estimate as the backend (wellness/training-insights.ts) and the Android app.
// Per set: ~3 s per rep at MET 6, plus moving the load 0.6 m per rep at 20% efficiency.
export const KCAL = { workMet: 6, restMet: 2.5, secPerRep: 3, romM: 0.6, efficiency: 0.2, restSecPerSet: 90, defaultBodyKg: 70 } as const;

export function estimateSetKcal(weightKg: number, reps: number, bodyKg: number): number {
  const body = KCAL.workMet * bodyKg * ((reps * KCAL.secPerRep) / 3600);
  const load = (Math.max(0, weightKg) * 9.81 * KCAL.romM * reps) / KCAL.efficiency / 4184;
  return Math.round((body + load) * 10) / 10;
}

export function estimateSessionKcal(sets: readonly { weightKg: number; reps: number }[], bodyKg: number): number {
  const work = sets.reduce((a, s) => a + estimateSetKcal(s.weightKg, s.reps, bodyKg), 0);
  const rest = KCAL.restMet * bodyKg * ((Math.max(0, sets.length - 1) * KCAL.restSecPerSet) / 3600);
  return Math.round(work + rest);
}
