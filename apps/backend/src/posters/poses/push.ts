// Pressing families: bench presses, push-ups, dips, flys, overhead presses and raises.
import { add, type Vec } from '../geometry.js';
import type { FrontPose, SidePose } from '../figure.js';
import { backPad, barbellFront, bench, cable, dumbbellEnd, frame as machineFrame, landmine, lever, plate, pullupBar, seat } from '../equipment.js';
import { capsule, rect } from '../shapes.js';
import type { Scene } from '../scene.js';
import { along, FEET, frame, held, mirrored, scene, shoulderOf, stand, standFront, STAND_HIP, straightBody } from './kit.js';


const BENCH_TORSO = { flat: -90, incline: -60, decline: -108 } as const;

/** Chest point a bar touches at the bottom of a press. */
const chestPoint = (hip: Vec, torso: number, lift = 26): Vec => along(along(hip, torso, 66), torso + 90, lift);

export function benchPress(angle: keyof typeof BENCH_TORSO, tool: 'barbell' | 'dumbbell'): Scene {
  const torso = BENCH_TORSO[angle];
  const hip: Vec = angle === 'decline' ? [0, 80] : [0, 60];
  const S = shoulderOf(hip, torso);
  const top = along(S, angle === 'incline' ? -6 : 0, 97);
  const bottom = chestPoint(hip, torso, tool === 'dumbbell' ? 30 : 26);
  const feet: Vec = angle === 'decline' ? [62, 52] : [64, 8];
  const base: Omit<SidePose, 'hands'> = { hip, torso, feet, knees: 'up', elbows: 'down', head: angle === 'flat' ? 0 : 0 };
  const back = angle === 'flat'
    ? bench(-150, 40)
    : [...seat(hip, 56, 15), backPad(hip, torso, 4, 118), rect(-120, 0, 8, 60, 'gear'),
      ...(angle === 'decline' ? [capsule([62, 40], [62, 0], 4, 4, 'gear'), capsule([56, 64], [70, 64], 9, 9, 'padFill')] : [])];
  const dbDeg = 0;
  return scene(
    frame({ ...base, hands: bottom }, back, held(tool, bottom, dbDeg)),
    frame({ ...base, hands: top }, back, held(tool, top, dbDeg)),
  );
}

export function machineChestPress(): Scene {
  const hip: Vec = [0, 62];
  const torso = -4;
  const S = shoulderOf(hip, torso);
  const start = add(S, [26, -18]);
  const end = add(S, [96, -14]);
  const back = [...seat(hip, 56, 16), backPad(hip, torso, 0, 110), ...machineFrame(-40, 250)];
  const base: Omit<SidePose, 'hands'> = { hip, torso, feet: [66, 8], knees: 'up', elbows: 'down' };
  return scene(
    frame({ ...base, hands: start }, [...back, ...lever([-20, 220], start, 'handle')]),
    frame({ ...base, hands: end, elbows: 'down' }, [...back, ...lever([-20, 220], end, 'handle')]),
  );
}

/** Push-ups: optional feet on a bench (decline) or hands close (diamond). */
export function pushUp(variant: 'floor' | 'decline' = 'floor'): Scene {
  const ankle: Vec = variant === 'decline' ? [-200, 54] : [-200, 14];
  const top = straightBody(ankle, 108);
  const bottom = straightBody(ankle, 44);
  const hands: Vec = [top.shoulder[0] + 2, 7];
  const back = variant === 'decline' ? bench(-260, -170) : [];
  const pose = (b: typeof top): SidePose => ({ hip: b.hip, torso: b.torso, hands, feet: ankle, elbows: 'back', knees: 'down', footAngle: -75, head: -10 });
  return scene(frame(pose(top), back), frame(pose(bottom), back), { arrow: [add(top.shoulder, [0, 30]), add(bottom.shoulder, [0, 30])] });
}

export function chestDip(): Scene {
  const hands: Vec = [0, 236];
  const top = { S: add(hands, [-4, 98]), torso: 18 };
  const bottom = { S: add(hands, [-24, 42]), torso: 32 };
  const pose = (p: typeof top): SidePose => {
    const hip = along(p.S, p.torso + 180, 88);
    return { hip, torso: p.torso, hands, feet: add(hip, [-40, -126]), knees: 'front', elbows: 'back', footAngle: -40 };
  };
  const bars = [rect(-80, 0, 8, 232, 'gearSoft'), rect(72, 0, 8, 232, 'gearSoft'), capsule([-86, 230], [86, 230], 5, 5, 'gear')];
  return scene(frame(pose(top), bars), frame(pose(bottom), bars), { arrow: [add(top.S, [40, 0]), add(bottom.S, [40, 0])] });
}

export function benchDip(): Scene {
  const hands: Vec = [-34, 48];
  const pose = (shoulderY: number): SidePose => {
    const S: Vec = [-22, shoulderY];
    const hip = along(S, 175, 88);
    return { hip, torso: -5, hands, feet: [118, 8], knees: 'up', elbows: 'back' };
  };
  const b = bench(-190, -24);
  return scene(frame(pose(148), b), frame(pose(98), b));
}

type FlyStyle = 'dumbbell' | 'machine' | 'cable-mid' | 'cable-high' | 'cable-low';

/** Front view: arms open wide, then hug together in front of the chest. */
export function fly(style: FlyStyle): Scene {
  const lying = style === 'dumbbell';
  const seated = style === 'machine';
  const hip: Vec = seated ? [0, 64] : STAND_HIP;
  const shoulderY = hip[1] + 83;
  const feet: readonly [Vec, Vec] = seated ? [[-26, 8], [26, 8]] : [[-18, 8], [18, 8]];
  const wideY = style === 'cable-high' ? shoulderY + 30 : style === 'cable-low' ? shoulderY - 70 : shoulderY - 8;
  const togetherY = style === 'cable-high' ? hip[1] + 10 : style === 'cable-low' ? shoulderY + 22 : shoulderY - 14;
  const pose = (hands: readonly [Vec, Vec]): FrontPose => ({ view: 'front', hip, hands, feet, elbows: 'down', knees: 'out', thighScale: seated ? 0.3 : 1 });
  const wide = mirrored([126, wideY]);
  const together = mirrored([14, togetherY]);
  const towers = (h: readonly [Vec, Vec]) => {
    if (!style.startsWith('cable')) return [];
    const py = style === 'cable-high' ? 300 : style === 'cable-low' ? 24 : 236;
    return [...cable(-190, [-190, py], h[0], 320), ...cable(190, [190, py], h[1], 320)];
  };
  const fixed = lying
    ? [rect(-34, 40, 68, 210, 'padFill')]
    : seated ? [...seat(hip, 70, 18), rect(-26, hip[1] - 4, 52, 150, 'padFill'), ...machineFrame(0, 320, 30)] : [];
  const tools = (h: readonly [Vec, Vec]) => (lying ? h.flatMap((p) => dumbbellEnd(p)) : seated ? h.flatMap((p) => [capsule(add(p, [0, -22]), add(p, [0, 22]), 9, 9, 'padFill')]) : []);
  return scene(
    frame(pose(wide), [...fixed, ...towers(wide)], tools(wide)),
    frame(pose(together), [...fixed, ...towers(together)], tools(together)),
    { ground: lying ? null : 0, arrow: [wide[1], together[1]], arrowBend: style === 'cable-high' ? -0.2 : 0.2 },
  );
}

export function overheadPress(tool: 'barbell' | 'dumbbell', seated: boolean, start: 'shoulder' | 'front' = 'shoulder'): Scene {
  const hip: Vec = seated ? [0, 60] : STAND_HIP;
  const torso = seated ? -6 : 0;
  const S = shoulderOf(hip, torso);
  const low = start === 'front' ? add(S, [22, 10]) : add(S, [12, -6]);
  const high = add(S, [6, 98]);
  const base: Omit<SidePose, 'hands'> = seated
    ? { hip, torso, feet: [66, 8], knees: 'up', elbows: start === 'front' ? 'down' : 'front' }
    : { hip, torso, feet: FEET, elbows: 'front' };
  const back = seated ? [...seat(hip, 56, 14), backPad(hip, torso, 0, 112)] : [];
  return scene(frame({ ...base, hands: low }, back, held(tool, low)), frame({ ...base, hands: high }, back, held(tool, high)));
}

export function machineShoulderPress(): Scene {
  const hip: Vec = [0, 60];
  const torso = -8;
  const S = shoulderOf(hip, torso);
  const low = add(S, [12, -4]);
  const high = add(S, [10, 94]);
  const back = [...seat(hip, 56, 14), backPad(hip, torso, 0, 116), ...machineFrame(-50, 330)];
  const base: Omit<SidePose, 'hands'> = { hip, torso, feet: [66, 8], knees: 'up', elbows: 'front' };
  return scene(frame({ ...base, hands: low }, [...back, ...lever([-50, 300], low, 'handle')]), frame({ ...base, hands: high }, [...back, ...lever([-50, 300], high, 'handle')]));
}

export function pushPress(): Scene {
  const dipHip: Vec = [-8, 132];
  const S0 = shoulderOf(dipHip, 4);
  const S1 = shoulderOf(STAND_HIP, 0);
  const rackHand = add(S0, [14, -6]);
  const top = add(S1, [6, 98]);
  return scene(
    frame({ hip: dipHip, torso: 4, hands: rackHand, feet: FEET, elbows: 'front' }, [], plate(rackHand, 30)),
    frame({ hip: STAND_HIP, torso: 0, hands: top, feet: FEET }, [], plate(top, 30)),
  );
}

export function landminePress(): Scene {
  const S = shoulderOf(STAND_HIP, 8);
  const low = add(S, [16, -8]);
  const high = along(S, 48, 96);
  const pose = (h: Vec): SidePose => ({ hip: STAND_HIP, torso: 8, hands: h, feet: [[40, 8], [-40, 8]], elbows: 'down' });
  return scene(frame(pose(low), [], landmine([-170, 8], low)), frame(pose(high), [], landmine([-170, 8], high)));
}

/** Side view: straight arms raise in front to eye level. */
export function frontRaise(): Scene {
  const S = shoulderOf(STAND_HIP, 0);
  const low: Vec = [22, 146];
  const high = along(S, 82, 99);
  return scene(frame(stand({ hands: low, elbows: 'back' }), [], held('dumbbell', low)), frame(stand({ hands: high, elbows: 'down' }), [], held('dumbbell', high)), { arrowBend: 0.25 });
}

/** Front view: arms rise out to the sides to shoulder height. */
export function lateralRaise(withCable = false): Scene {
  const startR: Vec = withCable ? [-8, 150] : [34, 140];
  const endR: Vec = [126, 236];
  const restL: Vec = withCable ? [-34, 140] : [-34, 140];
  const handsStart: readonly [Vec, Vec] = withCable ? [restL, startR] : mirrored(startR);
  const handsEnd: readonly [Vec, Vec] = withCable ? [restL, endR] : mirrored(endR);
  const props = (h: readonly [Vec, Vec]) => (withCable ? cable(-170, [-170, 24], h[1], 300) : []);
  const tools = (h: readonly [Vec, Vec]) => (withCable ? [] : h.flatMap((p) => dumbbellEnd(p)));
  return scene(
    frame(standFront({ hands: handsStart, elbows: 'out' }), props(handsStart), tools(handsStart)),
    frame(standFront({ hands: handsEnd, elbows: 'down' }), props(handsEnd), tools(handsEnd)),
    { arrow: [startR, endR], arrowBend: 0.25 },
  );
}

/** Front view, hinged forward (torso foreshortened): arms sweep out wide. */
export function rearDeltFly(): Scene {
  const hip: Vec = [0, 148];
  const low = mirrored([20, 122]);
  const wide = mirrored([118, 176]);
  const pose = (h: readonly [Vec, Vec]): FrontPose => ({ view: 'front', hip, torsoScale: 0.6, hands: h, feet: [[-22, 8], [22, 8]], elbows: 'down', knees: 'out' });
  return scene(frame(pose(low), [], low.flatMap((p) => dumbbellEnd(p))), frame(pose(wide), [], wide.flatMap((p) => dumbbellEnd(p))), { arrow: [low[1], wide[1]], arrowBend: 0.3 });
}

/** Front view of the seated machine (seen from behind): arms sweep back wide. */
export function reversePecDeck(): Scene {
  const hip: Vec = [0, 66];
  const shoulderY = hip[1] + 83;
  const together = mirrored([16, shoulderY - 6]);
  const wide = mirrored([126, shoulderY - 6]);
  const fixed = [...seat(hip, 70, 18), ...machineFrame(0, 320, 30)];
  const pose = (h: readonly [Vec, Vec]): FrontPose => ({ view: 'front', hip, hands: h, feet: [[-26, 8], [26, 8]], elbows: 'down', knees: 'out', thighScale: 0.3 });
  const pads = (h: readonly [Vec, Vec]) => h.map((p) => capsule(add(p, [0, -20]), add(p, [0, 20]), 8, 8, 'padFill'));
  return scene(frame(pose(together), fixed, pads(together)), frame(pose(wide), fixed, pads(wide)), { arrow: [together[1], wide[1]], arrowBend: 0.2 });
}

export function facePull(): Scene {
  const S = shoulderOf(STAND_HIP, -4);
  const far = add(S, [94, 8]);
  const near = add(S, [16, 26]);
  const tower = (h: Vec) => cable(170, [170, 268], h, 320, 'rope');
  return scene(frame(stand({ torso: -4, hands: far, elbows: 'down', feet: [[30, 8], [-20, 8]] }), tower(far)), frame(stand({ torso: -4, hands: near, elbows: 'up', feet: [[30, 8], [-20, 8]] }), tower(near)));
}

export function uprightRow(): Scene {
  const low: Vec = [18, 150];
  const high: Vec = [24, 214];
  return scene(frame(stand({ hands: low }), [], plate(low, 30)), frame(stand({ hands: high, elbows: 'up' }), [], plate(high, 30)));
}

/** Front view: shoulders lift straight up toward the ears. */
export function shrug(): Scene {
  const low = mirrored([34, 140]);
  const high = mirrored([34, 154]);
  return scene(
    frame(standFront({ hands: low, elbows: 'out' }), [], barbellFront(140)),
    frame(standFront({ hands: high, shrug: 14, elbows: 'out' }), [], barbellFront(154)),
    { arrow: [[60, 236], [60, 262]] },
  );
}

