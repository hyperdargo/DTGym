// Pulling families: rows, pulldowns, pull-ups.
import { add, type Vec } from '../geometry.js';
import type { SidePose } from '../figure.js';
import { bench, cable, dumbbell, frame as machineFrame, landmine, plate, pullupBar, seat } from '../equipment.js';
import { capsule, rect } from '../shapes.js';
import type { Scene } from '../scene.js';
import { along, frame, scene, shoulderOf, straightBody } from './kit.js';

/** Hinged row: the weight hangs under the shoulders, then rows to the lower ribs. */
export function bentOverRow(tool: 'barbell' | 'tbar'): Scene {
  const hip: Vec = [-20, 136];
  const torso = 68;
  const S = shoulderOf(hip, torso);
  const hang = add(S, [4, -96]);
  const pulled = along(along(hip, torso, 34), torso + 90, 24);
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: h, feet: [8, 8], elbows: 'up', head: -25 });
  const gear = (h: Vec) => (tool === 'barbell' ? plate(h, 30) : landmine([-230, 8], h, 26));
  return scene(frame(pose(hang), [], gear(hang)), frame(pose(pulled), [], gear(pulled)));
}

export function oneArmRow(): Scene {
  const hip: Vec = [-40, 122];
  const torso = 76;
  const S = shoulderOf(hip, torso);
  const support: Vec = [56, 52];
  const hang = add(S, [2, -94]);
  const pulled = along(along(hip, torso, 20), torso + 90, 18);
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: [h, support], feet: [[-74, 8], [-110, 58]], knees: ['front', 'down'], footAngle: [0, 180], elbows: ['up', 'back'], head: -20 });
  const b = bench(-140, 90, 50);
  return scene(frame(pose(hang), b, dumbbell(hang, 0)), frame(pose(pulled), b, dumbbell(pulled, 0)));
}

export function seatedCableRow(): Scene {
  const hip: Vec = [0, 52];
  const reach = { torso: 16, hands: along(shoulderOf(hip, 16), 100, 94) };
  const pull = { torso: -4, hands: along(along(hip, -4, 44), 86, 30) };
  const pose = (p: typeof reach): SidePose => ({ hip, torso: p.torso, hands: p.hands, feet: [118, 30], knees: 'up', elbows: 'down', footAngle: 70 });
  const props = (h: Vec) => [...seat(hip, 70, 12), rect(126, 0, 12, 60, 'gear'), ...cable(220, [220, 70], h, 140, 'grip')];
  return scene(frame(pose(reach), props(reach.hands)), frame(pose(pull), props(pull.hands)));
}

export function machineRow(): Scene {
  const hip: Vec = [0, 62];
  const torso = 6;
  const S = shoulderOf(hip, torso);
  const reach = add(S, [98, -12]);
  const pulled = add(S, [22, -30]);
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: h, feet: [66, 8], knees: 'up', elbows: 'down' });
  const fixed = [...seat(hip, 56, 14), capsule([40, 90], [40, 160], 10, 10, 'padFill'), capsule([40, 90], [40, 20], 4, 4, 'gear'), ...machineFrame(150, 260)];
  return scene(frame(pose(reach), fixed, [capsule([150, 200], reach, 4, 4, 'gear')]), frame(pose(pulled), fixed, [capsule([150, 200], pulled, 4, 4, 'gear')]));
}

/** Body straight under a low bar, pulling the chest up to it. Head toward -x (lying face up). */
export function invertedRow(): Scene {
  const ankle: Vec = [200, 14];
  const low = straightBody(ankle, 56, -1);
  const high = straightBody(ankle, 128, -1);
  const bar: Vec = [high.shoulder[0] - 8, 150];
  const pose = (b: typeof low): SidePose => ({ hip: b.hip, torso: b.torso, hands: bar, feet: ankle, elbows: 'down', knees: 'up', footAngle: 80 });
  const post = bar[0] - 34;
  const rackShapes = pullupBar(bar, post);
  return scene(frame(pose(low), rackShapes), frame(pose(high), rackShapes), { arrow: [add(low.shoulder, [30, 20]), add(high.shoulder, [30, 20])] });
}

export function latPulldown(): Scene {
  const hip: Vec = [0, 60];
  const torso = -12;
  const S = shoulderOf(hip, torso);
  const up = add(S, [14, 96]);
  const down = add(S, [24, 6]);
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: h, feet: [62, 8], knees: 'up', elbows: 'back' });
  const fixed = [...seat(hip, 56, 14), capsule([34, 88], [70, 88], 9, 9, 'padFill'), capsule([52, 88], [52, 20], 4, 4, 'gear'), ...machineFrame(-90, 320)];
  const wire = (h: Vec) => cable(-90, [h[0] - 6, 316], h, 320, 'bar');
  return scene(frame(pose(up), [...fixed, ...wire(up)]), frame(pose(down), [...fixed, ...wire(down)]), { arrow: [up, add(down, [0, 20])] });
}

export function straightArmPulldown(): Scene {
  const hip: Vec = [0, 150];
  const torso = 22;
  const S = shoulderOf(hip, torso);
  const up = along(S, 62, 98);
  const down = along(S, 168, 98);
  const pose = (h: Vec): SidePose => ({ hip, torso, hands: h, feet: [[14, 8], [-24, 8]], elbows: 'up' });
  const wire = (h: Vec) => cable(190, [190, 330], h, 340, 'bar');
  return scene(frame(pose(up), wire(up)), frame(pose(down), wire(down)), { arrowBend: -0.25 });
}

/** Dead hang, then pull until the chin clears the bar. */
export function pullUp(): Scene {
  const bar: Vec = [10, 410];
  const hang: SidePose = { hip: [2, 220], torso: -4, hands: bar, feet: [[-8, 84], [-8, 84]], knees: 'back', elbows: 'back', footAngle: -60 };
  const top: SidePose = { hip: [10, 294], torso: -8, hands: bar, feet: [[0, 156], [0, 156]], knees: 'back', elbows: 'down', footAngle: -60 };
  const props = pullupBar(bar, -110);
  return scene(frame(hang, props), frame(top, props), { arrow: [[70, 290], [70, 370]] });
}
