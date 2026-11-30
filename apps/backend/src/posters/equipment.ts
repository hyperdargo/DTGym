// Line-art equipment drawn around the figure, in world space. Each helper returns shapes for
// the layer behind the body (benches, towers) or in front of it (plates, dumbbells).
import { add, fromUp, norm, perp, polar, scale, sub, type Vec } from './geometry.js';
import { arc, capsule, circle, line, poly, rect, slab, type Shape } from './shapes.js';

/** Barbell seen end-on: the near plate with its collar. */
export const plate = (at: Vec, r = 34): Shape[] => [circle(at, r, 'gear'), circle(at, r * 0.62, 'gearSoft'), circle(at, 5, 'gear')];

/** Dumbbell seen from the side, handle centred on the hand. */
export function dumbbell(at: Vec, deg = 0, size = 1): Shape[] {
  const d = polar(deg);
  const head = (k: number) => {
    const c = add(at, scale(d, 17 * k * size));
    return slab(add(c, scale(add(scale(d, -4.5), scale(perp(d), -11)), size)), 9 * size, 22 * size, deg, 'gear');
  };
  return [line(add(at, scale(d, -14 * size)), add(at, scale(d, 14 * size)), 'gear'), head(-1), head(1)];
}

export function kettlebell(hand: Vec, hangDeg = 0): Shape[] {
  const down = scale(fromUp(hangDeg), -1);
  const c = add(hand, scale(down, 22));
  return [arc(add(hand, scale(down, 7)), 10, 0, 360, 'gearSoft'), circle(c, 16, 'gear'), poly([add(c, [-9, -15]), add(c, [9, -15])], 'gear', false)];
}

/** Flat bench pad with legs. `top` is the pad's upper surface height. */
export function bench(x0: number, x1: number, top = 44): Shape[] {
  return [
    rect(x0 + 14, 0, 6, top - 10, 'gear'), rect(x1 - 20, 0, 6, top - 10, 'gear'),
    rect(x0 + 4, 0, 26, 4, 'gear'), rect(x1 - 30, 0, 26, 4, 'gear'),
    rect(x0, top - 10, x1 - x0, 10, 'padFill'),
  ];
}

/** Pad that lies under the back along the torso line (for incline/flat/decline benches). */
export function backPad(hip: Vec, torsoDeg: number, from = -10, length = 110, depth = 15): Shape {
  const u = fromUp(torsoDeg);
  const back = scale([u[1], -u[0]], -1);
  const start = add(add(hip, scale(u, from)), scale(back, depth));
  const deg = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
  return slab(start, length, 10, deg, 'padFill');
}

/** Seat pad under the hips plus a post down to the floor. */
export function seat(hip: Vec, w = 52, drop = 14): Shape[] {
  const top = hip[1] - drop;
  return [rect(hip[0] - 4, 0, 7, top - 9, 'gear'), rect(hip[0] - 22, 0, 44, 4, 'gear'), rect(hip[0] - w / 2, top - 9, w, 9, 'padFill')];
}

/** Cable tower: upright, weight stack, pulley at `pulley`, cable to `hand` with a handle. */
export function cable(towerX: number, pulley: Vec, hand: Vec, height = 300, handle: 'bar' | 'rope' | 'grip' = 'grip'): Shape[] {
  const dir = norm(sub(hand, pulley));
  const handleShape: Shape[] = handle === 'bar'
    ? [capsule(add(hand, scale(perp(dir), -22)), add(hand, scale(perp(dir), 22)), 3.5, 3.5, 'gear')]
    : handle === 'rope'
      ? [capsule(hand, add(hand, scale(dir, 18)), 3, 3, 'gear')]
      : [circle(hand, 9, 'gearSoft')];
  return [
    rect(towerX - 9, 0, 18, height, 'gearSoft'),
    rect(towerX - 22, 0, 44, 70, 'gearSoft'),
    line([towerX - 22, 23], [towerX + 22, 23], 'gearSoft'), line([towerX - 22, 46], [towerX + 22, 46], 'gearSoft'),
    line(pulley, hand, 'cable'),
    circle(pulley, 8, 'gear'),
    ...handleShape,
  ];
}

/** Pull-up bar seen end-on, with an upright behind the figure. */
export function pullupBar(at: Vec, postX: number): Shape[] {
  return [rect(postX - 5, 0, 10, at[1] + 14, 'gearSoft'), line([postX, at[1] + 10], [at[0], at[1] + 10], 'gearSoft'), circle(add(at, [0, 4]), 6, 'gear')];
}

export const box = (x: number, w: number, h: number): Shape[] => [rect(x, 0, w, h, 'padFill'), line([x + 8, h - 8], [x + w - 8, h - 8], 'gearSoft')];

/** Rack pins / safety arms at a height. */
export const rack = (x: number, h: number, top = 300): Shape[] => [rect(x - 5, 0, 10, top, 'gearSoft'), rect(x - 5, h - 4, 46, 8, 'gear')];

/** A pivoting machine arm from `pivot` to a pad or handle at `end`. */
export function lever(pivot: Vec, end: Vec, pad: 'roller' | 'handle' | 'pad' = 'roller'): Shape[] {
  const tip: Shape = pad === 'roller' ? circle(end, 11, 'padFill') : pad === 'handle' ? circle(end, 8, 'gear') : capsule(add(end, [0, -18]), add(end, [0, 18]), 8, 8, 'padFill');
  return [capsule(pivot, end, 4, 4, 'gear'), circle(pivot, 7, 'gear'), tip];
}

/** Upright machine frame behind the figure. */
export const frame = (x: number, h = 260, w = 22): Shape[] => [rect(x - w / 2, 0, w, h, 'gearSoft'), rect(x - 34, 0, 68, 6, 'gearSoft')];

export const mat = (x0: number, x1: number): Shape => rect(x0, 0, x1 - x0, 4, 'padFill');

export function ball(at: Vec, r = 20): Shape[] {
  return [circle(at, r, 'gear'), arc(at, r * 0.6, 200, 340, 'gearSoft')];
}

export const wheel = (at: Vec, r = 16): Shape[] => [circle(at, r, 'gear'), circle(at, 4, 'gear')];

/** Wavy rope from the hands to an anchor point on the floor. */
export function rope(hand: Vec, anchorX: number, phase = 1): Shape {
  const pts: Vec[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    pts.push([hand[0] + (anchorX - hand[0]) * t, hand[1] * (1 - t) * (1 - t) + 6 + Math.sin(t * Math.PI * 3) * 16 * phase * (1 - t)]);
  }
  return poly(pts, 'cable', false, true);
}

export function treadmill(x0: number, x1: number): Shape[] {
  return [slab([x0, 4], x1 - x0, 14, 2, 'padFill'), capsule([x1 - 20, 20], [x1 + 10, 150], 4, 4, 'gear'), capsule([x1 + 10, 150], [x1 - 40, 158], 4, 4, 'gear')];
}

export function bike(seatAt: Vec, crank: Vec, bars: Vec): Shape[] {
  return [
    capsule(crank, [seatAt[0], seatAt[1] - 10], 4, 4, 'gear'),
    capsule(crank, [bars[0] - 10, bars[1] - 14], 4, 4, 'gear'),
    capsule([crank[0] - 60, 4], [crank[0] + 80, 4], 4, 4, 'gear'),
    circle([crank[0] + 60, 34], 28, 'gearSoft'), circle(crank, 14, 'gear'),
    capsule([seatAt[0] - 16, seatAt[1] - 6], [seatAt[0] + 14, seatAt[1] - 6], 6, 6, 'padFill'),
    capsule([bars[0] - 10, bars[1] - 14], bars, 4, 4, 'gear'),
  ];
}

export function rower(x0: number, x1: number, seatX: number): Shape[] {
  return [
    capsule([x0, 22], [x1, 22], 4, 4, 'gear'), rect(x0, 0, 8, 22, 'gear'),
    circle([x1 + 10, 44], 30, 'gearSoft'), circle([x1 + 10, 44], 6, 'gear'),
    capsule([seatX - 18, 34], [seatX + 18, 34], 6, 6, 'padFill'),
    rect(x1 - 30, 22, 16, 22, 'gear'),
  ];
}

export function stairs(x0: number, steps = 4, rise = 26, run = 36): Shape[] {
  return Array.from({ length: steps }, (_, i) => rect(x0 + i * run, 0, run, rise * (i + 1), 'padFill'));
}

export function sled(hands: Vec): Shape[] {
  const x = hands[0] + 10;
  return [
    poly([[x - 10, 4], [x + 120, 4], [x + 128, 16], [x - 10, 16]], 'gear'),
    capsule([x + 10, 16], hands, 4, 4, 'gear'), circle([x + 70, 40], 26, 'gear'), circle([x + 70, 40], 5, 'gear'),
  ];
}

/** Landmine: bar from a floor pivot to the hands, plate at the loaded end. */
export function landmine(pivot: Vec, hands: Vec, overshoot = 30): Shape[] {
  const d = norm(sub(hands, pivot));
  return [capsule(pivot, add(hands, scale(d, overshoot)), 4, 4, 'gear'), circle(pivot, 8, 'gear'), ...plate(add(hands, scale(d, overshoot)), 22)];
}

/** Dumbbell seen end-on (lateral raises and other front views). */
export const dumbbellEnd = (at: Vec): Shape[] => [circle(at, 12, 'gear'), circle(at, 4, 'gear')];

/** Barbell seen from the front: bar across the hands with plates at both ends. */
export function barbellFront(y: number, half = 132, plateH = 56): Shape[] {
  const p = (x: number): Shape[] => [rect(x - 7, y - plateH / 2, 14, plateH, 'gear'), rect(x + (x < 0 ? -13 : 7), y - plateH * 0.35, 6, plateH * 0.7, 'gear')];
  return [capsule([-half - 18, y], [half + 18, y], 3, 3, 'gear'), ...p(-half), ...p(half)];
}
