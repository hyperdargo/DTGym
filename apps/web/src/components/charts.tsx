// Small hand-built SVG charts in the site's single orange accent. One hue everywhere (sequential),
// hairline grids, 2px lines, columns capped at 24px with a rounded data end, and a tooltip on hover
// and keyboard focus. Every chart also has a plain table so no value depends on hovering.
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const fmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
export const compact = (n: number) => (Math.abs(n) >= 10_000 ? `${fmt.format(Math.round(n / 100) / 10)}K` : fmt.format(n));
export const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Width of a container, kept in sync on resize, so SVG text never stretches. */
function useWidth<T extends HTMLElement>(fallback = 560) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(Math.max(200, Math.round(el.getBoundingClientRect().width)));
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, width };
}

interface Tip { x: number; y: number; value: string; label: string }

function Tooltip({ tip }: { readonly tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div className="chart-tip" style={{ left: tip.x, top: tip.y }} role="status">
      <strong>{tip.value}</strong>
      <span>{tip.label}</span>
    </div>
  );
}

/** Clean axis ticks: 0 and two round steps above the max. */
function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => Math.round(i * step * 100) / 100);
}

export function Sparkline({ values, label }: { readonly values: readonly number[]; readonly label: string }) {
  if (values.length < 2) return null;
  const w = 96; const h = 28; const max = Math.max(...values, 1); const min = Math.min(...values, 0);
  const x = (i: number) => 2 + (i / (values.length - 1)) * (w - 6);
  const y = (v: number) => h - 3 - ((v - min) / (max - min || 1)) * (h - 6);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
      <path d={d} fill="none" stroke="var(--muted)" strokeOpacity={0.55} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(values.length - 1)} cy={y(values.at(-1)!)} r={3} fill="var(--accent)" stroke="var(--surface)" strokeWidth={1.5} />
    </svg>
  );
}

export interface Column { readonly key: string; readonly label: string; readonly value: number; readonly display: string }

/** Vertical columns from one baseline (weekly totals). Value printed on the latest and the highest. */
export function ColumnChart({ data, height = 190, title }: { readonly data: readonly Column[]; readonly height?: number; readonly title: string }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<Tip | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const left = 38; const right = 8; const top = 22; const bottom = 26;
  const ticks = niceTicks(Math.max(...data.map((d) => d.value), 0));
  const max = ticks.at(-1)!;
  const band = (width - left - right) / Math.max(1, data.length);
  const bar = Math.min(24, band * 0.62);
  const y = (v: number) => top + (1 - v / max) * (height - top - bottom);
  const peak = data.reduce((a, d) => (d.value > a.value ? d : a), data[0] ?? { key: '', value: 0 } as Column);
  const labelEvery = Math.ceil(data.length / Math.max(1, Math.floor((width - left) / 54)));
  const show = (d: Column, cx: number) => { setHover(d.key); setTip({ x: cx, y: y(d.value) - 8, value: d.display, label: d.label }); };

  return (
    <div className="chart" ref={ref} onPointerLeave={() => { setTip(null); setHover(null); }}>
      <svg width={width} height={height} role="img" aria-label={`${title}: ${data.map((d) => `${d.label} ${d.display}`).join(', ')}`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} className="grid-line" />
            <text x={left - 8} y={y(t) + 4} className="axis" textAnchor="end">{compact(t)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = left + band * i + band / 2;
          const h = Math.max(0, y(0) - y(d.value));
          const r = Math.min(4, h, bar / 2);
          const x0 = cx - bar / 2; const y0 = y(d.value);
          const path = h <= 0 ? '' : `M${x0},${y(0)} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + bar - r} Q${x0 + bar},${y0} ${x0 + bar},${y0 + r} V${y(0)} Z`;
          const labelled = d.value > 0 && (i === data.length - 1 || d.key === peak.key);
          return (
            <g key={d.key}>
              {path && <path d={path} className={`col ${hover === d.key ? 'on' : ''} ${i === data.length - 1 ? 'now' : ''}`} />}
              {labelled && <text x={cx} y={y0 - 6} className="col-val" textAnchor="middle">{d.display}</text>}
              {i % labelEvery === 0 || i === data.length - 1 ? <text x={cx} y={height - 8} className="axis" textAnchor="middle">{d.label}</text> : null}
              <rect x={cx - band / 2} y={top} width={band} height={height - top - bottom} fill="transparent" tabIndex={0}
                aria-label={`${d.label}: ${d.display}`} onPointerMove={() => show(d, cx)} onFocus={() => show(d, cx)} onBlur={() => setTip(null)} />
            </g>
          );
        })}
        <line x1={left} x2={width - right} y1={y(0)} y2={y(0)} className="base-line" />
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

export interface Point { readonly date: string; readonly value: number }

/** One series over time: 2px line, a 10% wash, crosshair that snaps to the nearest entry. */
export function LineChart({ points, unit, height = 200, title }: { readonly points: readonly Point[]; readonly unit: string; readonly height?: number; readonly title: string }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<Tip | null>(null);
  const [at, setAt] = useState<number | null>(null);
  if (points.length < 2) return <p className="muted small">Log on two different days to see the line.</p>;
  const left = 40; const right = 56; const top = 16; const bottom = 26;
  const vs = points.map((p) => p.value);
  const pad = Math.max(0.5, (Math.max(...vs) - Math.min(...vs)) * 0.15);
  const lo = Math.floor(Math.min(...vs) - pad); const hi = Math.ceil(Math.max(...vs) + pad);
  const t0 = Date.parse(points[0]!.date); const t1 = Math.max(t0 + 1, Date.parse(points.at(-1)!.date));
  const x = (d: string) => left + ((Date.parse(d) - t0) / (t1 - t0)) * (width - left - right);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const area = `${line} L${x(points.at(-1)!.date).toFixed(1)},${height - bottom} L${x(points[0]!.date).toFixed(1)},${height - bottom} Z`;
  const mid = Math.round(((lo + hi) / 2) * 10) / 10;
  const last = points.at(-1)!;

  const snap = (px: number) => {
    let best = 0;
    points.forEach((p, i) => { if (Math.abs(x(p.date) - px) < Math.abs(x(points[best]!.date) - px)) best = i; });
    const p = points[best]!;
    setAt(best);
    setTip({ x: x(p.date), y: y(p.value) - 10, value: `${fmt.format(p.value)} ${unit}`, label: shortDate(p.date) });
  };

  return (
    <div className="chart" ref={ref}>
      <svg width={width} height={height} role="img" aria-label={`${title}: ${fmt.format(points[0]!.value)} to ${fmt.format(last.value)} ${unit}`}
        tabIndex={0}
        onPointerMove={(e) => snap(e.clientX - e.currentTarget.getBoundingClientRect().left)}
        onPointerLeave={() => { setTip(null); setAt(null); }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          const i = Math.min(points.length - 1, Math.max(0, (at ?? points.length) + (e.key === 'ArrowLeft' ? -1 : 1)));
          snap(x(points[i]!.date));
        }}
        onBlur={() => { setTip(null); setAt(null); }}>
        {[hi, mid, lo].map((t) => (
          <g key={t}>
            <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} className="grid-line" />
            <text x={left - 8} y={y(t) + 4} className="axis" textAnchor="end">{fmt.format(t)}</text>
          </g>
        ))}
        <path d={area} className="area" />
        <path d={line} className="line" />
        {at !== null && <line x1={x(points[at]!.date)} x2={x(points[at]!.date)} y1={top} y2={height - bottom} className="crosshair" />}
        {at !== null && <circle cx={x(points[at]!.date)} cy={y(points[at]!.value)} r={5} className="dot" />}
        <circle cx={x(last.date)} cy={y(last.value)} r={4.5} className="dot" />
        <text x={x(last.date) + 10} y={y(last.value) + 4} className="end-label">{fmt.format(last.value)} {unit}</text>
        <text x={left} y={height - 8} className="axis">{shortDate(points[0]!.date)}</text>
        <text x={width - right} y={height - 8} className="axis" textAnchor="end">{shortDate(last.date)}</text>
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

export interface HeatDay { readonly date: string; readonly level: 0 | 1 | 2 | 3 | 4; readonly restDay: boolean; readonly label: string }

/** Pure: sets per day → 0-4 intensity (0 = no training). Quartiles of the member's own active days. */
export function heatLevels(values: readonly number[]): (0 | 1 | 2 | 3 | 4)[] {
  const active = values.filter((v) => v > 0).sort((a, b) => a - b);
  const q = (p: number) => active[Math.min(active.length - 1, Math.floor(p * active.length))] ?? 0;
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  return values.map((v) => (v <= 0 ? 0 : v <= q1 ? 1 : v <= q2 ? 2 : v <= q3 ? 3 : 4));
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** Weeks as columns, Sunday-Saturday as rows. One hue, light to dark; rest days get a dotted outline. */
export function ActivityHeatmap({ days }: { readonly days: readonly HeatDay[] }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const cell = 15; const gap = 3; const left = 16;
  const firstDow = new Date(`${days[0]?.date ?? '2026-01-04'}T00:00:00Z`).getUTCDay();
  const cols = Math.ceil((firstDow + days.length) / 7);
  const w = left + cols * (cell + gap); const h = 7 * (cell + gap);
  return (
    <div className="chart heat" onPointerLeave={() => setTip(null)}>
      <svg width={w} height={h} role="img" aria-label={`Training days: ${days.filter((d) => d.level > 0).length} of ${days.length}`}>
        {WEEKDAYS.map((d, i) => (i % 2 === 1 ? <text key={i} x={0} y={i * (cell + gap) + cell - 3} className="axis">{d}</text> : null))}
        {days.map((d, i) => {
          const slot = firstDow + i;
          const cx = left + Math.floor(slot / 7) * (cell + gap);
          const cy = (slot % 7) * (cell + gap);
          const show = () => setTip({ x: cx + cell / 2, y: cy - 6, value: d.label, label: shortDate(d.date) });
          return (
            <rect key={d.date} x={cx} y={cy} width={cell} height={cell} rx={3.5}
              className={`heat-cell l${d.level} ${d.restDay && d.level === 0 ? 'rest' : ''}`} tabIndex={0} aria-label={`${shortDate(d.date)}: ${d.label}`}
              onPointerMove={show} onFocus={show} onBlur={() => setTip(null)} />
          );
        })}
      </svg>
      <div className="heat-legend small muted" aria-hidden="true">
        Less {[0, 1, 2, 3, 4].map((l) => <span key={l} className={`heat-key l${l}`} />)} More
        <span className="rest-item"><span className="heat-key rest" /> Rest day</span>
      </div>
      <Tooltip tip={tip} />
    </div>
  );
}

/** Ranked rows, one bar each, against the largest. */
export function MeterList({ rows }: { readonly rows: readonly { key: string; label: ReactNode; value: number; display: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="meters">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="meter-name">{r.label}</span>
          <span className="meter-track" aria-hidden="true"><span className="meter-fill" style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <span className="meter-val">{r.display}</span>
        </li>
      ))}
    </ul>
  );
}

/** Same numbers as a chart, as a table (screen readers, print, and anyone who prefers it). */
export function TableView({ head, rows }: { readonly head: readonly string[]; readonly rows: readonly (readonly ReactNode[])[] }) {
  return (
    <details className="table-view">
      <summary>Show as table</summary>
      <table>
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
      </table>
    </details>
  );
}
