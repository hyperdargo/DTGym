// Builds the poster for any exercise: hand-written DTGym data for library exercises, a sensible
// generic poster for exercises a gym added itself, then per-gym text overrides on top.
import type { Exercise } from '../store/types.js';
import { exerciseInfo, type ExerciseKind } from '../wellness/exercise-library.js';
import { POSTER_MUSCLES, MUSCLE_LABELS, type PosterMuscle } from './body-map.js';
import { BACK } from './data/back.js';
import { CARDIO } from './data/cardio.js';
import { CHEST } from './data/chest.js';
import { CORE } from './data/core.js';
import { ARMS } from './data/arms.js';
import { LEGS } from './data/legs.js';
import { SHOULDERS } from './data/shoulders.js';
import { renderPoster } from './poster.js';
import { genericScene } from './poses/generic.js';
import type { Scene } from './scene.js';
import type { Difficulty, PosterContent, PosterSpec, PosterText } from './types.js';

export const POSTER_SPECS: Readonly<Record<string, PosterSpec>> = { ...CHEST, ...SHOULDERS, ...BACK, ...ARMS, ...LEGS, ...CORE, ...CARDIO };

const GROUP_LABELS: Readonly<Record<string, string>> = {
  chest: 'Chest', back: 'Back', shoulders: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', legs: 'Legs', core: 'Core', cardio: 'Cardio',
};

const GROUP_MUSCLE: Readonly<Record<string, PosterMuscle>> = {
  chest: 'mid-chest', back: 'upper-back', shoulders: 'side-delts', biceps: 'biceps', triceps: 'triceps', legs: 'quads', core: 'abs', cardio: 'cardio',
};

const isMuscle = (k: string): k is PosterMuscle => (POSTER_MUSCLES as readonly string[]).includes(k);

type ExerciseLike = Pick<Exercise, 'name' | 'muscleGroup' | 'equipment' | 'instructions'>;

function defaultDifficulty(kind: ExerciseKind, equipment: string): Difficulty {
  if (kind === 'compound' && (equipment === 'barbell' || equipment === 'kettlebell')) return 'Intermediate';
  return 'Beginner';
}

/** Splits free-text instructions into short steps. */
export function stepsFrom(text: string): string[] {
  const parts = text.split(/(?<=[.!?])\s+|,\s+(?=[a-z])/i).map((s) => s.trim().replace(/[.,;]+$/, '')).filter((s) => s.length > 2);
  return parts.map((s) => `${s.charAt(0).toUpperCase()}${s.slice(1)}.`).slice(0, 5);
}

function genericText(e: ExerciseLike): PosterText {
  const steps = stepsFrom(e.instructions);
  return {
    title: e.name,
    setup: ['Pick a weight you can move with good form for every rep.', 'Set up the equipment and stand or sit tall with your core braced.'],
    steps: steps.length > 0 ? steps : ['Move slowly through the full range you can control.', 'Pause briefly at the hardest point.', 'Return under control to the start.'],
    breathing: 'Breathe out during the effort, breathe in as you return.',
    mistakes: ['Using momentum instead of muscle.', 'Rushing the lowering part of the rep.'],
    safety: 'Stop if you feel sharp pain, and ask your trainer to check your form.',
  };
}

export interface PosterOverrides extends Partial<PosterText> {}

export interface BuiltPoster {
  readonly content: PosterContent;
  readonly scene: Scene;
  readonly alt: string;
  readonly svg: string;
  /** True when the poster comes from hand-written DTGym data (not the generic fallback). */
  readonly curated: boolean;
}

/** A plain-language description of the poster for screen readers and alt text. */
export function altText(c: PosterContent): string {
  const muscles = c.primary.map((m) => MUSCLE_LABELS[m]).join(', ');
  return `How to do ${c.title}: ${c.steps.join(' ')} Works ${muscles || 'the whole body'}.`.slice(0, 600);
}

export function posterContent(e: ExerciseLike, overrides: PosterOverrides = {}): { content: PosterContent; scene: Scene; curated: boolean } {
  const spec = POSTER_SPECS[e.name];
  const info = exerciseInfo(e);
  const parts = info.parts.filter(isMuscle);
  const primary = spec?.primary ?? (parts.length > 0 ? parts : [GROUP_MUSCLE[e.muscleGroup] ?? 'abs']);
  const base: PosterText = spec ? { title: e.name, setup: spec.setup, steps: spec.steps, breathing: spec.breathing, mistakes: spec.mistakes, safety: spec.safety } : genericText(e);
  const text: PosterText = {
    title: overrides.title?.trim() || base.title,
    setup: overrides.setup?.length ? overrides.setup : base.setup,
    steps: overrides.steps?.length ? overrides.steps : base.steps,
    breathing: overrides.breathing?.trim() || base.breathing,
    mistakes: overrides.mistakes?.length ? overrides.mistakes : base.mistakes,
    safety: overrides.safety?.trim() || base.safety,
  };
  const content: PosterContent = {
    ...text,
    groupLabel: GROUP_LABELS[e.muscleGroup] ?? e.muscleGroup,
    equipment: e.equipment || 'bodyweight',
    kind: info.kind,
    difficulty: spec?.difficulty ?? defaultDifficulty(info.kind, e.equipment),
    primary,
    secondary: (spec?.secondary ?? []).filter((m) => !primary.includes(m)),
    frames: spec?.frames ?? ['Start', 'Finish'],
  };
  return { content, scene: spec?.scene ?? genericScene(e.muscleGroup, e.equipment), curated: Boolean(spec) };
}

export function buildPoster(e: ExerciseLike, overrides: PosterOverrides = {}): BuiltPoster {
  const { content, scene, curated } = posterContent(e, overrides);
  const alt = altText(content);
  return { content, scene, alt, svg: renderPoster(content, scene, alt), curated };
}
