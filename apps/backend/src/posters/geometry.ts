// Small 2D vector helpers for the poster figure. World space: y points up, x points the way the
// figure faces. Everything is immutable tuples.

export type Vec = readonly [number, number];

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]];
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
export const len = (a: Vec): number => Math.hypot(a[0], a[1]);
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1];
export const norm = (a: Vec): Vec => {
  const l = len(a);
  return l === 0 ? [0, 1] : [a[0] / l, a[1] / l];
};
/** Rotates 90° counter-clockwise (left normal). */
export const perp = (a: Vec): Vec => [-a[1], a[0]];
export const lerp = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const rad = (deg: number): number => (deg * Math.PI) / 180;
/** Unit vector for an angle measured from straight up, clockwise toward +x (forward). */
export const fromUp = (deg: number): Vec => [Math.sin(rad(deg)), Math.cos(rad(deg))];
/** Unit vector for an angle measured from +x, counter-clockwise (standard maths angle). */
export const polar = (deg: number): Vec => [Math.cos(rad(deg)), Math.sin(rad(deg))];

/**
 * Two-bone inverse kinematics: where the middle joint (elbow/knee) sits so that a limb of
 * lengths l1, l2 rooted at `root` reaches `target`. Of the two solutions, picks the one that
 * lies furthest along `hint`. Out-of-reach targets straighten the limb toward the target.
 */
export function solveTwoBone(root: Vec, target: Vec, l1: number, l2: number, hint: Vec): { joint: Vec; end: Vec } {
  const delta = sub(target, root);
  const dist = Math.min(Math.max(len(delta), Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const dir = norm(delta);
  const along = (l1 * l1 + dist * dist - l2 * l2) / (2 * dist);
  const h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
  const base = add(root, scale(dir, along));
  const a = add(base, scale(perp(dir), h));
  const b = add(base, scale(perp(dir), -h));
  const joint = dot(sub(a, base), hint) >= dot(sub(b, base), hint) ? a : b;
  const end = add(joint, scale(norm(sub(target, joint)), l2));
  return { joint, end };
}

export const fmt = (n: number): string => (Math.round(n * 10) / 10).toString();
export const pt = (v: Vec): string => `${fmt(v[0])} ${fmt(v[1])}`;
