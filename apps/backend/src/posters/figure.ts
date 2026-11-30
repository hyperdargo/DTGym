// The DTGym poster figure: a posable line-art mannequin. A pose names where the hips sit, how
// the torso leans, and where hands and feet go; two-bone IK places elbows and knees. Side view
// faces +x; front view looks at the reader. Muscles being trained glow ember on the figure.
import { add, fromUp, len, lerp, norm, perp, scale, solveTwoBone, sub, type Vec } from './geometry.js';
import { arc, capsule, circle, poly, type Shape, type Tone } from './shapes.js';

export const BODY = {
  headR: 15, neck: 13, torso: 88, upperArm: 52, forearm: 48, thigh: 74, shin: 70, ankle: 8, foot: 24,
  shoulderHalf: 29, hipHalf: 12,
} as const;

/** Direction hint for an elbow or knee. front/back are relative to the chest. */
export type Hint = 'front' | 'back' | 'up' | 'down' | 'fwd' | 'bwd' | 'out' | 'in';
type Pair<T> = T | readonly [T, T];

/** Figure segments that can glow as "being trained". */
export type Segment = 'upperArm' | 'forearm' | 'thigh' | 'shin' | 'chest' | 'abs' | 'upperBack' | 'lowerBack' | 'glutes' | 'delts' | 'traps' | 'lats';

export interface SidePose {
  readonly view?: 'side';
  readonly hip: Vec;
  /** Degrees from vertical; positive leans the chest forward (+x). -90 = lying on the back, head toward -x. */
  readonly torso: number;
  /** Extra head tilt in degrees (positive = chin forward/down). */
  readonly head?: number;
  /** [near, far] wrist targets. One value = both hands together (far hidden behind near). */
  readonly hands: Pair<Vec>;
  readonly feet: Pair<Vec>;
  readonly elbows?: Pair<Hint>;
  readonly knees?: Pair<Hint>;
  /** Absolute foot direction in degrees from +x (0 = flat, toes forward). */
  readonly footAngle?: Pair<number>;
  /** Spine curve: positive rounds the back, negative arches it. */
  readonly spine?: number;
}

export interface FrontPose {
  readonly view: 'front';
  /** Pelvis centre. */
  readonly hip: Vec;
  /** Sideways lean in degrees (positive leans to screen right). */
  readonly torso?: number;
  /** [screen-left, screen-right] wrist targets. */
  readonly hands: readonly [Vec, Vec];
  readonly feet: readonly [Vec, Vec];
  readonly elbows?: Pair<Hint>;
  readonly knees?: Pair<Hint>;
  /** Shorten the torso to show a forward lean toward the reader (0.5–1). */
  readonly torsoScale?: number;
  /** Lift the shoulders (shrug) in world units. */
  readonly shrug?: number;
  /** Shorten the thighs to show them pointing at the reader (seated, 0.2–1). */
  readonly thighScale?: number;
}

export type Pose = SidePose | FrontPose;

const pair = <T>(v: Pair<T>): readonly [T, T] => (Array.isArray(v) ? (v as readonly [T, T]) : [v as T, v as T]);
/** A single point [x, y] means both limbs share it; [[x, y], [x, y]] gives near and far. */
const pairVec = (v: Pair<Vec>): readonly [Vec, Vec] => (Array.isArray(v[0]) ? (v as readonly [Vec, Vec]) : [v as Vec, v as Vec]);

function hintVec(h: Hint, front: Vec, side: Vec): Vec {
  switch (h) {
    case 'front': return front;
    case 'back': return scale(front, -1);
    case 'up': return [0, 1];
    case 'down': return [0, -1];
    case 'fwd': return [1, 0];
    case 'bwd': return [-1, 0];
    case 'out': return side;
    case 'in': return scale(side, -1);
  }
}

const tone = (base: Tone, glow: boolean): Tone => (glow ? 'target' : base);

interface LimbOut { readonly joint: Vec; readonly end: Vec }

function limb(root: Vec, target: Vec, l1: number, l2: number, hint: Vec): LimbOut {
  return solveTwoBone(root, target, l1, l2, hint);
}

function armShapes(shoulder: Vec, arm: LimbOut, base: Tone, glow: ReadonlySet<Segment>): Shape[] {
  return [
    capsule(shoulder, arm.joint, 9.5, 7.2, tone(base, glow.has('upperArm'))),
    capsule(arm.joint, arm.end, 7.2, 5.4, tone(base, glow.has('forearm'))),
    circle(arm.end, 7, base),
  ];
}

function footShape(ankle: Vec, dir: Vec, base: Tone): Shape {
  const heel = add(ankle, scale(dir, -5));
  return capsule(heel, add(ankle, scale(dir, BODY.foot - 4)), 7.5, 5, base);
}

function legShapes(hip: Vec, leg: LimbOut, footDir: Vec, base: Tone, glow: ReadonlySet<Segment>): Shape[] {
  return [
    footShape(leg.end, footDir, base),
    capsule(leg.joint, leg.end, 10, 6.5, tone(base, glow.has('shin'))),
    capsule(hip, leg.joint, 14, 10, tone(base, glow.has('thigh'))),
  ];
}

function footDirFor(ankle: Vec, knee: Vec, front: Vec, angle: number | undefined): Vec {
  if (angle !== undefined) return [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  if (ankle[1] <= BODY.ankle + 4) return [1, 0];
  const shin = norm(sub(ankle, knee));
  const a = perp(shin);
  return a[0] * front[0] + a[1] * front[1] >= 0 ? a : scale(a, -1);
}

/** Point on the torso surface: t along the hip→shoulder axis, `off` toward the chest (negative = back). */
const onTorso = (hip: Vec, u: Vec, f: Vec) => (t: number, off: number): Vec => add(add(hip, scale(u, BODY.torso * t)), scale(f, off));

const SIDE_PROFILE: readonly (readonly [number, number, number])[] = [
  // t, chest-side offset, back-side offset
  [-0.1, 10, 14], [0.12, 15, 20], [0.42, 14, 14], [0.7, 19, 16], [0.92, 14, 14], [1.06, 7, 8],
];

function sideTorso(hip: Vec, u: Vec, f: Vec, glow: ReadonlySet<Segment>, spine: number): Shape[] {
  const base = onTorso(hip, u, f);
  const at = (t: number, off: number): Vec => base(t, off - spine * Math.sin(Math.PI * Math.min(Math.max(t, 0), 1)));
  const front = SIDE_PROFILE.map(([t, fr]) => at(t, fr));
  const back = [...SIDE_PROFILE].reverse().map(([t, , bk]) => at(t, -bk));
  const patches: Shape[] = [];
  const patch = (seg: Segment, pts: readonly Vec[]) => {
    if (glow.has(seg)) patches.push(poly(pts, 'target', true, true));
  };
  patch('chest', [at(0.56, 8), at(0.6, 17), at(0.72, 19), at(0.86, 15), at(0.9, 8)]);
  patch('abs', [at(0.14, 6), at(0.18, 13), at(0.4, 13), at(0.55, 14), at(0.55, 6)]);
  patch('upperBack', [at(0.6, -6), at(0.62, -15), at(0.84, -15), at(0.96, -12), at(0.96, -5)]);
  patch('lats', [at(0.42, -5), at(0.46, -13), at(0.7, -15), at(0.84, -12), at(0.8, -5)]);
  patch('lowerBack', [at(0.2, -6), at(0.24, -15), at(0.5, -13), at(0.55, -6)]);
  patch('glutes', [at(-0.06, -7), at(-0.02, -13), at(0.14, -19), at(0.28, -14), at(0.24, -6)]);
  return [poly([...front, ...back], 'body', true, true), ...patches];
}

function headShapes(shoulder: Vec, u: Vec, f: Vec, tilt: number, glow: ReadonlySet<Segment>): Shape[] {
  const tilted = norm(add(scale(u, Math.cos((tilt * Math.PI) / 180)), scale(f, Math.sin((tilt * Math.PI) / 180))));
  const neckTop = add(shoulder, scale(tilted, BODY.neck));
  const head = add(add(neckTop, scale(tilted, BODY.headR * 0.85)), scale(f, 2.5));
  const up = (Math.atan2(tilted[1], tilted[0]) * 180) / Math.PI;
  const backDeg = (Math.atan2(-f[1], -f[0]) * 180) / Math.PI;
  let to = backDeg;
  while (to - up > 180) to -= 360;
  while (up - to > 180) to += 360;
  return [
    capsule(add(shoulder, scale(u, -2)), neckTop, 7, 6.5, glow.has('traps') ? 'target' : 'body'),
    circle(head, BODY.headR, 'body'),
    arc(head, BODY.headR - 4, up + (to - up) * 0.05, to + (to > up ? 25 : -25), 'hair'),
  ];
}

export function sideFigure(p: SidePose, glow: ReadonlySet<Segment> = new Set()): Shape[] {
  const u = fromUp(p.torso);
  const f: Vec = [u[1], -u[0]];
  const shoulder = add(p.hip, scale(u, BODY.torso));
  const [handN, handF] = pairVec(p.hands);
  const [footN, footF] = pairVec(p.feet);
  const [elN, elF] = pair(p.elbows ?? 'back');
  const [knN, knF] = pair(p.knees ?? 'front');
  const [faN, faF] = pair<number | undefined>(p.footAngle ?? undefined);
  const side: Vec = [0, 0];
  const armN = limb(shoulder, handN, BODY.upperArm, BODY.forearm, hintVec(elN, f, side));
  const armF = limb(shoulder, handF, BODY.upperArm, BODY.forearm, hintVec(elF, f, side));
  const legN = limb(p.hip, footN, BODY.thigh, BODY.shin, hintVec(knN, f, side));
  const legF = limb(p.hip, footF, BODY.thigh, BODY.shin, hintVec(knF, f, side));
  const sameArm = len(sub(handN, handF)) < 1;
  const sameLeg = len(sub(footN, footF)) < 1;
  return [
    ...(sameArm ? [] : armShapes(shoulder, armF, 'far', new Set())),
    ...(sameLeg ? [] : legShapes(p.hip, legF, footDirFor(legF.end, legF.joint, f, faF), 'far', new Set())),
    ...sideTorso(p.hip, u, f, glow, p.spine ?? 0),
    ...headShapes(shoulder, u, f, p.head ?? 0, glow),
    ...legShapes(p.hip, legN, footDirFor(legN.end, legN.joint, f, faN), 'body', glow),
    ...armShapes(shoulder, armN, 'body', glow),
    ...(glow.has('delts') ? [circle(add(shoulder, scale(u, -4)), 10, 'target')] : []),
  ];
}

const FRONT_PROFILE: readonly (readonly [number, number])[] = [
  [-0.1, 19], [0.1, 22], [0.42, 17], [0.7, 23], [0.9, 28], [1.0, 26], [1.08, 12],
];

export function frontFigure(p: FrontPose, glow: ReadonlySet<Segment> = new Set()): Shape[] {
  const u = fromUp(p.torso ?? 0);
  const s: Vec = [u[1], -u[0]]; // toward screen right
  const k = p.torsoScale ?? 1;
  const base = onTorso(p.hip, u, s);
  const at = (t: number, off: number): Vec => base(t * k, off);
  const lift = scale(u, p.shrug ?? 0);
  const shoulders: readonly [Vec, Vec] = [add(at(0.94, -BODY.shoulderHalf), lift), add(at(0.94, BODY.shoulderHalf), lift)];
  const hips: readonly [Vec, Vec] = [at(0, -BODY.hipHalf), at(0, BODY.hipHalf)];
  const sides: readonly [Vec, Vec] = [scale(s, -1), s];
  const [elL, elR] = pair(p.elbows ?? 'out');
  const [knL, knR] = pair(p.knees ?? 'out');
  const elbows = [elL, elR] as const;
  const knees = [knL, knR] as const;
  const legs = [0, 1].map((i) => limb(hips[i]!, p.feet[i]!, BODY.thigh * (p.thighScale ?? 1), BODY.shin, hintVec(knees[i]!, [0, 0], sides[i]!)));
  const arms = [0, 1].map((i) => limb(shoulders[i]!, p.hands[i]!, BODY.upperArm, BODY.forearm, hintVec(elbows[i]!, [0, 0], sides[i]!)));
  const outline = [...FRONT_PROFILE.map(([t, w]) => at(t, w)), ...[...FRONT_PROFILE].reverse().map(([t, w]) => at(t, -w))];
  const legShape = (i: number): Shape[] => {
    const leg = legs[i]!;
    const toe = add(leg.end, [sides[i]![0] * 5, -BODY.ankle + 2]);
    return [
      capsule(leg.end, toe, 7, 6, 'body'),
      capsule(leg.joint, leg.end, 10, 6.5, tone('body', glow.has('shin'))),
      capsule(hips[i]!, leg.joint, 14, 10, tone('body', glow.has('thigh'))),
    ];
  };
  const patches: Shape[] = [];
  if (glow.has('chest')) patches.push(...[-1, 1].map((k) => poly([at(0.66, 2 * k), at(0.68, 21 * k), at(0.86, 24 * k), at(0.9, 4 * k)], 'target', true, true)));
  if (glow.has('abs')) patches.push(poly([at(0.16, -9), at(0.56, -11), at(0.56, 11), at(0.16, 9)], 'target', true, true));
  if (glow.has('lats')) patches.push(...[-1, 1].map((k) => poly([at(0.5, 15 * k), at(0.82, 26 * k), at(0.66, 20 * k)], 'target', true, true)));
  if (glow.has('upperBack') || glow.has('traps')) patches.push(poly([at(0.82, -18), at(1.04, -10), at(1.04, 10), at(0.82, 18)], 'target', true, true));
  const neckTop = add(at(1.06, 0), scale(u, BODY.neck - 4));
  return [
    ...legShape(0), ...legShape(1),
    poly(outline, 'body', true, true),
    ...patches,
    capsule(at(1.0, 0), neckTop, 7, 6.5, 'body'),
    circle(add(neckTop, scale(u, BODY.headR * 0.85)), BODY.headR, 'body'),
    arc(add(neckTop, scale(u, BODY.headR * 0.85)), BODY.headR - 4, 25, 155, 'hair'),
    ...(glow.has('delts') ? shoulders.map((sh) => circle(sh, 11, 'target')) : []),
    ...armShapes(shoulders[0], arms[0]!, 'body', glow),
    ...armShapes(shoulders[1], arms[1]!, 'body', glow),
  ];
}

export const figure = (p: Pose, glow: ReadonlySet<Segment> = new Set()): Shape[] =>
  (p.view === 'front' ? frontFigure(p, glow) : sideFigure(p as SidePose, glow));

/** Key joints, used to find what moves most between two poses (for the motion arrow). */
export function keyPoints(p: Pose): Record<'handN' | 'handF' | 'footN' | 'footF' | 'hip' | 'shoulder', Vec> {
  const [hN, hF] = pairVec(p.hands);
  const [fN, fF] = pairVec(p.feet);
  const u = fromUp(p.torso ?? 0);
  return { handN: hN, handF: hF, footN: fN, footF: fF, hip: p.hip, shoulder: add(p.hip, scale(u, BODY.torso)) };
}

export const mid = (a: Vec, b: Vec): Vec => lerp(a, b, 0.5);
