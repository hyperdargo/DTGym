// Effect 2 — 3D page flythrough. Scrolling a pinned section flies the camera down a corridor of
// ember gates past feature panels and floating dumbbells.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { BODY_FONT, canvasTexture, COLORS, DISPLAY_FONT, fontsReady, isCoarsePointer, useReducedMotion, useStage, type StageApi } from '../gl/stage';

export const FEATURES = [
  { kicker: '01 · Coach', title: 'An AI coach that knows your plan', body: 'Ask what to train, how to progress, or how your week went. Plan answers come straight from your schedule.' },
  { kicker: '02 · Streaks', title: 'Streaks that respect rest days', body: 'Check in at the gym and keep the fire going. Scheduled rest days never break it.' },
  { kicker: '03 · Timer', title: 'Every minute in the gym, counted', body: 'Live session timer, weekly hours and a 28-day heat strip.' },
  { kicker: '04 · Water', title: 'Hydration with gentle nudges', body: '3 L default goal, one-tap glasses, reminders on your schedule.' },
  { kicker: '05 · Videos', title: 'Form videos for every muscle part', body: 'Upper chest, rear delts, glutes — trainer-picked demos in the official YouTube player.' },
  { kicker: '06 · Library', title: 'Every lift, rated for your goal', body: 'Over a hundred exercises with demo videos and 1–5 ratings for strength, muscle, fat loss and more.' },
] as const;

const GAP = 13;

function panelTexture(f: (typeof FEATURES)[number]) {
  return canvasTexture(1024, 640, (ctx, w, h) => {
    ctx.fillStyle = 'rgba(16,17,19,0.92)';
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 36);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,90,31,0.75)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = COLORS.ember;
    ctx.font = `600 34px ${BODY_FONT}`;
    ctx.fillText(f.kicker.toUpperCase(), 64, 96);
    ctx.fillStyle = COLORS.bone;
    ctx.font = `78px ${DISPLAY_FONT}`;
    wrap(ctx, f.title.toUpperCase(), 64, 200, w - 128, 84);
    ctx.fillStyle = COLORS.steel;
    ctx.font = `500 34px ${BODY_FONT}`;
    wrap(ctx, f.body, 64, 470, w - 128, 46);
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  let line = '';
  let yy = y;
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > max && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lh;
    } else line = test;
  }
  ctx.fillText(line, x, yy);
}

function dumbbell(material: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.6, 12), material);
  bar.rotation.z = Math.PI / 2;
  g.add(bar);
  for (const side of [-1, 1]) {
    for (const k of [0, 1]) {
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.34 - k * 0.08, 0.34 - k * 0.08, 0.12, 28), material);
      plate.rotation.z = Math.PI / 2;
      plate.position.x = side * (0.58 + k * 0.13);
      g.add(plate);
    }
  }
  return g;
}

function setupFly(progress: { value: number }) {
  return (stage: StageApi) => {
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(COLORS.ink, 6, 30);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 80);
    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const key = new THREE.PointLight(0xff6a2a, 40, 30);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfd4ff, 1.2);
    rim.position.set(-3, 4, 2);
    scene.add(rim);

    const length = FEATURES.length * GAP + 10;
    const disposables: { dispose(): void }[] = [];
    const gateMat = new THREE.MeshBasicMaterial({ color: COLORS.ember, wireframe: true, transparent: true, opacity: 0.35 });
    const gateGeo = new THREE.TorusGeometry(4.2, 0.03, 6, 6);
    disposables.push(gateMat, gateGeo);
    for (let z = 0; z > -length; z -= 3.2) {
      const gate = new THREE.Mesh(gateGeo, gateMat);
      gate.position.z = z;
      gate.rotation.z = Math.PI / 6 + z * 0.02;
      scene.add(gate);
    }

    const panels: THREE.Mesh[] = [];
    void fontsReady().then(() => {
      FEATURES.forEach((f, i) => {
        const tex = panelTexture(f);
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.25), mat);
        const side = i % 2 === 0 ? -1 : 1;
        mesh.position.set(side * 1.55, 0.25 * Math.sin(i), -GAP * (i + 0.6));
        mesh.rotation.y = -side * 0.28;
        scene.add(mesh);
        panels.push(mesh);
        disposables.push(tex, mat, mesh.geometry);
      });
    });

    const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.85, roughness: 0.3 });
    const ember = new THREE.MeshStandardMaterial({ color: COLORS.ember, metalness: 0.4, roughness: 0.45, emissive: 0x3a0e00 });
    disposables.push(steel, ember);
    const bells: { g: THREE.Group; spin: THREE.Vector3 }[] = [];
    const count = isCoarsePointer() ? 10 : 18;
    for (let i = 0; i < count; i++) {
      const g = dumbbell(i % 3 === 0 ? ember : steel);
      const a = (i / count) * Math.PI * 2 * 3;
      g.position.set(Math.cos(a) * (2.6 + (i % 3)), Math.sin(a) * 2.2, -((i / count) * length));
      g.scale.setScalar(0.55 + (i % 4) * 0.12);
      scene.add(g);
      bells.push({ g, spin: new THREE.Vector3(0.2 + (i % 5) * 0.08, 0.3 + (i % 3) * 0.1, 0.1) });
    }

    let smooth = 0;
    return {
      resize(w: number, h: number) {
        camera.aspect = w / h;
        camera.fov = w < h ? 75 : 60;
        camera.updateProjectionMatrix();
      },
      frame(time: number, delta: number) {
        smooth += (progress.value - smooth) * (1 - Math.exp(-delta * 6));
        const z = 6 - smooth * (length - 4);
        camera.position.set(Math.sin(smooth * Math.PI * 2) * 0.6, Math.cos(smooth * Math.PI * 3) * 0.25, z);
        camera.lookAt(Math.sin(smooth * Math.PI * 2 + 0.4) * 0.3, 0, z - 6);
        key.position.set(0, 1, z - 4);
        for (const b of bells) {
          b.g.rotation.x += b.spin.x * delta;
          b.g.rotation.y += b.spin.y * delta;
          b.g.position.y += Math.sin(time + b.g.position.z) * 0.002;
        }
        for (const p of panels) {
          const d = Math.abs(p.position.z - z + 4);
          (p.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(1.4 - d / 9, 0, 1);
        }
        stage.renderer.render(scene, camera);
      },
      dispose() {
        scene.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry !== gateGeo) o.geometry.dispose(); });
        disposables.forEach((d) => d.dispose());
      },
    };
  };
}

export function Flythrough() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const progress = useRef({ value: 0 });
  const reduced = useReducedMotion();
  const setup = useRef(setupFly(progress.current)).current;
  const status = useStage(canvas, setup, !reduced);
  const fallback = reduced || status === 'failed';

  useEffect(() => {
    if (fallback || !wrap.current) return undefined;
    const st = ScrollTrigger.create({ trigger: wrap.current, start: 'top top', end: 'bottom bottom', scrub: true, onUpdate: (s) => { progress.current.value = s.progress; } });
    return () => st.kill();
  }, [fallback]);

  return (
    <section className={`lp-fly ${fallback ? 'is-static' : ''}`} id="features" aria-labelledby="fly-title">
      <div ref={wrap} className="lp-fly-track">
        <div className="lp-fly-sticky">
          {!fallback && <div ref={canvas} className="lp-gl" />}
          <div className="lp-fly-title">
            <p className="lp-eyebrow">Inside DTGym</p>
            <h2 id="fly-title" className="lp-display">Fly through<br />the app</h2>
            {!fallback && <p className="lp-scroll-hint" aria-hidden="true">Scroll ↓</p>}
          </div>
        </div>
      </div>
      <ul className={fallback ? 'lp-feature-grid' : 'sr-only'}>
        {FEATURES.map((f) => (
          <li key={f.title} className="lp-feature-card"><span className="lp-eyebrow">{f.kicker}</span><h3>{f.title}</h3><p>{f.body}</p></li>
        ))}
      </ul>
    </section>
  );
}
