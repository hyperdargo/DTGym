import type { PosterMuscle } from './body-map.js';
import type { Scene } from './scene.js';

export type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced';

/** The words on a poster. Admins can override any of these per gym. */
export interface PosterText {
  readonly title: string;
  readonly setup: readonly string[];
  readonly steps: readonly string[];
  readonly breathing: string;
  readonly mistakes: readonly string[];
  readonly safety: string;
}

/** Everything a poster shows. */
export interface PosterContent extends PosterText {
  readonly groupLabel: string;
  readonly equipment: string;
  readonly kind: string;
  readonly difficulty: Difficulty;
  readonly primary: readonly PosterMuscle[];
  readonly secondary: readonly PosterMuscle[];
  /** Labels for the start / finish frames, e.g. ['Start', 'Bottom']. */
  readonly frames: readonly [string, string?];
}

/** Hand-written coaching data for one library exercise. */
export interface PosterSpec {
  readonly scene: Scene;
  readonly primary?: readonly PosterMuscle[];
  readonly secondary: readonly PosterMuscle[];
  readonly difficulty?: Difficulty;
  readonly setup: readonly string[];
  readonly steps: readonly string[];
  readonly breathing: string;
  readonly mistakes: readonly string[];
  readonly safety: string;
  readonly frames?: readonly [string, string?];
}
