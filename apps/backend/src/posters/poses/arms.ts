// Arm families: curls and triceps extensions.
import { add, type Vec } from '../geometry.js';
import type { SidePose } from '../figure.js';
import { backPad, bench, cable, dumbbell, plate, seat } from '../equipment.js';
import { capsule, slab } from '../shapes.js';
import type { Scene } from '../scene.js';
import { along, frame, scene, shoulderOf, stand, STAND_HIP } from './kit.js';

export type CurlTool = 'dumbbell' | 'barbell' | 'cable' | 'hammer';

/** Standing curl: elbows pinned at the sides, hands curl from thighs to shoulders. */
export function curl(tool: CurlTool): Scene {
  const low: Vec = [12, 144];
  const high: Vec = [30, 222];
  const gear = (h: Vec) => (tool === 'barbell' ? plate(h, 28) : tool === 'cable' ? [] : dumbbell(h, tool === 'hammer' ? 80 : 0));
  const towers = (h: Vec) => (tool === 'cable' ? cable(150, [150, 26], h, 280, 'bar') : []);
  const pose = (h: Vec, el: 'back' | 'down'): SidePose => stand({ hands: h, elbows: el, feet: [[16, 8], [-10, 8]] });
  return scene(frame(pose(low, 'back'), towers(low), gear(low)), frame(pose(high, 'back'), towers(high), gear(high)), { arrowBend: 0.3 });
}

export function preacherCurl(): Scene {
  const hip: Vec = [0, 62];
  const S = shoulderOf(hip, 10);
  const elbow = along(S, 140, 50);
  const low = along(elbow, 128, 46);
  const high = along(elbow, 18, 46);
  const pad = slab(add(elbow, [-4, -16]), 74, 12, -50, 'padFill');
  const pose = (h: Vec): SidePose => ({ hip, torso: 10, hands: h, feet: [64, 8], knees: 'up', elbows: 'down' });
  const fixed = [...seat(hip, 52, 14), pad, capsule([60, 70], [60, 10], 4, 4, 'gear')];
  return scene(frame(pose(low), fixed, plate(low, 24)), frame(pose(high), fixed, plate(high, 24)), { arrowBend: -0.3 });
}

export function inclineCurl(): Scene {
  const hip: Vec = [0, 60];
  const torso = -42;
  const S = shoulderOf(hip, torso);
  const low = add(S, [-2, -96]);
  const elbow = add(S, [-2, -50]);
  const high = add(elbow, [30, 36]);
  const back = [...seat(hip, 56, 14), backPad(hip, torso, 0, 120)];
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: h, feet: [70, 8], knees: 'up', elbows: 'back' });
  return scene(frame(pose(low), back, dumbbell(low)), frame(pose(high), back, dumbbell(high)), { arrowBend: 0.3 });
}

export function concentrationCurl(): Scene {
  const hip: Vec = [0, 58];
  const torso = 40;
  const S = shoulderOf(hip, torso);
  const low = add(S, [10, -92]);
  const high = add(S, [8, -10]);
  const b = bench(-90, 40, 46);
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: [h, along(S, 160, 70)], feet: [80, 8], knees: 'up', elbows: ['back', 'front'] });
  return scene(frame(pose(low), b, dumbbell(low)), frame(pose(high), b, dumbbell(high)), { arrowBend: -0.3 });
}

export function pushdown(handle: 'bar' | 'rope'): Scene {
  const torso = 10;
  const S = shoulderOf(STAND_HIP, torso);
  const high = add(S, [30, -36]);
  const low = add(S, [18, -96]);
  const wire = (h: Vec) => cable(110, [110, 330], h, 340, handle);
  const pose = (h: Vec): SidePose => stand({ torso, hands: h, elbows: 'back', feet: [[16, 8], [-14, 8]] });
  return scene(frame(pose(high), wire(high)), frame(pose(low), wire(low)), { arrowBend: 0.25 });
}

export function skullCrusher(): Scene {
  const hip: Vec = [0, 60];
  const torso = -90;
  const S = shoulderOf(hip, torso);
  const top = along(S, -12, 96);
  const bottom: Vec = [S[0] - 40, S[1] + 40];
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: h, feet: [64, 8], knees: 'up', elbows: 'up' });
  const b = bench(-150, 40);
  return scene(frame(pose(top), b, plate(top, 26)), frame(pose(bottom), b, plate(bottom, 26)), { arrowBend: 0.3 });
}

export function overheadExtension(): Scene {
  const S = shoulderOf(STAND_HIP, 0);
  const top = add(S, [6, 98]);
  const bottom = add(S, [-24, 46]);
  const pose = (h: Vec): SidePose => stand({ hands: h, elbows: 'up', feet: [[18, 8], [-12, 8]] });
  return scene(frame(pose(bottom), [], dumbbell(bottom, 90)), frame(pose(top), [], dumbbell(top, 90)), { arrowBend: -0.3 });
}

export function kickback(): Scene {
  const hip: Vec = [-10, 140];
  const torso = 62;
  const S = shoulderOf(hip, torso);
  const elbow = along(S, torso + 180, 50);
  const bent = add(elbow, [4, -48]);
  const straight = along(S, torso + 180, 98);
  const support: Vec = [90, 52];
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: [h, support], feet: [[10, 8], [-30, 8]], elbows: ['up', 'back'], head: -20 });
  const b = bench(40, 200, 50);
  return scene(frame(pose(bent), b, dumbbell(bent, 90)), frame(pose(straight), b, dumbbell(straight, 90)), { arrowBend: 0.3 });
}
