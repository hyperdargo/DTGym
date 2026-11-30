// DTGym's own front and back muscle map. Each muscle is a flat plate (left half authored,
// mirrored for the right). Primary muscles fill ember, secondary fill a soft ember.
import { fmt } from './geometry.js';
import { COLORS } from './theme.js';

type P = readonly [number, number];
type Region = { readonly id: string; readonly pts: readonly P[]; readonly mirror?: boolean };

/** Muscle names posters can use: the coach's part keys plus a few extra secondary muscles. */
export const POSTER_MUSCLES = [
  'upper-chest', 'mid-chest', 'lower-chest', 'front-delts', 'side-delts', 'rear-delts', 'lats', 'upper-back', 'lower-back',
  'traps', 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'obliques', 'adductors', 'cardio',
] as const;
export type PosterMuscle = (typeof POSTER_MUSCLES)[number];

export const MUSCLE_LABELS: Readonly<Record<PosterMuscle, string>> = {
  'upper-chest': 'Upper chest', 'mid-chest': 'Middle chest', 'lower-chest': 'Lower chest', 'front-delts': 'Front shoulders',
  'side-delts': 'Side shoulders', 'rear-delts': 'Rear shoulders', lats: 'Lats', 'upper-back': 'Upper back', 'lower-back': 'Lower back',
  traps: 'Traps', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms and grip', quads: 'Quads', hamstrings: 'Hamstrings',
  glutes: 'Glutes', calves: 'Calves', abs: 'Abs', obliques: 'Obliques', adductors: 'Inner thighs', cardio: 'Heart & lungs',
};

/** Which map regions light up for each muscle. */
export const MUSCLE_REGIONS: Readonly<Record<PosterMuscle, readonly string[]>> = {
  'upper-chest': ['pec-upper'], 'mid-chest': ['pec-mid'], 'lower-chest': ['pec-lower'],
  'front-delts': ['delt-front'], 'side-delts': ['delt-side', 'delt-side-b'], 'rear-delts': ['delt-rear'],
  lats: ['lats'], 'upper-back': ['traps', 'rhomboids'], 'lower-back': ['erectors'], traps: ['traps', 'traps-front'],
  biceps: ['biceps'], triceps: ['triceps'], forearms: ['forearm', 'forearm-b'],
  quads: ['quads'], hamstrings: ['hamstrings'], glutes: ['glutes'], calves: ['calves', 'calves-b'],
  abs: ['abs-1', 'abs-2', 'abs-3', 'abs-low'], obliques: ['obliques'], adductors: ['adductors'], cardio: ['heart'],
};

const FRONT: readonly Region[] = [
  { id: 'neck', pts: [[91, 52], [109, 52], [111, 66], [89, 66]], mirror: false },
  { id: 'traps-front', pts: [[90, 60], [70, 73], [90, 71]] },
  { id: 'delt-side', pts: [[58, 74], [47, 82], [43, 98], [47, 112], [52, 106], [52, 90]] },
  { id: 'delt-front', pts: [[61, 74], [74, 75], [76, 82], [68, 96], [59, 108], [55, 106], [55, 90]] },
  { id: 'pec-upper', pts: [[98, 79], [80, 78], [74, 84], [70, 93], [98, 93]] },
  { id: 'pec-mid', pts: [[98, 96], [69, 96], [66, 106], [98, 108]] },
  { id: 'pec-lower', pts: [[98, 111], [67, 110], [72, 119], [86, 125], [98, 122]] },
  { id: 'biceps', pts: [[54, 113], [63, 110], [69, 122], [68, 148], [62, 158], [54, 152], [51, 128]] },
  { id: 'forearm', pts: [[54, 162], [65, 160], [73, 180], [76, 212], [70, 222], [63, 220], [55, 192]] },
  { id: 'hand', pts: [[63, 225], [73, 225], [78, 239], [72, 250], [63, 246]] },
  { id: 'obliques', pts: [[67, 112], [73, 124], [75, 148], [72, 176], [63, 182], [63, 150], [64, 124]] },
  { id: 'abs-1', pts: [[86, 128], [98, 128], [98, 144], [86, 144]] },
  { id: 'abs-2', pts: [[86, 147], [98, 147], [98, 163], [86, 163]] },
  { id: 'abs-3', pts: [[85, 166], [98, 166], [98, 182], [85, 182]] },
  { id: 'abs-low', pts: [[84, 185], [98, 185], [98, 214], [91, 206]] },
  { id: 'quads', pts: [[64, 196], [79, 210], [89, 232], [88, 262], [84, 292], [76, 302], [66, 296], [60, 266], [59, 226]] },
  { id: 'adductors', pts: [[91, 228], [99, 222], [99, 244], [93, 268], [89, 262]] },
  { id: 'knee', pts: [[68, 304], [80, 304], [82, 314], [68, 314]] },
  { id: 'calves', pts: [[66, 318], [78, 318], [84, 332], [82, 368], [78, 392], [70, 392], [66, 360], [63, 334]] },
  { id: 'foot', pts: [[69, 396], [80, 396], [85, 410], [65, 410]] },
];

const BACK: readonly Region[] = [
  { id: 'neck', pts: [[91, 52], [109, 52], [111, 62], [89, 62]], mirror: false },
  { id: 'traps', pts: [[100, 56], [89, 64], [69, 75], [84, 86], [100, 112]] },
  { id: 'delt-side-b', pts: [[57, 76], [46, 84], [43, 100], [47, 111], [52, 100]] },
  { id: 'delt-rear', pts: [[60, 76], [70, 78], [77, 89], [64, 102], [55, 104], [55, 90]] },
  { id: 'rhomboids', pts: [[82, 90], [99, 116], [99, 138], [88, 128], [79, 104]] },
  { id: 'lats', pts: [[76, 97], [86, 128], [98, 146], [96, 164], [80, 176], [70, 160], [66, 126], [65, 108]] },
  { id: 'erectors', pts: [[87, 152], [98, 164], [98, 204], [85, 200], [83, 178]] },
  { id: 'triceps', pts: [[52, 112], [62, 107], [68, 122], [66, 150], [60, 160], [52, 150], [50, 127]] },
  { id: 'forearm-b', pts: [[54, 163], [65, 161], [73, 180], [76, 212], [70, 222], [63, 220], [55, 192]] },
  { id: 'hand', pts: [[63, 225], [73, 225], [78, 239], [72, 250], [63, 246]] },
  { id: 'glutes', pts: [[65, 198], [82, 193], [99, 206], [99, 238], [86, 246], [70, 240], [62, 222]] },
  { id: 'hamstrings', pts: [[63, 246], [84, 251], [96, 249], [91, 280], [84, 300], [74, 304], [64, 290], [60, 266]] },
  { id: 'knee', pts: [[68, 306], [80, 306], [82, 314], [68, 314]] },
  { id: 'calves-b', pts: [[66, 318], [80, 316], [86, 336], [82, 362], [76, 392], [70, 392], [64, 360], [62, 336]] },
  { id: 'foot', pts: [[69, 396], [80, 396], [85, 410], [65, 410]] },
];

export type Emphasis = 'primary' | 'secondary';

function fillFor(id: string, lit: ReadonlyMap<string, Emphasis>): string {
  const e = lit.get(id);
  if (e === 'primary') return COLORS.ember;
  if (e === 'secondary') return COLORS.emberSoft;
  return id === 'hand' || id === 'foot' || id === 'knee' || id === 'neck' ? '#232327' : COLORS.mapBase;
}

const path = (pts: readonly P[], dx: number, mirror: boolean) =>
  `M${pts.map(([x, y]) => `${fmt(dx + (mirror ? 200 - x : x))} ${fmt(y)}`).join('L')}Z`;

function regionsSvg(regions: readonly Region[], lit: ReadonlyMap<string, Emphasis>, dx: number): string {
  return regions.map((r) => {
    const fill = fillFor(r.id, lit);
    const state = lit.get(r.id) ?? 'off';
    const sides = r.mirror === false ? [false] : [false, true];
    return sides.map((m) => `<path class="m-${r.id} ${state}" d="${path(r.pts, dx, m)}" fill="${fill}" stroke="${COLORS.card}" stroke-width="2.2" stroke-linejoin="round"/>`).join('');
  }).join('');
}

const head = (dx: number) => `<ellipse cx="${dx + 100}" cy="31" rx="17" ry="21" fill="#232327"/>`;

function heart(dx: number): string {
  const x = dx + 118;
  return `<path class="m-heart primary" d="M${x} 112c-7-6-14-10-14-17a7 7 0 0 1 14-2a7 7 0 0 1 14 2c0 7-7 11-14 17z" fill="${COLORS.ember}" stroke="${COLORS.card}" stroke-width="2"/>`;
}

/** Map of which regions to light, strongest emphasis wins. */
export function litRegions(primary: readonly PosterMuscle[], secondary: readonly PosterMuscle[]): Map<string, Emphasis> {
  const lit = new Map<string, Emphasis>();
  secondary.forEach((m) => MUSCLE_REGIONS[m].forEach((id) => lit.set(id, 'secondary')));
  primary.forEach((m) => MUSCLE_REGIONS[m].forEach((id) => lit.set(id, 'primary')));
  return lit;
}

/** Front and back maps side by side in a 420 × 420 box (origin top-left). */
export function bodyMapSvg(primary: readonly PosterMuscle[], secondary: readonly PosterMuscle[]): string {
  const lit = litRegions(primary, secondary);
  const showHeart = lit.has('heart');
  return head(0) + regionsSvg(FRONT, lit, 0) + (showHeart ? heart(0) : '')
    + head(220) + regionsSvg(BACK, lit, 220);
}

/** Every region id drawn on the maps (for tests). */
export const MAP_REGION_IDS: ReadonlySet<string> = new Set([...FRONT, ...BACK].map((r) => r.id).concat('heart'));
