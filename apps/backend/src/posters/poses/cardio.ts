// Cardio machines and full-body conditioning families.
import { add, type Vec } from '../geometry.js';
import type { FrontPose, SidePose } from '../figure.js';
import { ball, bike, box, dumbbell, kettlebell, plate, rope, rower, sled, stairs, treadmill } from '../equipment.js';
import { capsule, circle, poly, rect } from '../shapes.js';
import type { Scene } from '../scene.js';
import { along, FEET, frame, scene, shoulderOf, stand, STAND_HIP, straightBody } from './kit.js';

/** Two running strides. */
export function run(onTreadmill: boolean): Scene {
  const deck = onTreadmill ? treadmill(-170, 170) : [];
  const y = onTreadmill ? 18 : 0;
  const stride = (k: 1 | -1): SidePose => ({
    hip: [0, 146 + y], torso: 10, head: -6,
    hands: k === 1 ? [[30, 214 + y], [-34, 168 + y]] : [[-34, 168 + y], [30, 214 + y]],
    feet: k === 1 ? [[52, 10 + y], [-70, 56 + y]] : [[-70, 56 + y], [52, 10 + y]],
    knees: ['front', 'down'], elbows: ['down', 'down'], footAngle: k === 1 ? [0, -30] : [-30, 0],
  });
  return scene(frame(stride(1), deck), frame(stride(-1), deck), { arrow: null });
}

export function rowing(): Scene {
  const fixed = rower(-200, 210, 0);
  const seatY = 52;
  const catchPose: SidePose = { hip: [-10, seatY], torso: 26, hands: [118, 96], feet: [100, 40], knees: 'up', elbows: 'down', footAngle: 60 };
  const finish: SidePose = { hip: [-96, seatY], torso: -22, hands: add(shoulderOf([-96, seatY], -22), [26, -30]), feet: [100, 40], knees: 'up', elbows: 'down', footAngle: 60 };
  const handle = (h: Vec) => [capsule(h, [210, 50], 1.2, 1.2, 'cable')];
  return scene(frame(catchPose, fixed, handle(catchPose.hands as Vec)), frame(finish, fixed, handle(finish.hands as Vec)), { arrow: [[-10, 30], [-96, 30]] });
}

export function cycling(): Scene {
  const crank: Vec = [40, 44];
  const fixed = bike([-10, 140], crank, [96, 196]);
  const pose = (a: number): SidePose => {
    const r = (a * Math.PI) / 180;
    const pedal: Vec = add(crank, [Math.cos(r) * 30, Math.sin(r) * 30]);
    const other: Vec = add(crank, [-Math.cos(r) * 30, -Math.sin(r) * 30]);
    return { hip: [-10, 146], torso: 34, hands: [96, 196], feet: [pedal, other], knees: 'front', elbows: 'down', footAngle: [0, 0] };
  };
  return scene(frame(pose(70), fixed), frame(pose(-80), fixed), { arrow: [[100, 100], [100, 20]], arrowBend: -0.4 });
}

export function elliptical(): Scene {
  const pose = (k: 1 | -1): SidePose => ({
    hip: [0, 172], torso: 4,
    hands: k === 1 ? [[40, 230], [-10, 220]] : [[-10, 220], [40, 230]],
    feet: k === 1 ? [[44, 38], [-50, 26]] : [[-50, 26], [44, 38]], knees: 'front', elbows: 'down', footAngle: [0, 0],
  });
  const fixed = [rect(-120, 0, 260, 10, 'gear'), capsule([110, 10], [90, 200], 4, 4, 'gear'), circle([110, 20], 30, 'gearSoft')];
  const arms = (p: SidePose) => (p.hands as readonly Vec[]).map((h) => capsule(h, [70, 60], 3, 3, 'gearSoft'));
  return scene(frame(pose(1), [...fixed, ...arms(pose(1))]), frame(pose(-1), [...fixed, ...arms(pose(-1))]), { arrow: null });
}

export function stairClimber(): Scene {
  const steps = stairs(-60, 4, 30, 40);
  const a: SidePose = { hip: [10, 200], torso: 10, hands: [70, 230], feet: [[56, 98], [-18, 38]], knees: ['front', 'front'], elbows: 'down' };
  const b: SidePose = { hip: [44, 230], torso: 10, hands: [100, 258], feet: [[56, 98], [96, 128]], knees: ['front', 'front'], elbows: 'down' };
  const rail = [capsule([60, 0], [130, 240], 3, 3, 'gearSoft')];
  return scene(frame(a, [...steps, ...rail]), frame(b, [...steps, ...rail]));
}

export function jumpRope(): Scene {
  const hand: Vec = [34, 150];
  const ground: SidePose = { hip: STAND_HIP, torso: 4, hands: hand, feet: [10, 10], elbows: 'back', footAngle: -10 };
  const air: SidePose = { ...ground, hip: add(STAND_HIP, [0, 20]), feet: [10, 30], footAngle: -30 };
  // The rope loop seen from the side: over the head while standing, then passing under the feet in the air.
  const overhead = poly([hand, [-22, 176], [-40, 252], [-6, 304], [40, 278], [52, 206], hand], 'cable', false, true);
  const under = poly([hand, [54, 96], [44, 14], [8, 4], [-30, 16], [-40, 84], [-14, 140], hand], 'cable', false, true);
  return scene(frame(ground, [], [overhead]), frame(air, [], [under]), { arrow: [[78, 40], [78, 70]] });
}

export function burpee(): Scene {
  const ankle: Vec = [-190, 14];
  const b = straightBody(ankle, 44);
  const bottom: SidePose = { hip: b.hip, torso: b.torso, hands: [b.shoulder[0] + 4, 7], feet: ankle, elbows: 'back', knees: 'down', footAngle: -75, head: -10 };
  const jump: SidePose = { hip: add(STAND_HIP, [0, 36]), torso: 0, hands: add(shoulderOf(add(STAND_HIP, [0, 36]), 0), [6, 98]), feet: [6, 44], footAngle: -40 };
  return scene(frame(bottom, []), frame(jump, []), { arrow: [[-40, 60], [-40, 200]] });
}

export function kettlebellSwing(): Scene {
  const low: SidePose = { hip: [-34, 132], torso: 62, hands: [-30, 70], feet: [16, 8], elbows: 'back', head: -20 };
  const highHands = along(shoulderOf(STAND_HIP, -4), 92, 98);
  const high: SidePose = { hip: STAND_HIP, torso: -4, hands: highHands, feet: [16, 8], elbows: 'down' };
  return scene(frame(low, [], kettlebell([-30, 70], 150)), frame(high, [], kettlebell(highHands, 90)), { arrowBend: 0.35 });
}

export function battleRopes(): Scene {
  const hip: Vec = [-24, 118];
  const pose = (h: Vec): SidePose => ({ hip, torso: 20, hands: h, feet: FEET, elbows: 'down' });
  const up: Vec = [60, 190];
  const down: Vec = [56, 112];
  return scene(frame(pose(up), [], [rope(up, 230, 1)]), frame(pose(down), [], [rope(down, 230, -1)]));
}

export function boxJump(): Scene {
  const bx = box(60, 120, 90);
  const load: SidePose = { hip: [-46, 90], torso: 40, hands: [-60, 110], feet: FEET, elbows: 'back' };
  const land: SidePose = { hip: [92, 160], torso: 30, hands: [150, 190], feet: [120, 98], elbows: 'down' };
  return scene(frame(load, bx), frame(land, bx), { arrowBend: 0.4, arrow: [[-40, 140], [100, 220]] });
}

export function jumpingJack(): Scene {
  const closed: FrontPose = { view: 'front', hip: STAND_HIP, hands: [[-40, 148], [40, 148]], feet: [[-14, 8], [14, 8]], elbows: 'out' };
  const open: FrontPose = { view: 'front', hip: add(STAND_HIP, [0, 6]), hands: [[-70, 326], [70, 326]], feet: [[-62, 8], [62, 8]], elbows: 'out', knees: 'out' };
  return scene(frame(closed), frame(open), { arrow: [[60, 160], [100, 320]], arrowBend: 0.3 });
}

export function farmersWalk(): Scene {
  const stride = (k: 1 | -1): SidePose => ({ hip: [0, 148], torso: 0, hands: [6, 146], feet: k === 1 ? [[36, 8], [-30, 14]] : [[-30, 14], [36, 8]], footAngle: k === 1 ? [0, -20] : [-20, 0] });
  return scene(frame(stride(1), [], dumbbell([6, 146], 0, 1.2)), frame(stride(-1), [], dumbbell([6, 146], 0, 1.2)), { arrow: [[-80, 40], [60, 40]] });
}

export function sledPush(): Scene {
  const hip: Vec = [-40, 120];
  const hands: Vec = [110, 160];
  const pose = (k: 1 | -1): SidePose => ({ hip, torso: 56, hands, feet: k === 1 ? [[30, 10], [-130, 20]] : [[-130, 20], [30, 10]], knees: 'front', elbows: 'down', footAngle: k === 1 ? [0, -40] : [-40, 0] });
  return scene(frame(pose(1), [], sled(hands)), frame(pose(-1), [], sled(hands)), { arrow: [[-100, 60], [60, 60]] });
}

export function thruster(): Scene {
  const hipLow: Vec = [-38, 78];
  const S0 = shoulderOf(hipLow, 26);
  const rackHand = along(S0, 26 + 90, 14);
  const top = add(shoulderOf(STAND_HIP, 0), [6, 98]);
  return scene(
    frame({ hip: hipLow, torso: 26, hands: rackHand, feet: FEET, elbows: 'front' }, [], plate(along(S0, 26 + 90, 18), 30)),
    frame({ hip: STAND_HIP, torso: 0, hands: top, feet: FEET }, [], plate(top, 30)),
    { arrow: [[-80, 120], [-80, 240]] },
  );
}

export function cleanAndPress(): Scene {
  const low: SidePose = { hip: [-40, 98], torso: 56, hands: [14, 36], feet: FEET, elbows: 'back', head: -15 };
  const top = add(shoulderOf(STAND_HIP, 0), [6, 98]);
  return scene(frame(low, [], plate([14, 36], 32)), frame(stand({ hands: top }), [], plate(top, 32)), { arrow: [[70, 60], [70, 300]] });
}

export function wallBall(): Scene {
  const hipLow: Vec = [-38, 78];
  const S0 = shoulderOf(hipLow, 24);
  const chest = along(along(S0, 24 + 180, 20), 24 + 90, 26);
  const throwHands = add(shoulderOf(STAND_HIP, 0), [24, 96]);
  const target = [rect(150, 0, 12, 400, 'gearSoft'), rect(138, 330, 24, 40, 'gear')];
  return scene(frame({ hip: hipLow, torso: 24, hands: chest, feet: FEET, elbows: 'down' }, target, ball(add(chest, [6, 0]))), frame(stand({ hands: throwHands }), target, ball(add(throwHands, [50, 60]))), { arrow: [[60, 260], [130, 340]] });
}

