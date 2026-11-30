// Leg and hinge families: squats, lunges, deadlifts, bridges and leg machines.
import { add, type Vec } from '../geometry.js';
import type { FrontPose, SidePose } from '../figure.js';
import { backPad, barbellFront, bench, box, dumbbell, frame as machineFrame, kettlebell, lever, plate, rack, seat } from '../equipment.js';
import { capsule, rect, slab } from '../shapes.js';
import type { Scene } from '../scene.js';
import { along, FEET, frame, scene, shoulderOf, stand, STAND_HIP } from './kit.js';

export type SquatLoad = 'back' | 'front' | 'goblet' | 'kettlebell' | 'bodyweight';

/** Where the hands and the load sit for a squat at a given hip/torso. */
function squatArms(load: SquatLoad, hip: Vec, torso: number): { hands: Vec; elbows: SidePose['elbows']; gear: ReturnType<typeof plate> } {
  const S = shoulderOf(hip, torso);
  if (load === 'back') {
    const bar = along(along(S, torso - 90, 14), torso + 180, 10);
    return { hands: along(along(S, torso - 90, 4), torso + 180, 6), elbows: 'down', gear: plate(bar, 26) };
  }
  if (load === 'front') {
    // Front rack: hands at the collarbones, upper arms level and pointing forward, bar on the front delts.
    const hands = along(along(S, torso, 8), torso + 90, 10);
    return { hands, elbows: 'front', gear: plate(along(along(S, torso, -4), torso + 90, 22), 24) };
  }
  if (load === 'goblet') {
    const h = along(along(S, torso + 180, 26), torso + 90, 24);
    return { hands: h, elbows: 'down', gear: dumbbell(add(h, [0, -4]), 90) };
  }
  if (load === 'kettlebell') {
    const h = along(along(S, torso + 180, 22), torso + 90, 24);
    return { hands: h, elbows: 'down', gear: kettlebell(add(h, [0, 12])) };
  }
  return { hands: along(S, 90, 96), elbows: 'down', gear: [] };
}

export function squat(load: SquatLoad): Scene {
  const upright = load !== 'back';
  const bottom = { hip: (upright ? [-38, 78] : [-50, 82]) as Vec, torso: upright ? 26 : 40 };
  const pose = (hip: Vec, torso: number): [SidePose, ReturnType<typeof plate>] => {
    const a = squatArms(load, hip, torso);
    return [{ hip, torso, hands: a.hands, feet: FEET, elbows: a.elbows }, a.gear];
  };
  const [p0, g0] = pose(STAND_HIP, 0);
  const [p1, g1] = pose(bottom.hip, bottom.torso);
  return scene(frame(p0, [], g0), frame(p1, [], g1), { arrow: [add(STAND_HIP, [-30, 0]), add(bottom.hip, [-30, 0])] });
}

export function hackSquat(): Scene {
  const top = { hip: [-10, 150] as Vec, torso: -16 };
  const low = { hip: [-54, 92] as Vec, torso: -22 };
  const feet: Vec = [30, 30];
  const fixed = [slab([-20, 16], 120, 10, 12, 'padFill'), backPad([-60, 60], -20, -30, 230, 16)];
  const pose = (p: typeof top): SidePose => ({ hip: p.hip, torso: p.torso, hands: add(shoulderOf(p.hip, p.torso), [10, -6]), feet, elbows: 'down', footAngle: 12 });
  return scene(frame(pose(top), fixed), frame(pose(low), fixed), { arrow: [add(top.hip, [-40, 0]), add(low.hip, [-40, 0])] });
}

export function legPress(): Scene {
  const hip: Vec = [0, 54];
  const torso = -58;
  const bent: Vec = [62, 112];
  const straight: Vec = [116, 156];
  const platform = (f: Vec) => [slab(add(f, [18, -46]), 100, 10, 128 - 90 + 90, 'padFill'), capsule(add(f, [-30, -40]), add(f, [60, 40]), 0, 0, 'gearSoft')];
  const fixed = [...seat(hip, 60, 12), backPad(hip, torso, 0, 110), capsule([20, 40], [220, 200], 4, 4, 'gearSoft')];
  const pose = (f: Vec): SidePose => ({ hip, torso, hands: along(hip, 60, 40), feet: f, knees: 'up', elbows: 'down', footAngle: 40 });
  return scene(frame(pose(bent), [...fixed, ...platform(bent)]), frame(pose(straight), [...fixed, ...platform(straight)]));
}

/** Lunge from standing: `back` steps the rear foot back (reverse lunge), else steps forward. */
export function lunge(reverse: boolean): Scene {
  const startFeet: readonly [Vec, Vec] = reverse ? [[40, 8], [40, 8]] : [[-30, 8], [-30, 8]];
  const startHip: Vec = [reverse ? 34 : -36, STAND_HIP[1]];
  const end: SidePose = { hip: [-6, 92], torso: 2, hands: [[-2, 2 + 40], [-8, 42]], feet: [[44, 8], [-96, 20]], knees: ['front', 'down'], footAngle: [0, -40] };
  const start: SidePose = { hip: startHip, torso: 0, hands: add(startHip, [8, -8]), feet: startFeet };
  const dbs = (p: SidePose) => (Array.isArray(p.hands[0]) ? dumbbell(p.hands[0] as Vec, 90) : dumbbell(p.hands as Vec, 90));
  return scene(frame(start, [], dbs(start)), frame(end, [], dbs(end)), { arrow: [add(startHip, [-40, 0]), add(end.hip, [-40, 0])] });
}

export function splitSquat(): Scene {
  const b = bench(-200, -100, 50);
  const top: SidePose = { hip: [-24, 150], torso: 4, hands: [-18, 52 + 30], feet: [[40, 8], [-118, 60]], knees: ['front', 'down'], footAngle: [0, 160] };
  const low: SidePose = { ...top, hip: [-34, 94], hands: [-28, 38], torso: 10 };
  const fix = (p: SidePose): SidePose => ({ ...p, hands: add(p.hip, [6, -10]) });
  return scene(frame(fix(top), b, dumbbell(add(top.hip, [6, -10]), 90)), frame(fix(low), b, dumbbell(add(low.hip, [6, -10]), 90)), { arrow: [add(top.hip, [-50, 0]), add(low.hip, [-50, 0])] });
}

export function stepUp(): Scene {
  const bx = box(30, 110, 56);
  const start: SidePose = { hip: [-6, 150], torso: 6, hands: [0, 142], feet: [[66, 64], [-20, 8]], knees: ['front', 'front'] };
  const end: SidePose = { hip: [70, 206], torso: 0, hands: [76, 198], feet: [[76, 64], [40, 110]], knees: ['front', 'down'], footAngle: [0, -30] };
  return scene(frame(start, bx, dumbbell(start.hands as Vec, 90)), frame(end, bx, dumbbell(end.hands as Vec, 90)), { arrow: [add(start.hip, [-40, 0]), add(end.hip, [-40, 0])] });
}

/** Hinge patterns. `from` = where the bar starts (floor, knee pins or standing). */
export function hinge(kind: 'deadlift' | 'romanian' | 'rack' | 'goodMorning' | 'kettlebell' ): Scene {
  const standing: SidePose = stand({ hands: [14, 146] });
  if (kind === 'deadlift') {
    const low: SidePose = { hip: [-40, 98], torso: 56, hands: [14, 36], feet: FEET, elbows: 'back', head: -15 };
    return scene(frame(low, [], plate([14, 36], 34)), frame(standing, [], plate([14, 146], 34)), { arrow: [[60, 50], [60, 150]] });
  }
  if (kind === 'rack') {
    const low: SidePose = { hip: [-28, 130], torso: 44, hands: [14, 92], feet: FEET, elbows: 'back', head: -10 };
    const pins = rack(50, 80);
    return scene(frame(low, pins, plate([14, 92], 34)), frame(standing, pins, plate([14, 146], 34)), { arrow: [[70, 100], [70, 150]] });
  }
  if (kind === 'goodMorning') {
    const up = squatArms('back', STAND_HIP, 0);
    const downHip: Vec = [-30, 141];
    const down = squatArms('back', downHip, 78);
    return scene(frame({ hip: STAND_HIP, torso: 0, hands: up.hands, feet: FEET, elbows: 'down' }, [], up.gear), frame({ hip: downHip, torso: 78, hands: down.hands, feet: FEET, elbows: 'down', knees: 'front', head: -20 }, [], down.gear), { arrowBend: 0.3 });
  }
  if (kind === 'kettlebell') {
    const hipLow: Vec = [-34, 132];
    const low: SidePose = { hip: hipLow, torso: 62, hands: [-30, 70], feet: [[16, 8], [16, 8]], elbows: 'back', head: -20 };
    const high: SidePose = { hip: STAND_HIP, torso: -4, hands: along(shoulderOf(STAND_HIP, -4), 92, 98), feet: [[16, 8], [16, 8]], elbows: 'down' };
    return scene(frame(low, [], kettlebell([-30, 70], 150)), frame(high, [], kettlebell(high.hands as Vec, 90)), { arrowBend: 0.35 });
  }
  const hip: Vec = [-42, 144];
  const torso = 72;
  const low: SidePose = { hip, torso, hands: add(shoulderOf(hip, torso), [2, -96]), feet: FEET, elbows: 'back', head: -20 };
  return scene(frame(standing, [], plate([14, 146], 32)), frame(low, [], plate(low.hands as Vec, 32)), { arrow: [[60, 140], [60, 60]] });
}

/** Front view, wide stance, hands inside the knees. */
export function sumoDeadlift(): Scene {
  const feet: readonly [Vec, Vec] = [[-70, 8], [70, 8]];
  const low: FrontPose = { view: 'front', hip: [0, 96], hands: [[-22, 40], [22, 40]], feet, knees: 'out', elbows: 'out' };
  const high: FrontPose = { view: 'front', hip: [0, 146], hands: [[-24, 128], [24, 128]], feet, knees: 'out', elbows: 'out' };
  return scene(frame(low, [], barbellFront(40, 150, 70)), frame(high, [], barbellFront(128, 150, 70)), { arrow: [[110, 70], [110, 140]] });
}

export function backExtension(): Scene {
  const feet: Vec = [-150, 40];
  const hip: Vec = [-20, 128];
  const pad = [slab([-34, 96], 60, 14, 40, 'padFill'), capsule([-150, 28], [-160, 28], 9, 9, 'padFill'), capsule([-150, 20], [10, 90], 4, 4, 'gear'), capsule([-60, 54], [-60, 0], 4, 4, 'gear')];
  const down: SidePose = { hip, torso: 160, hands: along(shoulderOf(hip, 160), 70, 20), feet, elbows: 'back', knees: 'down', head: -10, footAngle: -50 };
  const up: SidePose = { hip, torso: 52, hands: along(shoulderOf(hip, 52), 180, 22), feet, elbows: 'back', knees: 'down', footAngle: -50 };
  return scene(frame(down, pad), frame(up, pad), { arrowBend: 0.3, arrow: [shoulderOf(hip, 160), shoulderOf(hip, 52)] });
}

export function hipThrust(loaded: boolean): Scene {
  const b = loaded ? bench(-200, -40, 46) : [];
  const shoulderLow: Vec = loaded ? [-48, 58] : [-56, 20];
  const low: Vec = loaded ? [30, 34] : [30, 20];
  const high: Vec = loaded ? [32, 96] : [30, 82];
  const torsoOf = (hip: Vec): number => (Math.atan2(shoulderLow[0] - hip[0], shoulderLow[1] - hip[1]) * 180) / Math.PI;
  const pose = (hip: Vec): SidePose => ({ hip, torso: torsoOf(hip), hands: loaded ? along(hip, torsoOf(hip) + 90, 30) : [hip[0] - 50, 8], feet: [104, 8], knees: 'up', elbows: 'up' });
  const bar = (hip: Vec) => (loaded ? plate(along(hip, torsoOf(hip) + 90, 26), 32) : []);
  return scene(frame(pose(low), b, bar(low)), frame(pose(high), b, bar(high)), { arrow: [add(low, [0, -30 + 60]), add(high, [0, 30])] });
}

export function legExtension(): Scene {
  const hip: Vec = [0, 62];
  const knee: Vec = [70, 56];
  const bent = add(knee, [6, -66]);
  const straight = add(knee, [70, 8]);
  const fixed = [...seat(hip, 80, 16), backPad(hip, -8, 0, 110)];
  const pose = (f: Vec): SidePose => ({ hip, torso: -8, hands: [20, 50], feet: f, knees: 'up', elbows: 'down', footAngle: 90 });
  return scene(frame(pose(bent), [...fixed, ...lever(knee, add(bent, [6, 6]))]), frame(pose(straight), [...fixed, ...lever(knee, add(straight, [6, -10]))]), { arrowBend: 0.3 });
}

export function legCurl(): Scene {
  const hip: Vec = [0, 62];
  const knee: Vec = [72, 58];
  const straight = add(knee, [70, 6]);
  const bent = add(knee, [-6, -66]);
  const fixed = [...seat(hip, 80, 16), backPad(hip, -14, 0, 110), capsule([60, 78], [90, 78], 9, 9, 'padFill')];
  const pose = (f: Vec): SidePose => ({ hip, torso: -14, hands: [22, 52], feet: f, knees: 'up', elbows: 'down', footAngle: 90 });
  return scene(frame(pose(straight), [...fixed, ...lever(knee, add(straight, [0, -10]))]), frame(pose(bent), [...fixed, ...lever(knee, add(bent, [10, 0]))]), { arrowBend: -0.3 });
}

export function calfRaise(seated: boolean): Scene {
  const step = rect(-10, 0, 52, 22, 'padFill');
  if (seated) {
    const hip: Vec = [0, 62];
    const pose = (ankleY: number, ang: number): SidePose => ({ hip, torso: 0, hands: [62, 80], feet: [70, ankleY], knees: 'up', footAngle: ang, elbows: 'down' });
    const fixed = [...seat(hip, 56, 14), rect(50, 0, 50, 22, 'padFill')];
    const pad = (y: number) => [capsule([52, y + 70], [92, y + 70], 9, 9, 'padFill')];
    return scene(frame(pose(30, 14), fixed, pad(0)), frame(pose(46, -36), fixed, pad(16)), { arrow: [[110, 40], [110, 70]] });
  }
  const pose = (ankleY: number, ang: number): SidePose => ({ hip: [2, ankleY + 144], torso: 0, hands: add(shoulderOf([2, ankleY + 144], 0), [10, 10]), feet: [6, ankleY], footAngle: ang, elbows: 'down' });
  const pads = (y: number) => [capsule([-8, y + 236], [18, y + 236], 9, 9, 'padFill'), ...machineFrame(-70, 320)];
  return scene(frame(pose(28, 14), [step, ...pads(28)]), frame(pose(46, -36), [step, ...pads(46)]), { arrow: [[60, 80], [60, 120]] });
}

/** Front view, seated: knees press out against the pads. */
export function hipAbduction(): Scene {
  const hip: Vec = [0, 70];
  const pose = (spread: number): FrontPose => ({ view: 'front', hip, hands: [[-46, 74], [46, 74]], feet: [[-spread, 10], [spread, 10]], knees: 'out', elbows: 'out', thighScale: 0.3 });
  const pads = (spread: number) => [-1, 1].map((k) => capsule([k * (spread + 26), 24], [k * (spread + 26), 64], 9, 9, 'padFill'));
  const fixed = [...seat(hip, 80, 16), rect(-28, hip[1] - 6, 56, 140, 'padFill')];
  return scene(frame(pose(22), fixed, pads(22)), frame(pose(64), fixed, pads(64)), { arrow: [[50, 40], [96, 40]] });
}

export function nordicCurl(): Scene {
  const knee: Vec = [0, 12];
  const ankle: Vec = [-70, 14];
  const up: SidePose = { hip: [0, 86], torso: 0, hands: [12, 140], feet: ankle, knees: 'down', footAngle: 190, elbows: 'down' };
  const downHip = along(knee, 60, 74);
  const down: SidePose = { hip: downHip, torso: 60, hands: along(shoulderOf(downHip, 60), 120, 70), feet: ankle, knees: 'down', footAngle: 190, elbows: 'back' };
  const fixed = [rect(-20, 0, 40, 6, 'padFill'), capsule([-74, 26], [-60, 26], 8, 8, 'padFill')];
  return scene(frame(up, fixed), frame(down, fixed), { arrowBend: 0.3, arrow: [shoulderOf(up.hip, 0), shoulderOf(downHip, 60)] });
}

