// Drawing primitives in world space (y up). The scene renderer maps them to screen space and
// emits SVG, so line widths stay constant whatever the figure's scale.
import type { Vec } from './geometry.js';

/**
 * body: the figure (near side), far: the figure's far-side limbs, gear: equipment,
 * gearSoft: background equipment, ghost: the faded start pose, accent: ember detail,
 * floor: ground line, cable: thin cable line, hair: soft filled detail, padFill: filled pad.
 */
export type Tone = 'body' | 'far' | 'gear' | 'gearSoft' | 'ghost' | 'accent' | 'floor' | 'cable' | 'hair' | 'padFill' | 'target';

export type Shape =
  | { readonly kind: 'capsule'; readonly a: Vec; readonly b: Vec; readonly ra: number; readonly rb: number; readonly tone: Tone }
  | { readonly kind: 'circle'; readonly c: Vec; readonly r: number; readonly tone: Tone }
  | { readonly kind: 'poly'; readonly points: readonly Vec[]; readonly closed: boolean; readonly smooth: boolean; readonly tone: Tone }
  | { readonly kind: 'arc'; readonly c: Vec; readonly r: number; readonly from: number; readonly to: number; readonly tone: Tone };

export const capsule = (a: Vec, b: Vec, ra: number, rb: number, tone: Tone): Shape => ({ kind: 'capsule', a, b, ra, rb, tone });
export const circle = (c: Vec, r: number, tone: Tone): Shape => ({ kind: 'circle', c, r, tone });
export const poly = (points: readonly Vec[], tone: Tone, closed = true, smooth = false): Shape => ({ kind: 'poly', points, closed, smooth, tone });
export const line = (a: Vec, b: Vec, tone: Tone = 'gear'): Shape => poly([a, b], tone, false);
/** Arc of a circle between two angles (degrees, standard maths orientation, y up). */
export const arc = (c: Vec, r: number, from: number, to: number, tone: Tone): Shape => ({ kind: 'arc', c, r, from, to, tone });

/** Axis-aligned rectangle from its bottom-left corner. */
export const rect = (x: number, y: number, w: number, h: number, tone: Tone = 'gear'): Shape =>
  poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], tone);

/** Rectangle of length `l` and thickness `t` running from `a` at angle `deg` (from +x). */
export function slab(a: Vec, l: number, t: number, deg: number, tone: Tone = 'gear'): Shape {
  const r = (deg * Math.PI) / 180;
  const d: Vec = [Math.cos(r), Math.sin(r)];
  const n: Vec = [-d[1], d[0]];
  const p = (u: number, v: number): Vec => [a[0] + d[0] * u + n[0] * v, a[1] + d[1] * u + n[1] * v];
  return poly([p(0, 0), p(l, 0), p(l, t), p(0, t)], tone);
}

/** Re-tones every shape (used to fade a whole pose into a ghost). */
export const retone = (shapes: readonly Shape[], tone: Tone): Shape[] => shapes.map((s) => ({ ...s, tone }));
