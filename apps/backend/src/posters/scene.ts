// Turns world-space shapes into SVG inside a frame. Start and finish frames share one camera so
// the figure keeps its size; the finish frame shows a faded start pose plus an ember arrow.
import { add, fmt, len, norm, perp, pt, scale, sub, type Vec } from './geometry.js';
import { figure, keyPoints, type Pose, type Segment } from './figure.js';
import type { Shape, Tone } from './shapes.js';
import { COLORS } from './theme.js';

export interface Props { readonly back?: readonly Shape[]; readonly front?: readonly Shape[] }
export interface Frame { readonly pose: Pose; readonly props?: Props; readonly label?: string }
export interface Scene {
  readonly start: Frame;
  /** Omitted for holds (plank): one wide frame. */
  readonly end?: Frame;
  /** Ground height in world units; null for no floor line. Default 0. */
  readonly ground?: number | null;
  /** Override the auto motion arrow: world points from → to (drawn in the finish frame). */
  readonly arrow?: readonly [Vec, Vec] | null;
  /** Curve the arrow (positive bows to the left of travel). */
  readonly arrowBend?: number;
}

interface Camera { readonly map: (v: Vec) => Vec; readonly k: number }

const STYLE: Readonly<Record<Tone, string>> = {
  body: `fill="${COLORS.panel}" stroke="${COLORS.bone}" stroke-width="3"`,
  far: `fill="${COLORS.panel}" stroke="${COLORS.far}" stroke-width="2.6"`,
  gear: `fill="${COLORS.gearFill}" stroke="${COLORS.gear}" stroke-width="2.6"`,
  gearSoft: `fill="none" stroke="${COLORS.gearSoft}" stroke-width="2.4"`,
  ghost: `fill="none" stroke="${COLORS.bone}" stroke-width="2" stroke-dasharray="6 6" opacity=".3"`,
  accent: `fill="${COLORS.ember}" stroke="none"`,
  floor: `fill="none" stroke="${COLORS.floor}" stroke-width="3"`,
  cable: `fill="none" stroke="${COLORS.gear}" stroke-width="1.8"`,
  hair: `fill="none" stroke="${COLORS.bone}" stroke-width="5" stroke-opacity=".35"`,
  padFill: `fill="${COLORS.pad}" stroke="${COLORS.gear}" stroke-width="2.6"`,
  target: `fill="${COLORS.glow}" stroke="${COLORS.bone}" stroke-width="3"`,
};

function bounds(shapes: readonly Shape[]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (v: Vec, r = 0) => {
    x0 = Math.min(x0, v[0] - r); y0 = Math.min(y0, v[1] - r);
    x1 = Math.max(x1, v[0] + r); y1 = Math.max(y1, v[1] + r);
  };
  for (const s of shapes) {
    if (s.kind === 'capsule') { grow(s.a, s.ra); grow(s.b, s.rb); }
    else if (s.kind === 'circle' || s.kind === 'arc') grow(s.c, s.r);
    else s.points.forEach((p) => grow(p));
  }
  return [x0, y0, x1, y1];
}

function camera(shapes: readonly Shape[], box: { x: number; y: number; w: number; h: number }, pad: number): Camera {
  const [x0, y0, x1, y1] = bounds(shapes);
  const k = Math.min((box.w - pad * 2) / Math.max(x1 - x0, 1), (box.h - pad * 2) / Math.max(y1 - y0, 1));
  const ox = box.x + (box.w - (x1 - x0) * k) / 2;
  const oy = box.y + (box.h - (y1 - y0) * k) / 2;
  return { k, map: (v) => [ox + (v[0] - x0) * k, oy + (y1 - v[1]) * k] };
}

/** Closed Catmull-Rom spline through the points, as cubic Béziers. */
function smoothPath(p: readonly Vec[], closed: boolean): string {
  const n = p.length;
  const at = (i: number) => p[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
  let d = `M${pt(p[0]!)}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = add(p1, scale(sub(p2, p0), 1 / 6));
    const c2 = sub(p2, scale(sub(p3, p1), 1 / 6));
    d += `C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return closed ? `${d}Z` : d;
}

function shapeSvg(s: Shape, cam: Camera): string {
  const style = s.kind === 'poly' && s.tone === 'target' ? `fill="${COLORS.glow}" stroke="none"` : STYLE[s.tone];
  if (s.kind === 'circle') {
    const c = cam.map(s.c);
    return `<circle cx="${fmt(c[0])}" cy="${fmt(c[1])}" r="${fmt(s.r * cam.k)}" ${style}/>`;
  }
  if (s.kind === 'arc') {
    const pts: Vec[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = ((s.from + ((s.to - s.from) * i) / 12) * Math.PI) / 180;
      pts.push(cam.map([s.c[0] + Math.cos(a) * s.r, s.c[1] + Math.sin(a) * s.r]));
    }
    return `<path d="${smoothPath(pts, false)}" ${style} stroke-linecap="round"/>`;
  }
  if (s.kind === 'capsule') {
    const a = cam.map(s.a);
    const b = cam.map(s.b);
    const n = perp(norm(sub(b, a)));
    const [ra, rb] = [s.ra * cam.k, s.rb * cam.k];
    const d = `M${pt(add(a, scale(n, ra)))}L${pt(add(b, scale(n, rb)))}A${fmt(rb)} ${fmt(rb)} 0 0 0 ${pt(add(b, scale(n, -rb)))}`
      + `L${pt(add(a, scale(n, -ra)))}A${fmt(ra)} ${fmt(ra)} 0 0 0 ${pt(add(a, scale(n, ra)))}Z`;
    return `<path d="${d}" ${style} stroke-linejoin="round"/>`;
  }
  const pts = s.points.map(cam.map);
  const d = s.smooth ? smoothPath(pts, s.closed) : `M${pts.map(pt).join('L')}${s.closed ? 'Z' : ''}`;
  return `<path d="${d}" ${style} stroke-linejoin="round" stroke-linecap="round"/>`;
}

const layer = (shapes: readonly Shape[], cam: Camera) => shapes.map((s) => shapeSvg(s, cam)).join('');

function frameShapes(f: Frame, glow: ReadonlySet<Segment>): { back: readonly Shape[]; body: Shape[]; front: readonly Shape[] } {
  return { back: f.props?.back ?? [], body: figure(f.pose, glow), front: f.props?.front ?? [] };
}

/** The joint that travels furthest between the two poses, as an arrow (world space). */
export function autoArrow(a: Pose, b: Pose): readonly [Vec, Vec] {
  const ka = keyPoints(a);
  const kb = keyPoints(b);
  const keys = Object.keys(ka) as (keyof typeof ka)[];
  const best = keys.reduce((m, k) => (len(sub(kb[k], ka[k])) > len(sub(kb[m], ka[m])) ? k : m), keys[0]!);
  return [ka[best], kb[best]];
}

function arrowSvg([from, to]: readonly [Vec, Vec], cam: Camera, bend: number): string {
  const a = cam.map(from);
  const b = cam.map(to);
  const d = sub(b, a);
  if (len(d) < 12) return '';
  const dir = norm(d);
  const side = perp(dir);
  // Pull the arrow off the body a little so it does not sit on top of the limb.
  const off = scale(side, -22 + bend * 0);
  const s = add(add(a, scale(dir, 14)), off);
  const e = add(add(b, scale(dir, -14)), off);
  const c = add(scale(add(s, e), 0.5), scale(side, -bend * len(d)));
  const tip = norm(sub(e, c));
  const wing = perp(tip);
  const head = [add(e, scale(tip, 4)), add(add(e, scale(tip, -16)), scale(wing, 10)), add(add(e, scale(tip, -16)), scale(wing, -10))];
  return `<path d="M${pt(s)}Q${pt(c)} ${pt(e)}" fill="none" stroke="${COLORS.ember}" stroke-width="6" stroke-linecap="round"/>`
    + `<path d="M${head.map(pt).join('L')}Z" fill="${COLORS.ember}"/>`;
}

export interface SceneBox { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

/** SVG for the scene: one or two frames laid out inside `box` (frames already drawn by caller). */
export function renderScene(scene: Scene, glow: ReadonlySet<Segment>, boxes: readonly SceneBox[]): string {
  const frames = scene.end ? [scene.start, scene.end] : [scene.start];
  const parts = frames.map((f) => frameShapes(f, glow));
  const all = parts.flatMap((p) => [...p.back, ...p.body, ...p.front]);
  const ground = scene.ground === undefined ? 0 : scene.ground;
  const [gx0, , gx1] = bounds(all);
  const floor: Shape[] = ground === null ? [] : [{ kind: 'poly', points: [[gx0 - 30, ground], [gx1 + 30, ground]], closed: false, smooth: false, tone: 'floor' }];
  return frames.map((f, i) => {
    const box = boxes[i]!;
    const cam = camera([...all, ...floor], box, 26);
    const p = parts[i]!;
    const ghost = i === 1 ? `<g opacity=".22">${layer(frameShapes(scene.start, new Set()).body, cam)}</g>` : '';
    const arrow = i === 1 && scene.end && scene.arrow !== null ? arrowSvg(scene.arrow ?? autoArrow(scene.start.pose, scene.end.pose), cam, scene.arrowBend ?? 0) : '';
    return layer(floor, cam) + layer(p.back, cam) + ghost + layer(p.body, cam) + layer(p.front, cam) + arrow;
  }).join('');
}
