// Effect 9 — cylinder carousel. Feature cards sit on the inside of a CSS-3D drum. Drag or swipe to
// spin it (with inertia), use the arrow buttons or keys, or let it idle-rotate.
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../gl/stage';

const ITEMS = [
  { tag: 'Coach', title: 'Ask anything', body: '“What should I train today?” answered from your plan.' },
  { tag: 'Day swap', title: 'Rebuild a day', body: '“Only 3 chest, 3 shoulder on Sunday” — one tap to accept.' },
  { tag: 'Streak', title: 'Keep the fire', body: 'Rest days on your plan never break it.' },
  { tag: 'Timer', title: 'Hours in the gym', body: 'Check in, check out, see the week.' },
  { tag: 'Water', title: 'Drink up', body: 'Glass taps and gentle reminders.' },
  { tag: 'Videos', title: 'Upper chest?', body: 'Form demos per muscle part.' },
  { tag: 'Library', title: '100+ exercises', body: 'Demo videos and goal ratings.' },
  { tag: 'Progress', title: 'PRs and charts', body: 'Weight, volume and body weight over time.' },
] as const;

const STEP = 360 / ITEMS.length;

export function Cylinder() {
  const drum = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const angle = useRef(0);
  const vel = useRef(0);
  const [front, setFront] = useState(0);
  const spinRef = useRef<(d: number) => void>(() => undefined);

  useEffect(() => {
    const el = drum.current;
    if (!el) return undefined;
    let raf = 0, dragging = false, lastX = 0, lastT = 0, idleAt = performance.now(), visible = true, last = performance.now();
    const apply = () => {
      el.style.setProperty('--angle', `${angle.current}deg`);
      const idx = ((Math.round(-angle.current / STEP) % ITEMS.length) + ITEMS.length) % ITEMS.length;
      setFront((f) => (f === idx ? f : idx));
    };
    const tick = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!dragging) {
        if (Math.abs(vel.current) > 2) { angle.current += vel.current * dt; vel.current *= Math.exp(-dt * 2.4); idleAt = now; }
        else {
          // idle-rotate after a pause; otherwise settle onto the nearest card
          if (!reduced && now - idleAt > 3500) angle.current -= 10 * dt;
          else angle.current += (Math.round(angle.current / STEP) * STEP - angle.current) * (1 - Math.exp(-dt * 6));
        }
      }
      apply();
      if (visible && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const kick = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    const down = (e: PointerEvent) => { dragging = true; lastX = e.clientX; lastT = performance.now(); vel.current = 0; el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now(), dx = e.clientX - lastX;
      angle.current += dx * 0.35;
      vel.current = (dx * 0.35) / Math.max(0.008, (now - lastT) / 1000);
      lastX = e.clientX; lastT = now; idleAt = now;
      kick();
    };
    const up = () => { dragging = false; idleAt = performance.now(); kick(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    const io = new IntersectionObserver(([en]) => { visible = Boolean(en?.isIntersecting); kick(); });
    io.observe(el);
    const onVis = () => kick();
    document.addEventListener('visibilitychange', onVis);
    spinRef.current = (d: number) => { angle.current = Math.round(angle.current / STEP + d) * STEP; vel.current = 0; idleAt = performance.now(); kick(); };
    apply();
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
    };
  }, [reduced]);

  const spin = (d: number) => spinRef.current(d);

  return (
    <section className="lp-section lp-cylinder" aria-labelledby="cy-title">
      <div className="lp-section-head">
        <p className="lp-eyebrow">Everything included</p>
        <h2 id="cy-title" className="lp-display">Spin the rack</h2>
      </div>
      <div
        className="cy-viewport"
        tabIndex={0}
        role="group"
        aria-roledescription="carousel"
        aria-label="DTGym features"
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') spin(1); if (e.key === 'ArrowRight') spin(-1); }}
      >
        <div ref={drum} className="cy-drum" style={{ '--count': ITEMS.length } as React.CSSProperties}>
          {ITEMS.map((it, i) => (
            <article key={it.title} className={`cy-card ${i === front ? 'is-front' : ''}`} style={{ '--i': i } as React.CSSProperties} aria-hidden={i !== front}>
              <span className="lp-eyebrow">{it.tag}</span>
              <h3>{it.title}</h3>
              <p>{it.body}</p>
            </article>
          ))}
        </div>
      </div>
      <div className="cy-controls">
        <button type="button" className="lp-btn" onClick={() => spin(1)} aria-label="Previous feature">←</button>
        <span aria-live="polite">{front + 1} / {ITEMS.length}</span>
        <button type="button" className="lp-btn" onClick={() => spin(-1)} aria-label="Next feature">→</button>
      </div>
    </section>
  );
}
