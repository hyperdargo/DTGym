// SVG has no text wrapping, so the poster measures text with a conservative width estimate
// (wide enough for Roboto, Segoe UI and Inter) and breaks lines itself.

/** Average glyph width as a fraction of the font size. */
export const WIDTH_FACTOR = { body: 0.53, bold: 0.57, display: 0.6 } as const;

/**
 * Text drawn on the poster. Android's SVG renderer drops XML entities (&amp;, &apos; ...), so drawn text
 * avoids needing any: quotes are legal as-is in text content, and the three reserved characters get
 * plain lookalikes. Web and Android then show exactly the same words.
 */
export function posterText(s: string): string {
  return s.replace(/\s*&\s*/g, ' and ').replace(/</g, '‹').replace(/>/g, '›');
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const charWidth = (c: string): number => {
  if ('il.,:;\'!|'.includes(c)) return 0.55;
  if ('mwMW@'.includes(c)) return 1.45;
  if (c === ' ') return 0.6;
  if (c >= 'A' && c <= 'Z') return 1.18;
  return 1;
};

/** Estimated rendered width of a string in px. */
export const measure = (s: string, size: number, factor: number): number =>
  [...s].reduce((sum, c) => sum + charWidth(c), 0) * size * factor;

/** Greedy word wrap. Over-long single words are kept whole on their own line. */
export function wrap(text: string, maxWidth: number, size: number, factor: number = WIDTH_FACTOR.body): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const next = current ? `${current} ${w}` : w;
    if (current && measure(next, size, factor) > maxWidth) {
      lines.push(current);
      current = w;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface TextOpts {
  readonly size: number;
  readonly fill: string;
  readonly family: string;
  readonly weight?: number;
  readonly anchor?: 'start' | 'middle' | 'end';
  readonly spacing?: number;
}

export function textLine(x: number, y: number, s: string, o: TextOpts): string {
  const attrs = [`x="${x}"`, `y="${y}"`, `font-family="${o.family}"`, `font-size="${o.size}"`, `fill="${o.fill}"`];
  if (o.weight) attrs.push(`font-weight="${o.weight}"`);
  if (o.anchor && o.anchor !== 'start') attrs.push(`text-anchor="${o.anchor}"`);
  if (o.spacing) attrs.push(`letter-spacing="${o.spacing}"`);
  return `<text ${attrs.join(' ')}>${posterText(s)}</text>`;
}
