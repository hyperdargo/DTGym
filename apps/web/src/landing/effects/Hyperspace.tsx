// Effect 7 — hyperspace tunnel. Star streaks rush toward you at the bottom of the page and jump
// to light speed as you reach the footer (or hover the sign-in button).
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BRAND, DTGymLogo } from '@gym/ui-core';
import { isCoarsePointer, useReducedMotion, useStage, type StageApi } from '../gl/stage';
import { APK_URL } from './PhoneFlip';

const DEPTH = 120;

function setupTunnel(state: { warp: number; boost: number }) {
  return (stage: StageApi) => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, DEPTH + 10);
    const count = isCoarsePointer() ? 700 : 1600;
    const pos = new Float32Array(count * 6);
    const col = new Float32Array(count * 6);
    const stars = Array.from({ length: count }, (_, i) => {
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 9;
      const ember = i % 7 === 0;
      const c = ember ? [1, 0.38, 0.14] : [0.92, 0.9, 0.86];
      col.set([...c, ...c.map((v) => v * 0.05)], i * 6);
      return { x: Math.cos(a) * r, y: Math.sin(a) * r, z: -Math.random() * DEPTH };
    });
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pos, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
    scene.add(new THREE.LineSegments(geo, mat));
    let speed = 8;
    return {
      resize(w: number, h: number) { camera.aspect = w / h; camera.updateProjectionMatrix(); },
      frame(time: number, delta: number) {
        const target = 8 + state.warp * 70 + state.boost * 60;
        speed += (target - speed) * (1 - Math.exp(-delta * 3));
        const streak = 0.15 + speed * 0.022;
        stars.forEach((s, i) => {
          s.z += speed * delta;
          if (s.z > 2) s.z -= DEPTH;
          pos.set([s.x, s.y, s.z, s.x, s.y, s.z - streak], i * 6);
        });
        posAttr.needsUpdate = true;
        camera.rotation.z = time * 0.05;
        camera.fov = 70 + Math.min(25, speed * 0.25);
        camera.updateProjectionMatrix();
        stage.renderer.render(scene, camera);
      },
      dispose() { geo.dispose(); mat.dispose(); },
    };
  };
}

export function Hyperspace() {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const state = useRef({ warp: 0, boost: 0 });
  const reduced = useReducedMotion();
  const setup = useRef(setupTunnel(state.current)).current;
  const status = useStage(canvas, setup, !reduced);
  const fallback = reduced || status === 'failed';

  useEffect(() => {
    if (fallback || !root.current) return undefined;
    const st = ScrollTrigger.create({ trigger: root.current, start: 'top bottom', end: 'bottom bottom', scrub: true, onUpdate: (s) => { state.current.warp = s.progress; } });
    return () => st.kill();
  }, [fallback]);

  const boost = (on: boolean) => () => { state.current.boost = on ? 1 : 0; };

  return (
    <footer ref={root} className={`lp-hyper ${fallback ? 'is-static' : ''}`} aria-labelledby="hy-title">
      {!fallback && <div ref={canvas} className="lp-gl" />}
      <div className="hy-content">
        <h2 id="hy-title" className="lp-display">Ready when<br />you are.</h2>
        <div className="hy-actions">
          <Link className="lp-btn lp-btn-primary" to="/login" onPointerEnter={boost(true)} onPointerLeave={boost(false)} onFocus={boost(true)} onBlur={boost(false)}>Sign in to DTGym</Link>
          <Link className="lp-btn" to="/signup">Create an account</Link>
          <a className="lp-btn" href={APK_URL} download>Get the Android app</a>
        </div>
        <div className="hy-foot">
          <DTGymLogo size={26} />
          <nav aria-label="Footer">
            <a href="#about">About</a>
            <a href="#features">Features</a>
            <a href="#app">App</a>
            <a href={BRAND.discordUrl} target="_blank" rel="noopener noreferrer">{BRAND.community} Discord</a>
          </nav>
          <p className="lp-fine">© {new Date().getFullYear()} DTGym · a {BRAND.community} project</p>
        </div>
      </div>
    </footer>
  );
}
