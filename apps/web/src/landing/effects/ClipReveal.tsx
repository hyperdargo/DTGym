// Effect 8 — clip-path reveal. The About panels open with scroll-driven clip-path wipes: a
// diagonal blade for the image tiles, a rising curtain for each line of copy.
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useReducedMotion } from '../gl/stage';

gsap.registerPlugin(ScrollTrigger);

const LINES = ['A gym app built', 'for the people', 'who actually train.'] as const;

const PILLARS = [
  { n: '01', title: 'Your trainer stays in charge', body: 'Trainers build the weekly plan. Members see exactly that plan, with their numbers. Day swaps from the coach need your tap and never touch the original.' },
  { n: '02', title: 'One account, every screen', body: 'The same login works on the website and the Android app. Your gym creates it, so nobody signs up with a stranger’s gym.' },
  { n: '03', title: 'Private by default', body: 'The AI runs on the gym’s own server. Keys stay on the server, and your chats are visible only to you and your trainer.' },
] as const;

export function ClipReveal() {
  const root = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = root.current;
    if (!el || reduced) return undefined;
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>('.cr-line').forEach((line, i) => {
        gsap.fromTo(line, { clipPath: 'inset(100% 0% 0% 0%)', y: 40 }, { clipPath: 'inset(0% 0% 0% 0%)', y: 0, duration: 0.9, delay: i * 0.08, ease: 'power4.out', scrollTrigger: { trigger: line, start: 'top 88%' } });
      });
      gsap.utils.toArray<HTMLElement>('.cr-tile').forEach((tile, i) => {
        gsap.fromTo(tile,
          { clipPath: i % 2 ? 'polygon(100% 0%, 100% 0%, 100% 100%, 100% 100%)' : 'polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)' },
          { clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)', ease: 'none', scrollTrigger: { trigger: tile, start: 'top 90%', end: 'top 45%', scrub: 0.5 } });
      });
      gsap.utils.toArray<HTMLElement>('.cr-pillar').forEach((p) => {
        gsap.fromTo(p, { clipPath: 'circle(0% at 0% 0%)' }, { clipPath: 'circle(150% at 0% 0%)', duration: 1.1, ease: 'power3.inOut', scrollTrigger: { trigger: p, start: 'top 85%' } });
      });
    }, el);
    return () => ctx.revert();
  }, [reduced]);

  return (
    <section ref={root} className="lp-section lp-about" id="about" aria-labelledby="cr-title">
      <p className="lp-eyebrow">About DTGym</p>
      <h2 id="cr-title" className="lp-display cr-title">
        {LINES.map((l) => <span key={l} className="cr-line">{l}</span>)}
      </h2>
      <div className="cr-tiles" aria-hidden="true">
        <div className="cr-tile cr-tile-a"><span>PLAN</span></div>
        <div className="cr-tile cr-tile-b"><span>LIFT</span></div>
        <div className="cr-tile cr-tile-c"><span>REST</span></div>
      </div>
      <div className="cr-pillars">
        {PILLARS.map((p) => (
          <article key={p.n} className="cr-pillar"><span className="cr-n">{p.n}</span><h3>{p.title}</h3><p>{p.body}</p></article>
        ))}
      </div>
    </section>
  );
}
