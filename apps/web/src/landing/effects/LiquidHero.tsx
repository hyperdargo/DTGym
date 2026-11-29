// Effect 1 — liquid cursor reveal. A metaball trail follows the pointer and melts the dark layer
// away to show a second layer. Touch: follows the finger; idle: drifts on its own.
import { useRef } from 'react';
import * as THREE from 'three';
import { BODY_FONT, canvasTexture, COLORS, DISPLAY_FONT, fontsReady, useReducedMotion, useStage, type StageApi } from '../gl/stage';

const POINTS = 22;
const BASE_LINES = ['NO', 'EXCUSES', 'TODAY'] as const;
const REVEAL_LINES = ['YOUR', 'COACH IS', 'READY'] as const;

const vertex = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const fragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uBase, uReveal;
uniform vec3 uPoints[${POINTS}];
uniform float uAspect, uTime;
float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y); }
void main(){
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  float field = 0.;
  for (int i = 0; i < ${POINTS}; i++) {
    vec3 pt = uPoints[i];
    vec2 d = p - vec2(pt.x * uAspect, pt.y);
    field += pt.z * 0.0042 / (dot(d, d) + 0.0004);
  }
  field += (noise(vUv * 7. + uTime * .35) - .5) * .45 * min(field, 1.6);
  float m = smoothstep(.85, 1.05, field);
  float rim = smoothstep(.62, .85, field) * (1. - m);
  vec3 base = texture2D(uBase, vUv).rgb;
  vec2 warp = (vUv - .5) * (1. - m * .015);
  vec3 reveal = texture2D(uReveal, warp + .5).rgb;
  vec3 col = mix(base, reveal, m) + vec3(1., .35, .1) * rim * .55;
  gl_FragColor = vec4(col, 1.);
}`;

function drawLayer(ctx: CanvasRenderingContext2D, w: number, h: number, lines: readonly string[], reveal: boolean) {
  if (reveal) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#ff7a2f');
    g.addColorStop(1, COLORS.emberDeep);
    ctx.fillStyle = g;
  } else ctx.fillStyle = COLORS.ink;
  ctx.fillRect(0, 0, w, h);
  // texture: fine grid on the dark layer, diagonal hatch on the ember layer
  ctx.globalAlpha = reveal ? 0.12 : 0.07;
  ctx.strokeStyle = reveal ? COLORS.ink : COLORS.bone;
  ctx.lineWidth = 1;
  const step = Math.round(w / 36);
  for (let x = 0; x < w + h; x += step) {
    ctx.beginPath();
    if (reveal) { ctx.moveTo(x, 0); ctx.lineTo(x - h, h); } else { ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.moveTo(0, x); ctx.lineTo(w, x); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // portrait: big and left-aligned above the copy; landscape: right column, clear of the copy
  const portrait = w < h * 1.1;
  const size = portrait ? Math.min(w * 0.2, h * 0.17) : Math.min(w * 0.13, h * 0.2);
  ctx.font = `${size}px ${DISPLAY_FONT}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = portrait ? 'left' : 'right';
  const left = portrait ? w * 0.06 : w * 0.94;
  const top = h * (portrait ? 0.15 : 0.2);
  lines.forEach((line, i) => {
    const y = top + size * (i + 1) * 0.98;
    if (reveal) {
      ctx.fillStyle = COLORS.ink;
      ctx.fillText(line, left, y);
    } else {
      ctx.lineWidth = Math.max(2, size * 0.018);
      ctx.strokeStyle = COLORS.bone;
      ctx.strokeText(line, left, y);
    }
  });
  ctx.font = `600 ${Math.max(12, size * 0.11)}px ${BODY_FONT}`;
  ctx.fillStyle = reveal ? COLORS.ink : COLORS.steel;
  ctx.fillText(reveal ? 'AI COACH · STREAKS · DAY SWAPS' : 'DTGYM · MOVE THE CURSOR', left, top - size * 0.1);
}

function setupHero(stage: StageApi) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const points = Array.from({ length: POINTS }, () => new THREE.Vector3(0.5, 0.5, 0));
  const uniforms = {
    uBase: { value: null as THREE.Texture | null },
    uReveal: { value: null as THREE.Texture | null },
    uPoints: { value: points },
    uAspect: { value: 1 },
    uTime: { value: 0 },
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms }));
  scene.add(mesh);

  const target = { x: 0.7, y: 0.45, active: false, lastMove: 0 };
  const head = { x: 0.7, y: 0.45 };
  let cursor = 0;
  let acc = 0;

  const onMove = (e: PointerEvent) => {
    const r = stage.canvas.getBoundingClientRect();
    target.x = (e.clientX - r.left) / r.width;
    target.y = 1 - (e.clientY - r.top) / r.height;
    target.active = true;
    target.lastMove = performance.now();
  };
  const host = stage.canvas.parentElement ?? stage.canvas;
  host.addEventListener('pointermove', onMove, { passive: true });
  host.addEventListener('pointerdown', onMove, { passive: true });

  let textures: THREE.Texture[] = [];
  let redrawTimer = 0;
  const redraw = () => {
    const scale = Math.min(2, stage.renderer.getPixelRatio());
    const w = Math.min(2400, Math.round(stage.width * scale));
    const h = Math.min(1600, Math.round(stage.height * scale));
    textures.forEach((t) => t.dispose());
    textures = [canvasTexture(w, h, (c) => drawLayer(c, w, h, BASE_LINES, false)), canvasTexture(w, h, (c) => drawLayer(c, w, h, REVEAL_LINES, true))];
    uniforms.uBase.value = textures[0] ?? null;
    uniforms.uReveal.value = textures[1] ?? null;
  };
  void fontsReady().then(redraw);

  return {
    resize(w: number, h: number) {
      uniforms.uAspect.value = w / h;
      window.clearTimeout(redrawTimer);
      redrawTimer = window.setTimeout(redraw, 120);
    },
    frame(time: number, delta: number) {
      uniforms.uTime.value = time;
      if (!target.active || performance.now() - target.lastMove > 2600) {
        // idle drift (also the touch-free default)
        target.x = 0.62 + Math.sin(time * 0.55) * 0.26;
        target.y = 0.5 + Math.sin(time * 0.9 + 1.2) * 0.22;
      }
      const k = 1 - Math.exp(-delta * 9);
      head.x += (target.x - head.x) * k;
      head.y += (target.y - head.y) * k;
      acc += delta;
      if (acc > 0.016) {
        acc = 0;
        const p = points[cursor % POINTS];
        p?.set(head.x, head.y, 1);
        cursor++;
      }
      for (const p of points) p.z *= Math.exp(-delta * 2.2);
      stage.renderer.render(scene, camera);
    },
    dispose() {
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerdown', onMove);
      window.clearTimeout(redrawTimer);
      textures.forEach((t) => t.dispose());
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
  };
}

export function LiquidHero({ children }: { readonly children: React.ReactNode }) {
  const canvas = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const status = useStage(canvas, setupHero, !reduced);
  const fallback = reduced || status === 'failed';
  return (
    <section className={`lp-hero ${fallback ? 'is-static' : ''}`} aria-labelledby="lp-hero-title">
      <div className="lp-hero-stage">
        {!fallback && <div ref={canvas} className="lp-gl" />}
        {fallback && (
          <div className="lp-hero-static" aria-hidden="true">
            <span>{BASE_LINES.join(' ')}</span>
            <strong>{REVEAL_LINES.join(' ')}</strong>
          </div>
        )}
      </div>
      <div className="lp-hero-copy">{children}</div>
    </section>
  );
}
