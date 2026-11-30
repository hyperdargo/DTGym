// Shared building blocks for pose families. World units: standing hips at y = 152,
// shoulders 88 above the hips, arms reach about 100, the floor is y = 0, figures face +x.
import { add, fromUp, scale, type Vec } from '../geometry.js';
import { BODY, type FrontPose, type SidePose } from '../figure.js';
import type { Shape } from '../shapes.js';
import { dumbbell, kettlebell, plate } from '../equipment.js';
import type { Frame, Scene } from '../scene.js';

export const STAND_HIP: Vec = [0, BODY.thigh + BODY.shin + BODY.ankle];
export const FEET: Vec = [6, BODY.ankle];

export const shoulderOf = (hip: Vec, torso: number): Vec => add(hip, scale(fromUp(torso), BODY.torso));
/** Point `dist` away from `from` in direction `deg` (0 = up, 90 = forward, 180 = down, -90 = back). */
export const along = (from: Vec, deg: number, dist: number): Vec => add(from, scale(fromUp(deg), dist));

export const stand = (over: Partial<SidePose> = {}): SidePose => ({
  hip: STAND_HIP, torso: 0, hands: [8, 144], feet: FEET, ...over,
});

export const standFront = (over: Partial<FrontPose> = {}): FrontPose => ({
  view: 'front', hip: STAND_HIP, hands: [[-34, 140], [34, 140]], feet: [[-16, BODY.ankle], [16, BODY.ankle]], ...over,
});

export type Tool = 'barbell' | 'dumbbell' | 'kettlebell' | 'none';

/** What the hands hold, drawn in front of the body. */
export function held(tool: Tool, hand: Vec, deg = 0): Shape[] {
  if (tool === 'barbell') return plate(hand, 30);
  if (tool === 'dumbbell') return dumbbell(hand, deg);
  if (tool === 'kettlebell') return kettlebell(hand);
  return [];
}

export const frame = (pose: SidePose | FrontPose, back: readonly Shape[] = [], front: readonly Shape[] = []): Frame => ({ pose, props: { back, front } });

/** Two frames sharing the same background equipment. */
export function scene(start: Frame, end: Frame | undefined, extra: Partial<Scene> = {}): Scene {
  return { start, end, ...extra };
}

/** Hands for a front-view pose, mirrored around x = 0. */
export const mirrored = (right: Vec): readonly [Vec, Vec] => [[-right[0], right[1]], right];

/** Body held in one straight line from the ankle to the shoulder at height `shoulderY` (planks, push-ups). */
export function straightBody(ankle: Vec, shoulderY: number, dir: 1 | -1 = 1, legLen = BODY.thigh + BODY.shin - 1): { hip: Vec; torso: number; shoulder: Vec } {
  const total = BODY.torso + legLen;
  const dy = shoulderY - ankle[1];
  const dx = Math.sqrt(Math.max(total * total - dy * dy, 0)) * dir;
  const shoulder: Vec = [ankle[0] + dx, shoulderY];
  const torso = (Math.atan2(dx, dy) * 180) / Math.PI;
  return { shoulder, torso, hip: along(shoulder, torso + 180, BODY.torso) };
}
