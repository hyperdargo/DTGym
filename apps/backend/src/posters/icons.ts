// Small DTGym glyphs for the poster (48 × 48 boxes). All original line drawings.
import { COLORS } from './theme.js';

const S = `fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"`;

const EQUIPMENT: Readonly<Record<string, string>> = {
  barbell: `<path ${S} d="M4 24h40"/><rect ${S} x="9" y="13" width="6" height="22" rx="2"/><rect ${S} x="33" y="13" width="6" height="22" rx="2"/><path ${S} d="M5 18v12M43 18v12"/>`,
  dumbbell: `<path ${S} d="M16 24h16"/><path ${S} d="M8 16l5-3 4 3v16l-4 3-5-3zM40 16l-5-3-4 3v16l4 3 5-3z"/>`,
  cable: `<circle ${S} cx="24" cy="9" r="5"/><path ${S} d="M24 14v20"/><path ${S} d="M15 38h18M19 34h10"/>`,
  machine: `<path ${S} d="M8 44V6h10v38M18 10h22M34 10v14"/><rect ${S} x="28" y="24" width="12" height="8" rx="2"/><path ${S} d="M22 44v-8h20"/>`,
  bodyweight: `<circle ${S} cx="24" cy="8" r="5"/><path ${S} d="M24 14v16M12 20l12 2 12-2M24 30l-8 14M24 30l8 14"/>`,
  kettlebell: `<path ${S} d="M17 18a7 7 0 0 1 14 0"/><path ${S} d="M13 30a11 11 0 1 0 22 0a11 11 0 0 0-22 0z"/><path ${S} d="M17 20h14"/>`,
  other: `<path ${S} d="M8 18l16-9 16 9v14l-16 9-16-9zM8 18l16 9 16-9M24 27v14"/>`,
};

export function equipmentIcon(equipment: string, x: number, y: number, size: number, color: string): string {
  const body = EQUIPMENT[equipment] ?? EQUIPMENT.other!;
  return `<g transform="translate(${x} ${y}) scale(${size / 48})" color="${color}" style="color:${color}">${body.replaceAll('currentColor', color)}</g>`;
}

export const ICONS = {
  breath: (x: number, y: number, s: number, c: string) =>
    `<g transform="translate(${x} ${y}) scale(${s / 48})"><path d="M6 18h22a6 6 0 1 0-6-6M6 26h32a6 6 0 1 1-6 6M6 34h14" fill="none" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/></g>`,
  cross: (x: number, y: number, s: number, c: string) =>
    `<g transform="translate(${x} ${y}) scale(${s / 48})"><circle cx="24" cy="24" r="20" fill="none" stroke="${c}" stroke-width="3.4"/><path d="M16 16l16 16M32 16L16 32" stroke="${c}" stroke-width="3.6" stroke-linecap="round"/></g>`,
  shield: (x: number, y: number, s: number, c: string) =>
    `<g transform="translate(${x} ${y}) scale(${s / 48})"><path d="M24 4l16 6v12c0 11-7 18-16 22C15 40 8 33 8 22V10z" fill="none" stroke="${c}" stroke-width="3.4" stroke-linejoin="round"/><path d="M17 24l5 5 10-11" fill="none" stroke="${c}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></g>`,
  setup: (x: number, y: number, s: number, c: string) =>
    `<g transform="translate(${x} ${y}) scale(${s / 48})"><path d="M8 14h20M36 14h4M8 34h4M20 34h20" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/><circle cx="32" cy="14" r="4.5" fill="none" stroke="${c}" stroke-width="3.4"/><circle cx="16" cy="34" r="4.5" fill="none" stroke="${c}" stroke-width="3.4"/></g>`,
} as const;

/** The DTGym mark (D plate with a T cut), same artwork as the app logo. */
export function dtgymMark(x: number, y: number, size: number): string {
  return `<g transform="translate(${x} ${y}) scale(${size / 64})"><rect width="64" height="64" rx="16" fill="${COLORS.ember}"/>`
    + `<path d="M16 12h14c11.6 0 20 8.9 20 20s-8.4 20-20 20H16z" fill="#fff"/>`
    + `<path d="M21 20h22v6.5h-7.6V45h-6.8V26.5H21z" fill="#ef4a14"/><circle cx="44.5" cy="32" r="2.4" fill="#ef4a14"/></g>`;
}
