// Core and mobility families.
import { add, type Vec } from '../geometry.js';
import type { FrontPose, SidePose } from '../figure.js';
import { cable, frame as machineFrame, mat, pullupBar, wheel } from '../equipment.js';
import type { Scene } from '../scene.js';
import { along, frame, scene, shoulderOf, straightBody } from './kit.js';

const MAT = [mat(-240, 240)];

/** Forearm plank (hold). */
export function plank(): Scene {
  const ankle: Vec = [-200, 14];
  const b = straightBody(ankle, 62);
  const elbowX = b.shoulder[0];
  const pose: SidePose = { hip: b.hip, torso: b.torso, hands: [elbowX + 44, 9], feet: ankle, elbows: 'down', knees: 'down', footAngle: -75, head: -5 };
  return scene({ pose, props: { back: MAT } }, undefined);
}

/** Front view: body lies on its side, propped on one forearm, hips lifted. */
export function sidePlank(): Scene {
  const pose: FrontPose = { view: 'front', hip: [0, 62], torso: 72, hands: [[150, 9], [72, 200]], feet: [[-146, 14], [-146, 24]], elbows: ['down', 'out'], knees: 'out' };
  return scene({ pose, props: { back: MAT } }, undefined);
}

export function crunch(): Scene {
  const hip: Vec = [0, 20];
  const flat: SidePose = { hip, torso: -90, hands: along(along(hip, -90, 60), 0, 24), feet: [74, 8], knees: 'up', elbows: 'up' };
  const up: SidePose = { hip, torso: -58, spine: 12, head: 14, hands: along(along(hip, -58, 62), 32, 24), feet: [74, 8], knees: 'up', elbows: 'up' };
  return scene(frame(flat, MAT), frame(up, MAT), { arrowBend: -0.3, arrow: [shoulderOf(hip, -90), shoulderOf(hip, -58)] });
}

export function cableCrunch(): Scene {
  const knee: Vec = [0, 12];
  const hip: Vec = [4, 84];
  const wire = (h: Vec) => cable(170, [170, 320], h, 330, 'rope');
  const tall: SidePose = { hip, torso: 22, hands: add(shoulderOf(hip, 22), [12, 18]), feet: [-70, 14], knees: 'down', footAngle: 180, elbows: 'down' };
  const curled: SidePose = { hip, torso: 92, spine: 16, head: 10, hands: add(shoulderOf(hip, 92), [-4, 22]), feet: [-70, 14], knees: 'down', footAngle: 180, elbows: 'down' };
  void knee;
  return scene(frame(tall, wire(tall.hands as Vec)), frame(curled, wire(curled.hands as Vec)), { arrowBend: 0.3, arrow: [shoulderOf(hip, 22), shoulderOf(hip, 92)] });
}

/** Front view, sitting leaned back: hands carry the weight from one hip to the other. */
export function russianTwist(): Scene {
  // A short mat keeps the seated figure large; a bigger lean and hands well to the side show the turn.
  const shortMat = [mat(-110, 110)];
  const pose = (side: 1 | -1): FrontPose => ({ view: 'front', hip: [0, 30], torso: side * 18, torsoScale: 0.82, hands: [[side * 66 - 12, 66], [side * 66 + 12, 66]], feet: [[-26, 62], [26, 62]], knees: 'out', elbows: 'down' });
  return scene(frame(pose(-1), shortMat), frame(pose(1), shortMat), { arrow: [[-66, 46], [66, 46]], arrowBend: 0.3 });
}

export function abWheel(): Scene {
  const ankle: Vec = [-90, 12];
  const knee: Vec = [-20, 10];
  const near: SidePose = { hip: [-14, 84], torso: 52, hands: [60, 22], feet: ankle, knees: 'down', footAngle: 190, elbows: 'down' };
  const farHip = along(knee, 64, 74);
  const far: SidePose = { hip: farHip, torso: 80, hands: [farHip[0] + 170, 22], feet: ankle, knees: 'down', footAngle: 190, elbows: 'down', head: -10 };
  return scene(frame(near, MAT, wheel([60, 18])), frame(far, MAT, wheel([farHip[0] + 170, 18])), { arrow: [[60, 50], [farHip[0] + 150, 50]] });
}

/** Lying, shoulders lifted: one knee in while the other leg extends; then switch. */
export function bicycleCrunch(): Scene {
  const hip: Vec = [0, 16];
  const pose = (tuck: 0 | 1): SidePose => ({
    hip, torso: -66, spine: 8, head: 16, hands: along(shoulderOf(hip, -66), 10, 20),
    feet: tuck === 0 ? [[30, 80], [150, 40]] : [[150, 40], [30, 80]], knees: 'up', elbows: 'up',
  });
  return scene(frame(pose(0), MAT), frame(pose(1), MAT), { arrow: [[150, 70], [60, 110]] });
}

export function deadBug(): Scene {
  const hip: Vec = [0, 18];
  const S = shoulderOf(hip, -90);
  const start: SidePose = { hip, torso: -90, hands: add(S, [0, 96]), feet: [70, 92], knees: 'up', elbows: 'down', footAngle: 0 };
  const reach: SidePose = { hip, torso: -90, hands: [add(S, [-96, 8]), add(S, [0, 96])], feet: [[150, 26], [70, 92]], knees: ['up', 'up'], elbows: 'down', footAngle: [0, 0] };
  return scene(frame(start, MAT), frame(reach, MAT), { arrow: [[70, 92], [150, 30]], arrowBend: -0.2 });
}

export function mountainClimber(): Scene {
  const back: Vec = [-196, 14];
  const b = straightBody(back, 108);
  const hands: Vec = [b.shoulder[0] + 2, 7];
  const pose = (inFoot: 0 | 1): SidePose => ({
    hip: b.hip, torso: b.torso, hands, elbows: 'back', head: -10,
    feet: inFoot === 0 ? [[b.hip[0] + 62, 30], back] : [back, [b.hip[0] + 62, 30]], knees: ['down', 'down'], footAngle: [-60, -75],
  });
  return scene(frame(pose(1), MAT), frame(pose(0), MAT), { arrow: [[b.hip[0] - 80, 20], [b.hip[0] + 50, 40]] });
}

export function pallofPress(): Scene {
  const S = shoulderOf([0, 148], 0);
  const chest = add(S, [24, -30]);
  const out = add(S, [96, -20]);
  const tower = machineFrame(-40, 300, 26);
  const pose = (h: Vec): SidePose => ({ hip: [0, 148], torso: 0, hands: h, feet: [[28, 8], [-18, 8]], elbows: 'down' });
  return scene(frame(pose(chest), tower), frame(pose(out), tower));
}

export function legRaise(): Scene {
  const hip: Vec = [0, 18];
  const pose = (feet: Vec): SidePose => ({ hip, torso: -90, hands: [-30, 8], feet, knees: 'up', elbows: 'down', footAngle: 0 });
  return scene(frame(pose([142, 24]), MAT), frame(pose([20, 160]), MAT), { arrowBend: 0.35 });
}

export function hangingLegRaise(): Scene {
  const bar: Vec = [0, 380];
  const hip: Vec = [-6, 190];
  const props = pullupBar(bar, -120);
  const pose = (feet: Vec, knees: SidePose['knees']): SidePose => ({ hip, torso: -4, hands: bar, feet, knees, elbows: 'back', footAngle: 0 });
  return scene(frame(pose([0, 48], 'front'), props), frame(pose([134, 200], 'up'), props), { arrowBend: 0.35 });
}

/** All fours: round the spine up, then let it sink and lift the chest. */
export function catCow(): Scene {
  const hip: Vec = [0, 88];
  const pose = (spine: number, head: number): SidePose => ({ hip, torso: 90, spine, head, hands: [88, 8], feet: [-70, 12], knees: 'down', footAngle: 190, elbows: 'back' });
  return scene(frame(pose(18, 30), MAT), frame(pose(-14, -35), MAT), { arrow: [[40, 140], [40, 104]] });
}

export function worldsGreatestStretch(): Scene {
  const hip: Vec = [-10, 70];
  const base: SidePose = { hip, torso: 62, hands: [[62, 10], [88, 10]], feet: [[70, 8], [-120, 14]], knees: ['front', 'down'], footAngle: [0, -70], elbows: ['down', 'back'], head: -10 };
  const twist: SidePose = { ...base, torso: 40, hands: [add(shoulderOf(hip, 40), [-6, 98]), [92, 10]], elbows: ['down', 'back'], head: 30 };
  return scene(frame(base, MAT), frame(twist, MAT), { arrowBend: -0.3 });
}
