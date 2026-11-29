// Effect 10 — agentic build. The coach "thinks" in a log while the workout assembles itself:
// skeleton → wireframe → filled card → check. Plays when scrolled into view; replayable.
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useReducedMotion } from '../gl/stage';

gsap.registerPlugin(ScrollTrigger);

const LOG = [
  { who: 'you', text: 'I can only do 3 chest and 3 shoulder on Sunday' },
  { who: 'ai', text: 'Reading your weekly plan… Sunday is a rest day.' },
  { who: 'ai', text: 'Picking from the gym library — keeping your trainer’s sets where they exist.' },
  { who: 'ai', text: 'Built “Chest & Shoulders (your pick)”. Trainer plan untouched.' },
] as const;

const CARDS = [
  { name: 'Bench Press', group: 'Chest', rx: '4 × 8 @ 50 kg' },
  { name: 'Incline Dumbbell Press', group: 'Upper chest', rx: '3 × 10' },
  { name: 'Cable Fly', group: 'Chest', rx: '3 × 10' },
  { name: 'Overhead Press', group: 'Shoulders', rx: '3 × 10' },
  { name: 'Lateral Raise', group: 'Side delts', rx: '3 × 12' },
  { name: 'Rear Delt Fly', group: 'Rear delts', rx: '3 × 12' },
] as const;

export function AgentBuild() {
  const root = useRef<HTMLElement>(null);
  const tl = useRef<gsap.core.Timeline | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const ctx = gsap.context(() => {
      const lines = gsap.utils.toArray<HTMLElement>('.ab-line');
      const cards = gsap.utils.toArray<HTMLElement>('.ab-card');
      if (reduced) {
        gsap.set([lines, cards, '.ab-cta'], { clearProps: 'all' });
        return;
      }
      const t = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
      t.set(lines, { autoAlpha: 0, y: 8 })
        .set(cards, { autoAlpha: 0, y: 26, rotateX: -35, '--fill': 0, '--wire': 0 })
        .set('.ab-cta', { autoAlpha: 0, scale: 0.9 })
        .set('.ab-check', { scale: 0 });
      lines.forEach((line, i) => {
        const text = line.querySelector<HTMLElement>('.ab-text');
        const full = text?.dataset.text ?? '';
        const typed = { n: 0 };
        t.to(line, { autoAlpha: 1, y: 0, duration: 0.25 }, i === 0 ? 0.1 : '>-0.05')
          .to(typed, { n: full.length, duration: Math.min(1.1, full.length * 0.022), ease: 'none', onUpdate: () => { if (text) text.textContent = full.slice(0, Math.round(typed.n)); } }, '<');
        if (i === 2) {
          cards.forEach((card, c) => {
            t.to(card, { autoAlpha: 1, y: 0, rotateX: 0, duration: 0.5 }, c === 0 ? '>' : '<0.12')
              .to(card, { '--wire': 1, duration: 0.35, ease: 'power1.inOut' }, '<0.1')
              .to(card, { '--fill': 1, duration: 0.35 }, '>-0.1')
              .to(card.querySelector('.ab-check'), { scale: 1, duration: 0.35, ease: 'back.out(3)' }, '>-0.15');
          });
        }
      });
      t.to('.ab-cta', { autoAlpha: 1, scale: 1, duration: 0.45, ease: 'back.out(2)' });
      tl.current = t;
      ScrollTrigger.create({ trigger: el, start: 'top 65%', once: true, onEnter: () => t.play(0) });
    }, el);
    return () => ctx.revert();
  }, [reduced]);

  return (
    <section ref={root} className="lp-section lp-agent" id="coach" aria-labelledby="ab-title">
      <div className="lp-section-head">
        <p className="lp-eyebrow">AI coach</p>
        <h2 id="ab-title" className="lp-display">Tell it what you can do.<br /><em>It rebuilds the day.</em></h2>
        <p className="lp-lede">Short on time or missing a machine? Message the coach. It builds a new workout for that day from your gym’s library, keeps your trainer’s numbers, and waits for your one-tap OK. Your trainer’s plan never changes behind your back.</p>
      </div>
      <div className="ab-grid">
        <div className="ab-log" role="log" aria-label="Coach conversation">
          {LOG.map((l) => (
            <div key={l.text} className={`ab-line ${l.who}`}>
              <span className="ab-who">{l.who === 'you' ? 'You' : 'Coach'}</span>
              <span className="ab-text" data-text={l.text}>{l.text}</span>
            </div>
          ))}
          <div className="ab-cta">
            <span className="ab-btn">Use this workout</span>
            <button type="button" className="ab-replay" onClick={() => tl.current?.play(0)} disabled={reduced}>Replay</button>
          </div>
        </div>
        <ol className="ab-board" aria-label="Generated workout">
          {CARDS.map((c) => (
            <li key={c.name} className="ab-card">
              <span className="ab-group">{c.group}</span>
              <strong>{c.name}</strong>
              <span className="ab-rx">{c.rx}</span>
              <span className="ab-check" aria-hidden="true">✓</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
