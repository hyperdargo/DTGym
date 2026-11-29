// Effect 6 — 3D product flip. A CSS-3D phone turns with scroll (and tilts toward the pointer),
// flipping from the DTGym home screen to its back, next to the Android APK download.
import { useEffect, useRef } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DTGymMark } from '@gym/ui-core';
import { useReducedMotion } from '../gl/stage';

gsap.registerPlugin(ScrollTrigger);

export const APK_URL = '/downloads/DTGym.apk';

const STEPS = [
  'Download DTGym.apk on your Android phone (Android 8 or newer).',
  'Open it. If Android asks, allow installs from your browser for this one file.',
  'Sign in with the account your gym created for you.',
] as const;

function Screen() {
  return (
    <div className="pf-screen">
      <div className="pf-status"><span>9:41</span><span>●●●</span></div>
      <p className="pf-hi">Morning, Sam</p>
      <div className="pf-timer"><span>In the gym</span><strong>00:42:18</strong></div>
      <div className="pf-row"><span>Streak</span><strong>12 days</strong></div>
      <div className="pf-row"><span>Water</span><strong>1.8 / 3 L</strong></div>
      <div className="pf-today">
        <span>Today · Push</span>
        <ul><li>Bench Press <em>4×8</em></li><li>Incline DB <em>3×10</em></li><li>Lateral Raise <em>3×12</em></li></ul>
      </div>
      <div className="pf-chat">Coach: Nice — bench is up 2.5 kg this week.</div>
    </div>
  );
}

export function PhoneFlip() {
  const section = useRef<HTMLElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = section.current, ph = phone.current;
    if (!el || !ph || reduced) return undefined;
    const ctx = gsap.context(() => {
      gsap.fromTo(ph, { '--ry': -28, '--rx': 8 }, { '--ry': 332, '--rx': -6, ease: 'none', scrollTrigger: { trigger: el, start: 'top 85%', end: 'bottom 15%', scrub: 0.6 } });
    }, el);
    const tilt = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ph.style.setProperty('--tx', String(((e.clientX - r.left) / r.width - 0.5) * 14));
      ph.style.setProperty('--ty', String(((e.clientY - r.top) / r.height - 0.5) * -10));
    };
    el.addEventListener('pointermove', tilt, { passive: true });
    return () => { el.removeEventListener('pointermove', tilt); ctx.revert(); };
  }, [reduced]);

  return (
    <section ref={section} className="lp-section lp-app" id="app" aria-labelledby="pf-title">
      <div className="pf-stage" aria-hidden="true">
        <div ref={phone} className={`pf-phone ${reduced ? 'is-static' : ''}`}>
          <div className="pf-face pf-front"><Screen /></div>
          <div className="pf-face pf-back"><DTGymMark size={96} /><span>DTGym</span></div>
          <div className="pf-edge" />
        </div>
        <div className="pf-shadow" />
      </div>
      <div className="pf-copy">
        <p className="lp-eyebrow">Android app</p>
        <h2 id="pf-title" className="lp-display">Your gym,<br />in your pocket</h2>
        <p className="lp-lede">Background music that survives the screen turning off, water reminders that work without signal, and the same coach and workouts as the website.</p>
        <a className="lp-btn lp-btn-primary" href={APK_URL} download>Download the APK</a>
        <ol className="pf-steps">{STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
        <p className="lp-fine">The APK is built by DTGym itself, not from an app store. iPhone? Use the website — it works on any browser.</p>
      </div>
    </section>
  );
}
