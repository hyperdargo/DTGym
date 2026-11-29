// "Sunday and Thursday chest and triceps, Monday and Friday back and abs, Tuesday legs and shoulders,
// Wednesday rest, Saturday closed, 3 exercises 3 rounds 12 reps" → a full weekly plan the member
// confirms with one tap. Pure parsing (typo-tolerant) + a deterministic builder from the catalog.
import { dayName } from '../core/schedule.js';
import type { Exercise, PlanDay, PlanExercise } from '../store/types.js';
import { exerciseInfo } from './exercise-library.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
const SHORT_DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Words → catalog muscle groups. Order is the order they appear on the day. */
const GROUP_WORDS: readonly [RegExp, string][] = [
  [/^(chest|pecs?)$/, 'chest'],
  [/^(triceps?|tri|tris)$/, 'triceps'],
  [/^(biceps?|bi|bis)$/, 'biceps'],
  [/^(back|lats?)$/, 'back'],
  [/^(abs?|core|stomach)$/, 'core'],
  [/^(legs?|quads?|hamstrings?|glutes?|calf|calves)$/, 'legs'],
  [/^(shoulders?|sholders?|shoulder|delts?)$/, 'shoulders'],
  [/^(cardio|running|run)$/, 'cardio'],
];
const REST_WORDS = /^(rest|restday|off|closed|close|recovery|holiday)$/;
const ARMS = /^arms?$/;
const NUMBER_WORDS = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'twelve', 'fifteen']);
const PRESCRIPTION_START = new Set(['per', 'like', 'each', 'with', 'x']);
const CONNECTORS = new Set(['and', 'or', 'n', 'plus', 'also', 'then', 'on']);

export interface WeeklyRequest {
  readonly days: readonly { readonly dayOfWeek: number; readonly groups: readonly string[] }[]; // groups empty = rest
  readonly perGroup: number; // exercises per muscle group
  readonly sets: number;
  readonly reps: number;
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0]![j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** Weekday for a word, tolerating common typos ("thurday", "wedensday", "satureday"). */
export function weekdayOf(word: string): number | null {
  const w = word.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
  if (w.length < 3) return null;
  const short = SHORT_DAYS.indexOf(w);
  if (short >= 0) return short;
  if (w.length < 5 || !w.endsWith('day') && !w.endsWith('dy') && !w.endsWith('da')) return null;
  let best: number | null = null;
  let bestDist = 3;
  DAYS.forEach((d, i) => {
    if (w.slice(0, 2) !== d.slice(0, 2)) return; // typos keep the start: "thurday", not "today"
    const dist = editDistance(w, d);
    if (dist < bestDist) { bestDist = dist; best = i; }
  });
  return best;
}

function groupOf(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (ARMS.test(w)) return ['biceps', 'triceps'];
  const hit = GROUP_WORDS.find(([re]) => re.test(w));
  return hit ? [hit[1]] : [];
}

const NUM = '(\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen)';
const WORD_NUM: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };
const num = (s: string | undefined): number | null => (s === undefined ? null : /^\d+$/.test(s) ? Number(s) : WORD_NUM[s] ?? null);
const clamp = (n: number | null, lo: number, hi: number, dflt: number) => (n === null ? dflt : Math.min(hi, Math.max(lo, n)));

/** Only the numbers the message actually states. */
function statedPrescription(lower: string): Partial<Pick<WeeklyRequest, 'perGroup' | 'sets' | 'reps'>> {
  const reps = num(lower.match(new RegExp(`${NUM}\\s*(?:reps?|repetitions?|in (?:one|1|each|a) set|per set|each set)\\b`))?.[1]);
  const sets = num(lower.match(new RegExp(`${NUM}\\s*(?:rounds?|sets?)\\b(?!\\s*of\\s*\\d)`))?.[1]);
  const perGroup = num(lower.match(new RegExp(`${NUM}\\s*(?:workouts?|exercises?|moves?)\\b`))?.[1]);
  return {
    ...(perGroup !== null ? { perGroup: clamp(perGroup, 1, 5, 3) } : {}),
    ...(sets !== null ? { sets: clamp(sets, 1, 8, 3) } : {}),
    ...(reps !== null ? { reps: clamp(reps, 1, 30, 10) } : {}),
  };
}

/** weekday → muscle groups ([] = rest) for every weekday the message describes. */
function parseDays(lower: string): Map<number, string[]> {
  const tokens = lower.split(/[^a-z0-9]+/).filter(Boolean);
  const segments: { days: number[]; words: string[]; stopped: boolean }[] = [];
  let current: { days: number[]; words: string[]; stopped: boolean } | null = null;
  for (const token of tokens) {
    const day = weekdayOf(token);
    if (day !== null) {
      // "sunday and thursday ..." keeps adding days to the same segment until a description starts.
      if (!current || current.stopped || current.words.some((w) => !CONNECTORS.has(w))) {
        current = { days: [], words: [], stopped: false };
        segments.push(current);
      }
      if (!current.days.includes(day)) current.days.push(day);
      continue;
    }
    // Words after a number or 'per/like/each' describe sets and reps, not that day's muscles.
    if (current && !current.stopped) {
      if (/^\d+$/.test(token) || NUMBER_WORDS.has(token) || PRESCRIPTION_START.has(token)) current.stopped = true;
      else current.words.push(token);
    }
  }
  const days = new Map<number, string[]>();
  for (const seg of segments) {
    // "Saturday gym is closed ... like chest 3 workout" → closed wins over later prescription words.
    const rest = seg.words.some((w) => REST_WORDS.test(w));
    const groups = rest ? [] : [...new Set(seg.words.flatMap(groupOf))];
    if (groups.length === 0 && !rest) continue;
    for (const d of seg.days) days.set(d, rest ? [] : groups);
  }
  return days;
}

const PLAN_WORDS = /\b(rout|route|routine|plan|schedule|split|week|weekly|program|days|always|every|from now)\b/;

/** Pure parser. Null unless the message lays out a routine across two or more weekdays. */
export function parseWeeklyRequest(text: string): WeeklyRequest | null {
  const lower = text.toLowerCase();
  const days = parseDays(lower);
  const trainingDays = [...days.values()].filter((g) => g.length > 0).length;
  if (days.size < 2 || trainingDays < 1 || (!PLAN_WORDS.test(lower) && days.size < 3)) return null;
  return {
    days: [...days.entries()].sort(([a], [b]) => a - b).map(([dayOfWeek, groups]) => ({ dayOfWeek, groups })),
    perGroup: 3, sets: 3, reps: 10,
    ...statedPrescription(lower),
  };
}

export interface WeekEdit {
  readonly days: ReadonlyMap<number, readonly string[]>;
  readonly prescription: Partial<Pick<WeeklyRequest, 'perGroup' | 'sets' | 'reps'>>;
  readonly permanent: boolean; // says plan/routine/always/every..., so it is not a one-day swap
}

const EDIT_VERBS = /\b(make|change|set|switch|swap|move|put|replace|update|turn|instead|want|use|do|give|add|rechange|redo)\b/;

/** "make tuesday legs only", "wednesday rest", "4 exercises per muscle and 10 reps" → an edit. */
export function parseWeekEdit(text: string): WeekEdit | null {
  const lower = text.toLowerCase();
  if (!EDIT_VERBS.test(lower) || /^\s*(how|what|why|which|when|where|is|are|does|did)\b/.test(lower)) return null;
  const days = parseDays(lower);
  const prescription = statedPrescription(lower);
  if (days.size === 0 && Object.keys(prescription).length === 0) return null;
  return { days, prescription, permanent: PLAN_WORDS.test(lower) };
}

/** Applies an edit to the current week. */
export function mergeWeek(current: WeeklyRequest, edit: WeekEdit): WeeklyRequest {
  const days = new Map(current.days.map((d) => [d.dayOfWeek, [...d.groups]] as const));
  for (const [d, groups] of edit.days) days.set(d, [...groups]);
  return {
    days: [...days.entries()].sort(([a], [b]) => a - b).map(([dayOfWeek, groups]) => ({ dayOfWeek, groups })),
    perGroup: edit.prescription.perGroup ?? current.perGroup,
    sets: edit.prescription.sets ?? current.sets,
    reps: edit.prescription.reps ?? current.reps,
  };
}

/** Reads an existing plan back into request form (groups from each day's exercises). */
export function requestFromSchedule(schedule: readonly PlanDay[], catalog: readonly Exercise[]): WeeklyRequest {
  const groupOfId = new Map(catalog.map((e) => [e.id, e.muscleGroup] as const));
  let perGroup = 1;
  const days = schedule.map((day) => {
    const counts = new Map<string, number>();
    for (const e of day.exercises) {
      const g = groupOfId.get(e.exerciseId);
      if (g) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    for (const c of counts.values()) perGroup = Math.max(perGroup, c);
    return { dayOfWeek: day.dayOfWeek, groups: [...counts.keys()] };
  });
  const first = schedule.flatMap((d) => d.exercises)[0];
  return { days, perGroup: Math.min(5, perGroup), sets: first?.sets ?? 3, reps: first?.reps ?? 10 };
}

const GROUP_TITLE: Readonly<Record<string, string>> = {
  chest: 'Chest', triceps: 'Triceps', biceps: 'Biceps', back: 'Back', core: 'Abs', legs: 'Legs', shoulders: 'Shoulders', cardio: 'Cardio',
};

export interface BuiltWeek { readonly schedule: PlanDay[]; readonly shortfalls: string[] }

/** Best general-purpose picks first: muscle-building compounds, mobility drills last. */
function planScore(e: Exercise): number {
  const info = exerciseInfo(e);
  if (info.kind === 'mobility') return -1;
  return info.ratings.muscle * 2 + info.ratings.strength + info.ratings.fitness;
}

/** Picks N catalog exercises per group per day, rotating so repeated days don't get the same list. */
export function buildWeek(request: WeeklyRequest, catalog: readonly Exercise[]): BuiltWeek {
  const shortfalls: string[] = [];
  const used = new Map<string, number>(); // group → times seen, for rotation
  const schedule: PlanDay[] = [];
  for (const { dayOfWeek, groups } of request.days) {
    if (groups.length === 0) continue; // rest days are simply absent from the schedule
    const exercises: PlanExercise[] = [];
    for (const group of groups) {
      const pool = catalog.filter((e) => e.muscleGroup === group).sort((a, b) => planScore(b) - planScore(a) || a.name.localeCompare(b.name));
      if (pool.length < request.perGroup) shortfalls.push(`${GROUP_TITLE[group] ?? group}: only ${pool.length} exercise${pool.length === 1 ? '' : 's'} in the library`);
      const offset = (used.get(group) ?? 0) * request.perGroup;
      used.set(group, (used.get(group) ?? 0) + 1);
      const count = Math.min(request.perGroup, pool.length);
      for (let i = 0; i < count; i++) {
        const e = pool[(offset + i) % pool.length]!;
        if (exercises.some((x) => x.exerciseId === e.id)) continue;
        exercises.push({ exerciseId: e.id, sets: request.sets, reps: group === 'cardio' ? 1 : request.reps, targetWeightKg: null, notes: '' });
      }
    }
    const title = groups.map((g) => GROUP_TITLE[g] ?? g).join(' & ');
    schedule.push({ dayOfWeek, title, focus: groups[0] ?? 'general', exercises });
  }
  return { schedule, shortfalls: [...new Set(shortfalls)] };
}

/** Markdown preview of the whole week, rest days included. */
export function describeWeek(request: WeeklyRequest, built: BuiltWeek, names: ReadonlyMap<string, string>): string {
  const lines = [`Here's your weekly plan (${request.perGroup} exercises per muscle, ${request.sets} × ${request.reps}):`, ''];
  for (let d = 0; d < 7; d++) {
    const day = built.schedule.find((s) => s.dayOfWeek === d);
    const asked = request.days.find((r) => r.dayOfWeek === d);
    if (!day) {
      lines.push(`**${dayName(d)}** — ${asked ? 'rest' : 'rest (not mentioned)'}`);
      continue;
    }
    lines.push(`**${dayName(d)} — ${day.title}**`);
    for (const e of day.exercises) lines.push(`- ${names.get(e.exerciseId) ?? 'Exercise'} — ${e.sets} × ${e.reps}`);
  }
  if (built.shortfalls.length) lines.push('', `_Not enough exercises for: ${built.shortfalls.join('; ')}. Your trainer can add more in the library._`);
  lines.push('', 'Tap **Use this plan** to make it your weekly routine.');
  return lines.join('\n');
}
