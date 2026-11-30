// Composes a full DTGym "how to" poster: header, the start/finish figure frames, the muscle map,
// set-up, numbered steps, breathing, common mistakes and a safety note. Height grows with text.
import { bodyMapSvg, MUSCLE_LABELS, type PosterMuscle } from './body-map.js';
import type { Segment } from './figure.js';
import { dtgymMark, equipmentIcon, ICONS } from './icons.js';
import { renderScene, type Scene } from './scene.js';
import { escapeXml, measure, textLine, wrap, WIDTH_FACTOR } from './text.js';
import { COLORS, FONT } from './theme.js';
import type { PosterContent } from './types.js';

export const POSTER_WIDTH = 1080;
const M = 64; // outer content margin
const INNER = POSTER_WIDTH - M * 2;
const BODY = 33;
const LINE = 45;

const SEGMENTS: Readonly<Record<PosterMuscle, readonly Segment[]>> = {
  'upper-chest': ['chest'], 'mid-chest': ['chest'], 'lower-chest': ['chest'], 'front-delts': ['delts'], 'side-delts': ['delts'],
  'rear-delts': ['delts'], lats: ['lats'], 'upper-back': ['upperBack'], 'lower-back': ['lowerBack'], traps: ['traps'],
  biceps: ['upperArm'], triceps: ['upperArm'], forearms: ['forearm'], quads: ['thigh'], hamstrings: ['thigh'], glutes: ['glutes'],
  calves: ['shin'], abs: ['abs'], obliques: ['abs'], adductors: ['thigh'], cardio: [],
};

export const glowFor = (primary: readonly PosterMuscle[]): Set<Segment> => new Set(primary.flatMap((m) => SEGMENTS[m]));

const body = (x: number, y: number, s: string, fill: string = COLORS.bone, weight?: number) =>
  textLine(x, y, s, { size: BODY, fill, family: FONT.body, weight });

/** A section heading with icon; returns svg and the y after it. */
function heading(y: number, label: string, icon: string): [string, number] {
  return [icon + textLine(M + 54, y + 34, label.toUpperCase(), { size: 27, fill: COLORS.ember, family: FONT.body, weight: 800, spacing: 3 }), y + 62];
}

function paragraph(x: number, y: number, text: string, width: number, fill: string = COLORS.bone): [string, number] {
  const lines = wrap(text, width, BODY);
  return [lines.map((l, i) => body(x, y + BODY + i * LINE, l, fill)).join(''), y + lines.length * LINE + 6];
}

function list(y: number, items: readonly string[], marker: (i: number, y: number) => string, indent = 62): [string, number] {
  let out = '';
  let cy = y;
  items.forEach((item, i) => {
    out += marker(i, cy);
    const [svg, next] = paragraph(M + indent, cy, item, INNER - indent);
    out += svg;
    cy = next + 10;
  });
  return [out, cy];
}

function titleBlock(title: string, y: number): [string, number] {
  const upper = title.toUpperCase();
  let size = 96;
  let lines = wrap(upper, INNER, size, WIDTH_FACTOR.display);
  while ((lines.length > 2 || lines.some((l) => measure(l, size, WIDTH_FACTOR.display) > INNER)) && size > 56) {
    size -= 6;
    lines = wrap(upper, INNER, size, WIDTH_FACTOR.display);
  }
  const svg = lines.map((l, i) => textLine(M, y + size * 0.92 + i * size * 1.02, l, { size, fill: COLORS.bone, family: FONT.display, weight: 800 })).join('');
  return [svg, y + lines.length * size * 1.02 + 8];
}

function chip(x: number, y: number, label: string, icon = ''): [string, number] {
  const w = measure(label, 26, WIDTH_FACTOR.bold) + (icon ? 78 : 44);
  const svg = `<rect x="${x}" y="${y}" width="${w}" height="52" rx="26" fill="${COLORS.panel}" stroke="${COLORS.panelEdge}" stroke-width="2"/>`
    + icon + textLine(x + (icon ? 60 : 22), y + 35, label, { size: 26, fill: COLORS.bone, family: FONT.body, weight: 600 });
  return [svg, x + w + 14];
}

function difficultyBadge(level: PosterContent['difficulty'], y: number): string {
  const n = level === 'Beginner' ? 1 : level === 'Intermediate' ? 2 : 3;
  const x = POSTER_WIDTH - M - 260;
  const bars = [0, 1, 2].map((i) => `<rect x="${x + 22 + i * 16}" y="${y + 34 - (i + 1) * 8}" width="10" height="${(i + 1) * 8}" rx="2" fill="${i < n ? COLORS.ember : COLORS.panelEdge}"/>`).join('');
  return `<rect x="${x}" y="${y}" width="260" height="52" rx="26" fill="none" stroke="${COLORS.panelEdge}" stroke-width="2"/>${bars}`
    + textLine(x + 84, y + 35, level.toUpperCase(), { size: 23, fill: COLORS.bone, family: FONT.body, weight: 700, spacing: 2 });
}

function frames(scene: Scene, labels: PosterContent['frames'], glow: Set<Segment>, y: number): [string, number] {
  const h = 470;
  const two = Boolean(scene.end);
  const gap = 20;
  const w = two ? (INNER - gap) / 2 : INNER;
  const boxes = two ? [{ x: M, y, w, h }, { x: M + w + gap, y, w, h }] : [{ x: M, y, w, h }];
  const panels = boxes.map((b, i) => {
    const label = `${two ? `${i + 1}  ` : ''}${(labels[i] ?? (i === 0 ? 'Start' : 'Finish')).toUpperCase()}`;
    const lw = measure(label, 22, WIDTH_FACTOR.bold) + 40;
    return `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="28" fill="${COLORS.panel}" stroke="${COLORS.panelEdge}" stroke-width="2"/>`
      + `<rect x="${b.x + 18}" y="${b.y + 18}" width="${lw}" height="40" rx="20" fill="${i === 1 ? COLORS.ember : COLORS.bone}"/>`
      + textLine(b.x + 38, b.y + 45, label, { size: 22, fill: COLORS.ink, family: FONT.body, weight: 800, spacing: 1.5 });
  }).join('');
  const art = renderScene(scene, glow, boxes.map((b) => ({ x: b.x, y: b.y + 56, w: b.w, h: b.h - 64 })));
  return [panels + art, y + h + 36];
}

function muscles(c: PosterContent, y: number): [string, number] {
  const mapScale = 0.86;
  const map = `<g transform="translate(${M + 10} ${y + 10}) scale(${mapScale})">${bodyMapSvg(c.primary, c.secondary)}</g>`;
  const mapLabels = textLine(M + 10 + 100 * mapScale, y + 392, 'FRONT', { size: 20, fill: COLORS.muted, family: FONT.body, weight: 700, anchor: 'middle', spacing: 3 })
    + textLine(M + 10 + 320 * mapScale, y + 392, 'BACK', { size: 20, fill: COLORS.muted, family: FONT.body, weight: 700, anchor: 'middle', spacing: 3 });
  const x = M + 420;
  const width = INNER - 420;
  let out = textLine(x, y + 40, 'MUSCLES WORKED', { size: 27, fill: COLORS.ember, family: FONT.body, weight: 800, spacing: 3 });
  let cy = y + 64;
  const group = (label: string, list: readonly PosterMuscle[], color: string) => {
    if (list.length === 0) return;
    out += `<circle cx="${x + 11}" cy="${cy + 22}" r="11" fill="${color}"/>` + textLine(x + 34, cy + 31, label, { size: 24, fill: COLORS.muted, family: FONT.body, weight: 700, spacing: 2 });
    cy += 46;
    const [svg, next] = paragraph(x, cy - 10, list.map((m) => MUSCLE_LABELS[m]).join(', '), width);
    out += svg;
    cy = next + 18;
  };
  group('PRIMARY', c.primary, COLORS.ember);
  group('SECONDARY', c.secondary, COLORS.emberSoft);
  return [map + mapLabels + out, Math.max(y + 410, cy) + 14];
}

function divider(y: number): string {
  return `<path d="M${M} ${y}H${POSTER_WIDTH - M}" stroke="${COLORS.panelEdge}" stroke-width="2"/>`;
}

/** The full poster as a standalone SVG document. */
export function renderPoster(c: PosterContent, scene: Scene, alt: string): string {
  const parts: string[] = [];
  let y = 70;
  parts.push(dtgymMark(M, y, 56), textLine(M + 74, y + 26, 'DTGYM', { size: 26, fill: COLORS.bone, family: FONT.body, weight: 800, spacing: 4 }),
    textLine(M + 74, y + 53, 'HOW TO DO IT', { size: 20, fill: COLORS.ember, family: FONT.body, weight: 700, spacing: 4 }), difficultyBadge(c.difficulty, y + 2));
  y += 92;
  const [title, afterTitle] = titleBlock(c.title, y);
  parts.push(title);
  y = afterTitle + 8;
  let x = M;
  const kind = c.kind.toLowerCase() === c.equipment.toLowerCase() ? '' : c.kind; // no "Bodyweight" twice
  for (const [label, icon] of [[c.groupLabel, ''], [c.equipment, 'eq'], [kind, '']] as const) {
    if (!label) continue;
    const [svg, nx] = chip(x, y, label.charAt(0).toUpperCase() + label.slice(1), icon ? equipmentIcon(c.equipment, x + 16, y + 9, 34, COLORS.ember) : '');
    parts.push(svg);
    x = nx;
  }
  y += 84;
  const [art, afterArt] = frames(scene, c.frames, glowFor(c.primary), y);
  parts.push(art);
  y = afterArt;
  const [map, afterMap] = muscles(c, y);
  parts.push(map, divider(afterMap));
  y = afterMap + 24;

  let [h, ny] = heading(y, 'Set up', ICONS.setup(M, y, 42, COLORS.ember));
  const [setup, afterSetup] = list(ny, c.setup, (_i, cy) => `<circle cx="${M + 22}" cy="${cy + 22}" r="7" fill="${COLORS.ember}"/>`);
  parts.push(h, setup);
  y = afterSetup + 14;

  [h, ny] = heading(y, 'How to do it', `<rect x="${M}" y="${y + 4}" width="42" height="42" rx="12" fill="none" stroke="${COLORS.ember}" stroke-width="3.4"/>`
    + textLine(M + 21, y + 36, '1-2', { size: 17, fill: COLORS.ember, family: FONT.body, weight: 800, anchor: 'middle' }));
  const [steps, afterSteps] = list(ny, c.steps, (i, cy) => `<circle cx="${M + 22}" cy="${cy + 22}" r="22" fill="${COLORS.ember}"/>`
    + textLine(M + 22, cy + 32, String(i + 1), { size: 26, fill: COLORS.ink, family: FONT.body, weight: 800, anchor: 'middle' }));
  parts.push(h, steps);
  y = afterSteps + 14;

  [h, ny] = heading(y, 'Breathing', ICONS.breath(M, y, 42, COLORS.ember));
  const [breath, afterBreath] = paragraph(M + 62, ny - 4, c.breathing, INNER - 62);
  parts.push(h, breath);
  y = afterBreath + 20;

  [h, ny] = heading(y, 'Common mistakes', ICONS.cross(M, y, 42, COLORS.danger));
  const [mistakes, afterMistakes] = list(ny, c.mistakes, (_i, cy) => ICONS.cross(M + 6, cy + 6, 32, COLORS.danger));
  parts.push(h.replace(`fill="${COLORS.ember}"`, `fill="${COLORS.danger}"`), mistakes);
  y = afterMistakes + 18;

  const [safetyText, afterSafety] = paragraph(M + 100, y + 70, c.safety, INNER - 130);
  const boxH = afterSafety - y + 18;
  parts.push(`<rect x="${M}" y="${y}" width="${INNER}" height="${boxH}" rx="24" fill="#1d1410" stroke="${COLORS.ember}" stroke-opacity=".55" stroke-width="2"/>`,
    ICONS.shield(M + 28, y + 26, 52, COLORS.ember),
    textLine(M + 100, y + 56, 'SAFETY', { size: 27, fill: COLORS.ember, family: FONT.body, weight: 800, spacing: 3 }), safetyText);
  y += boxH + 44;

  parts.push(divider(y - 14), dtgymMark(M, y + 4, 40),
    textLine(M + 54, y + 33, 'DTGym · original coaching poster', { size: 22, fill: COLORS.muted, family: FONT.body, weight: 600 }),
    textLine(POSTER_WIDTH - M, y + 33, 'DTEmpire community', { size: 22, fill: COLORS.muted, family: FONT.body, weight: 600, anchor: 'end' }));
  const height = Math.ceil(y + 84);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${POSTER_WIDTH} ${height}" width="${POSTER_WIDTH}" height="${height}" role="img" aria-label="${escapeXml(alt)}">`
    + `<title>${escapeXml(alt)}</title>`
    + `<defs><linearGradient id="dtg-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17171a"/><stop offset="1" stop-color="${COLORS.ink}"/></linearGradient></defs>`
    + `<rect width="${POSTER_WIDTH}" height="${height}" fill="url(#dtg-bg)"/>`
    + `<rect x="22" y="22" width="${POSTER_WIDTH - 44}" height="${height - 44}" rx="38" fill="none" stroke="${COLORS.bone}" stroke-opacity=".22" stroke-width="2.5"/>`
    + `<rect x="22" y="22" width="${POSTER_WIDTH - 44}" height="10" rx="5" fill="${COLORS.ember}" opacity="0"/>`
    + parts.join('') + '</svg>';
}
