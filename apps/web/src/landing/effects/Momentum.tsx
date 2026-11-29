// Effect 3 — object click momentum. Plates and dumbbells you can flick, drag and throw; they keep
// their momentum, bounce off the walls and each other. 2D canvas physics (cheap on phones).
import { useEffect, useRef } from 'react';
import { COLORS, DISPLAY_FONT, isCoarsePointer, useReducedMotion } from '../gl/stage';

interface Body { x: number; y: number; vx: number; vy: number; r: number; a: number; va: number; kind: 'plate' | 'bell' | 'kettle'; label: string }

const LABELS = ['20', '15', '10', '5', '2.5', '25', '20', '10'];

function makeBodies(w: number, h: number): Body[] {
  const n = isCoarsePointer() ? 7 : 11;
  return Array.from({ length: n }, (_, i) => {
    const kind = (['plate', 'bell', 'kettle'] as const)[i % 3] ?? 'plate';
    const r = Math.max(26, Math.min(w, h) * (kind === 'plate' ? 0.075 : 0.06)) * (0.8 + (i % 3) * 0.15);
    return { x: r + ((i * 137) % Math.max(1, w - 2 * r)), y: r + ((i * 89) % Math.max(1, h * 0.5)), vx: (i % 2 ? 1 : -1) * 60, vy: 0, r, a: i, va: 0, kind, label: LABELS[i % LABELS.length] ?? '10' };
  });
}

function draw(ctx: CanvasRenderingContext2D, b: Body) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.a);
  if (b.kind === 'plate') {
    ctx.fillStyle = '#1d1e21';
    ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLORS.ember; ctx.lineWidth = b.r * 0.12;
    ctx.beginPath(); ctx.arc(0, 0, b.r * 0.82, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath(); ctx.arc(0, 0, b.r * 0.16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS.bone; ctx.font = `${b.r * 0.42}px ${DISPLAY_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(b.label, 0, -b.r * 0.46);
  } else if (b.kind === 'bell') {
    ctx.fillStyle = COLORS.steel;
    ctx.fillRect(-b.r, -b.r * 0.09, b.r * 2, b.r * 0.18);
    ctx.fillStyle = COLORS.ember;
    for (const s of [-1, 1]) ctx.fillRect(s * b.r * 0.62 - b.r * 0.16, -b.r * 0.5, b.r * 0.32, b.r);
  } else {
    ctx.fillStyle = COLORS.bone;
    ctx.beginPath(); ctx.arc(0, b.r * 0.15, b.r * 0.78, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLORS.bone; ctx.lineWidth = b.r * 0.18;
    ctx.beginPath(); ctx.arc(0, -b.r * 0.55, b.r * 0.38, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = COLORS.ink; ctx.font = `${b.r * 0.5}px ${DISPLAY_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('16', 0, b.r * 0.2);
  }
  ctx.restore();
}

function collide(a: Body, b: Body) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const overlap = a.r + b.r - dist;
  if (overlap <= 0) return;
  const nx = dx / dist, ny = dy / dist;
  a.x -= nx * overlap / 2; a.y -= ny * overlap / 2;
  b.x += nx * overlap / 2; b.y += ny * overlap / 2;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel > 0) return;
  const j = -(1.8 * rel) / 2;
  a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny;
  a.va -= rel * 0.004; b.va += rel * 0.004;
}

export function Momentum() {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const host = box.current, c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!host || !c || !ctx) return undefined;
    let w = 1, h = 1, bodies: Body[] = [];
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      const r = host.getBoundingClientRect();
      w = r.width; h = r.height;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bodies.length === 0) bodies = makeBodies(w, h);
      if (reduced) render();
    };
    const render = () => { ctx.clearRect(0, 0, w, h); bodies.forEach((b) => draw(ctx, b)); };

    let drag: { b: Body; ox: number; oy: number; lx: number; ly: number; lt: number } | null = null;
    const pos = (e: PointerEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const down = (e: PointerEvent) => {
      const p = pos(e);
      const hit = [...bodies].reverse().find((b) => Math.hypot(b.x - p.x, b.y - p.y) < b.r * 1.1);
      if (hit) {
        drag = { b: hit, ox: hit.x - p.x, oy: hit.y - p.y, lx: p.x, ly: p.y, lt: performance.now() };
        c.setPointerCapture(e.pointerId);
        e.preventDefault();
      } else {
        // a click in empty space is a shockwave
        for (const b of bodies) {
          const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1;
          const f = Math.max(0, 900 - d * 2.2);
          b.vx += (dx / d) * f; b.vy += (dy / d) * f; b.va += (Math.random() - 0.5) * 8;
        }
      }
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      const p = pos(e), now = performance.now(), dt = Math.max(0.008, (now - drag.lt) / 1000);
      drag.b.vx = (p.x - drag.lx) / dt; drag.b.vy = (p.y - drag.ly) / dt;
      drag.b.x = p.x + drag.ox; drag.b.y = p.y + drag.oy;
      drag.lx = p.x; drag.ly = p.y; drag.lt = now;
    };
    const up = () => { if (drag) drag.b.va += drag.b.vx * 0.004; drag = null; };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);

    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();
    if (reduced) {
      return () => { ro.disconnect(); c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up); };
    }

    let raf = 0, visible = false, last = performance.now();
    const step = (now: number) => {
      raf = 0;
      if (!visible || document.hidden) return;
      const dt = Math.min(0.033, (now - last) / 1000); last = now;
      for (const b of bodies) {
        if (drag?.b !== b) {
          b.vy += 1400 * dt;
          b.x += b.vx * dt; b.y += b.vy * dt;
          b.vx *= 0.995; b.va *= 0.985;
        }
        b.a += b.va * dt;
        if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.7; }
        if (b.x > w - b.r) { b.x = w - b.r; b.vx = -Math.abs(b.vx) * 0.7; }
        if (b.y < b.r) { b.y = b.r; b.vy = Math.abs(b.vy) * 0.7; }
        if (b.y > h - b.r) { b.y = h - b.r; b.vy = -Math.abs(b.vy) * 0.55; b.vx *= 0.96; b.va = b.vx / b.r; }
      }
      for (let i = 0; i < bodies.length; i++) for (let j = i + 1; j < bodies.length; j++) { const a = bodies[i], b = bodies[j]; if (a && b) collide(a, b); }
      render();
      raf = requestAnimationFrame(step);
    };
    const io = new IntersectionObserver(([en]) => { visible = Boolean(en?.isIntersecting); if (visible && !raf) { last = performance.now(); raf = requestAnimationFrame(step); } });
    io.observe(c);
    const onVis = () => { if (!document.hidden && visible && !raf) { last = performance.now(); raf = requestAnimationFrame(step); } };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', onVis);
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move); c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up);
    };
  }, [reduced]);

  return (
    <section className="lp-section lp-momentum" aria-labelledby="mo-title">
      <div className="lp-section-head">
        <p className="lp-eyebrow">Warm-up</p>
        <h2 id="mo-title" className="lp-display">Throw some weight around</h2>
        <p className="lp-lede">{reduced ? 'Motion is reduced on your device, so the plates are resting.' : 'Grab a plate and fling it. Tap empty floor for a shockwave. Every lift you log in DTGym keeps that momentum going.'}</p>
      </div>
      <div ref={box} className="mo-floor"><canvas ref={canvas} aria-label="Interactive gym plates you can drag and throw" role="img" /></div>
    </section>
  );
}
