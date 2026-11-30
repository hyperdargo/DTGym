import { describe, expect, it } from 'vitest';
import { bodyMapSvg, litRegions, MAP_REGION_IDS, MUSCLE_REGIONS, POSTER_MUSCLES } from '../src/posters/body-map.js';
import { buildPoster, POSTER_SPECS } from '../src/posters/catalog.js';
import { sniffImage } from '../src/posters/poster-service.js';
import { MUSCLE_PARTS } from '../src/wellness/muscle-parts.js';
import { EXERCISE_LIBRARY } from '../src/wellness/exercise-library.js';

const asExercise = (e: (typeof EXERCISE_LIBRARY)[number]) => ({ id: e.name, gymId: null, name: e.name, muscleGroup: e.muscleGroup, equipment: e.equipment, instructions: e.instructions, defaultVideoId: null });

describe('poster catalogue', () => {
  it('has hand-written DTGym poster data for every library exercise, and nothing extra', () => {
    const names = EXERCISE_LIBRARY.map((e) => e.name).sort();
    expect(Object.keys(POSTER_SPECS).sort()).toEqual(names);
  });

  it.each(EXERCISE_LIBRARY.map((e) => [e.name, e] as const))('%s renders a complete, valid poster', (_name, e) => {
    const p = buildPoster(asExercise(e));
    expect(p.curated).toBe(true);
    expect(p.svg.startsWith('<svg')).toBe(true);
    expect(p.svg).toContain('role="img"');
    expect(p.svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(p.svg).not.toMatch(/<script|on[a-z]+=/i);
    // Android's SVG renderer drops entities, so drawn text must not need any.
    expect(p.svg.replace(/<title>[^<]*<\/title>|aria-label="[^"]*"/g, '')).not.toMatch(/&[a-z#0-9]+;/i);
    expect(p.content.steps.length).toBeGreaterThanOrEqual(2);
    expect(p.content.mistakes.length).toBeGreaterThanOrEqual(2);
    expect(p.content.mistakes.length).toBeLessThanOrEqual(3);
    expect(p.content.setup.length).toBeGreaterThan(0);
    expect(p.content.safety.length).toBeGreaterThan(10);
    expect(p.content.primary.length).toBeGreaterThan(0);
    expect(p.alt).toMatch(new RegExp(`^How to do ${e.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    for (const m of p.content.primary) expect(p.svg).toContain(`m-${MUSCLE_REGIONS[m][0]} primary`);
  });

  it('falls back to a generic poster from the exercise text for a gym-added exercise', () => {
    const p = buildPoster({ name: 'Sandbag Carry', muscleGroup: 'legs', equipment: 'other', instructions: 'Pick up the bag. Walk 20 metres. Set it down.' });
    expect(p.curated).toBe(false);
    expect(p.content.steps).toEqual(['Pick up the bag.', 'Walk 20 metres.', 'Set it down.']);
    expect(p.svg).not.toMatch(/NaN/);
  });

  it('applies text overrides, ignoring blank ones, and escapes them', () => {
    const e = asExercise(EXERCISE_LIBRARY.find((x) => x.name === 'Plank')!);
    const p = buildPoster(e, { title: 'Front <Plank>', steps: ['Hold it & breathe.'], safety: '  ' });
    expect(p.content.title).toBe('Front <Plank>');
    expect(p.svg).toContain('Hold it and breathe.');
    expect(p.svg).toContain('‹PLANK›'.toUpperCase());
    expect(p.svg).not.toContain('<Plank>');
    expect(p.content.safety).toBe(POSTER_SPECS.Plank!.safety);
  });
});

describe('muscle map', () => {
  it('covers every coach muscle part with regions that exist on the drawing', () => {
    for (const { key: part } of MUSCLE_PARTS) expect(POSTER_MUSCLES).toContain(part);
    for (const m of POSTER_MUSCLES) {
      expect(MUSCLE_REGIONS[m].length).toBeGreaterThan(0);
      for (const region of MUSCLE_REGIONS[m]) expect(MAP_REGION_IDS.has(region)).toBe(true);
    }
  });

  it('lights primary over secondary and leaves the rest off', () => {
    const lit = litRegions(['mid-chest'], ['front-delts', 'mid-chest']);
    for (const r of MUSCLE_REGIONS['mid-chest']) expect(lit.get(r)).toBe('primary');
    for (const r of MUSCLE_REGIONS['front-delts']) expect(lit.get(r)).toBe('secondary');
    const svg = bodyMapSvg(['lats'], []);
    expect(svg).toContain(`m-${MUSCLE_REGIONS.lats[0]} primary`);
    expect(svg).toContain(`m-${MUSCLE_REGIONS.quads[0]} off`);
  });
});

describe('image sniffing', () => {
  it('accepts PNG, JPEG and WebP only', () => {
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImage(Buffer.from('RIFF0000WEBPVP8 '))).toBe('image/webp');
    expect(sniffImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });
});

describe('poster chips', () => {
  it('does not repeat the equipment as the kind', () => {
    const plank = buildPoster(asExercise(EXERCISE_LIBRARY.find((x) => x.name === 'Plank')!));
    expect(plank.svg.match(/>Bodyweight</g)).toHaveLength(1);
  });
});
