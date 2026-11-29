// Public DTGym landing page: hero → about → features flythrough → AI coach → warm-up playground →
// carousel → pocket genie → Android app → particles → hyperspace footer.
import '@fontsource/anton/400.css';
import '@fontsource-variable/inter-tight';
import './landing.css';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BRAND, DTEmpireWatermark, DTGymLogo } from '@gym/ui-core';
import { useSession } from '../session';
import { LiquidHero } from './effects/LiquidHero';
import { ClipReveal } from './effects/ClipReveal';
import { Flythrough } from './effects/Flythrough';
import { AgentBuild } from './effects/AgentBuild';
import { Momentum } from './effects/Momentum';
import { Cylinder } from './effects/Cylinder';
import { GenieCard } from './effects/GenieCard';
import { APK_URL, PhoneFlip } from './effects/PhoneFlip';
import { ParticleLogo } from './effects/ParticleLogo';
import { Hyperspace } from './effects/Hyperspace';

gsap.registerPlugin(ScrollTrigger);

export function LandingPage() {
  const { me } = useSession();

  useEffect(() => {
    document.documentElement.classList.add('lp-root');
    // fonts and lazy sections change heights; re-measure scroll triggers once things settle
    const t = window.setTimeout(() => ScrollTrigger.refresh(), 600);
    void document.fonts?.ready.then(() => ScrollTrigger.refresh());
    return () => { window.clearTimeout(t); document.documentElement.classList.remove('lp-root'); };
  }, []);

  const appLink = me ? { to: '/', label: 'Open the app' } : { to: '/login', label: 'Sign in' };

  return (
    <div className="lp">
      <a className="lp-skip" href="#lp-main">Skip to content</a>
      <header className="lp-nav">
        <Link to="/" className="lp-brand" aria-label="DTGym home"><DTGymLogo size={30} /></Link>
        <nav aria-label="Main">
          <a href="#about">About</a>
          <a href="#features">Features</a>
          <a href="#coach">Coach</a>
          <a href="#app">App</a>
          <a href={BRAND.discordUrl} target="_blank" rel="noopener noreferrer">Community</a>
        </nav>
        <Link className="lp-btn lp-btn-primary lp-nav-cta" to={appLink.to}>{appLink.label}</Link>
      </header>

      <main id="lp-main">
        <LiquidHero>
          <p className="lp-eyebrow">DTGym · by {BRAND.community}</p>
          <h1 id="lp-hero-title" className="lp-hero-title">Train with a coach<br />in your pocket.</h1>
          <p className="lp-lede">Your trainer’s plan, an AI coach that adapts your day, streaks, a gym timer, water reminders and form videos for every muscle. On the web and Android.</p>
          <div className="lp-hero-actions">
            <Link className="lp-btn lp-btn-primary" to={appLink.to}>{appLink.label}</Link>
            <a className="lp-btn" href={APK_URL} download>Download for Android</a>
          </div>
        </LiquidHero>
        <ClipReveal />
        <Flythrough />
        <AgentBuild />
        <Momentum />
        <Cylinder />
        <GenieCard />
        <PhoneFlip />
        <ParticleLogo />
      </main>
      <Hyperspace />
      <DTEmpireWatermark />
    </div>
  );
}
