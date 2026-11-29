// Effect 4 — particle disintegration. "DTGYM" is sampled into particles that blow apart like chalk
// dust as you scroll past, and the pointer pushes them around.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { COLORS, DISPLAY_FONT, fontsReady, isCoarsePointer, useReducedMotion, useStage, type StageApi } from '../gl/stage';

const vertex = /* glsl */ `
attribute vec3 aRand;
uniform float uProgress, uTime, uSize;
uniform vec2 uPointer;
varying float vAlpha;
varying float vHeat;
void main(){
  vec3 p = position;
  float t = smoothstep(aRand.x * .45, aRand.x * .45 + .55, uProgress);
  vec3 dir = normalize(vec3(aRand.y - .5, aRand.z - .1, aRand.x - .5) + 1e-4);
  p += dir * t * (3. + aRand.y * 5.);
  p.y += t * t * 2.2;
  p.x += sin(uTime * 1.3 + aRand.z * 30.) * .02 * (1. + t * 6.);
  vec2 d = p.xy - uPointer;
  float push = .35 / (dot(d, d) + .12);
  p.xy += normalize(d + 1e-4) * min(push, 1.2) * .25 * (1. - t);
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (1. - t * .6) / -mv.z;
  vAlpha = 1. - t;
  vHeat = aRand.y;
}`;
const fragment = /* glsl */ `
varying float vAlpha;
varying float vHeat;
void main(){
  vec2 c = gl_PointCoord - .5;
  float a = smoothstep(.5, .2, length(c)) * vAlpha;
  if (a < .01) discard;
  vec3 ember = vec3(1., .35, .12), bone = vec3(.94, .91, .87);
  gl_FragColor = vec4(mix(bone, ember, step(.72, vHeat)), a);
}`;

function sample(text: string, step: number): Float32Array {
  const c = document.createElement('canvas');
  c.width = 1200; c.height = 360;
  const ctx = c.getContext('2d');
  if (!ctx) return new Float32Array();
  ctx.fillStyle = '#fff';
  ctx.font = `300px ${DISPLAY_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 600, 190);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  const out: number[] = [];
  for (let y = 0; y < c.height; y += step) {
    for (let x = 0; x < c.width; x += step) {
      if ((data[(y * c.width + x) * 4 + 3] ?? 0) > 128) out.push((x - 600) / 150, (180 - y) / 150, (Math.random() - 0.5) * 0.1);
    }
  }
  return new Float32Array(out);
}

function setupParticles(state: { progress: number }) {
  return (stage: StageApi) => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 50);
    camera.position.z = 7;
    const uniforms = { uProgress: { value: 0 }, uTime: { value: 0 }, uSize: { value: 26 }, uPointer: { value: new THREE.Vector2(99, 99) } };
    const geo = new THREE.BufferGeometry();
    const mat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const points = new THREE.Points(geo, mat);
    scene.add(points);
    void fontsReady().then(() => {
      const pos = sample('DTGYM', isCoarsePointer() ? 6 : 4);
      const rand = new Float32Array(pos.length);
      for (let i = 0; i < rand.length; i++) rand[i] = Math.random();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 3));
    });
    const ndc = new THREE.Vector3();
    const onMove = (e: PointerEvent) => {
      const r = stage.canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, 0.5).unproject(camera);
      const dir = ndc.sub(camera.position).normalize();
      const dist = -camera.position.z / dir.z;
      uniforms.uPointer.value.set(camera.position.x + dir.x * dist, camera.position.y + dir.y * dist);
    };
    const onLeave = () => uniforms.uPointer.value.set(99, 99);
    const host = stage.canvas.parentElement ?? stage.canvas;
    host.addEventListener('pointermove', onMove, { passive: true });
    host.addEventListener('pointerleave', onLeave);
    return {
      resize(w: number, h: number) {
        camera.aspect = w / h;
        // keep the word inside narrow screens
        camera.position.z = w < h ? 7 / Math.max(0.45, w / h) * 0.62 : 7;
        uniforms.uSize.value = 26 * stage.renderer.getPixelRatio() * (w < 600 ? 0.8 : 1);
        camera.updateProjectionMatrix();
      },
      frame(time: number, delta: number) {
        uniforms.uTime.value = time;
        uniforms.uProgress.value += (state.progress - uniforms.uProgress.value) * (1 - Math.exp(-delta * 5));
        points.rotation.y = Math.sin(time * 0.3) * 0.08;
        stage.renderer.render(scene, camera);
      },
      dispose() {
        host.removeEventListener('pointermove', onMove);
        host.removeEventListener('pointerleave', onLeave);
        geo.dispose(); mat.dispose();
      },
    };
  };
}

export function ParticleLogo() {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const state = useRef({ progress: 0 });
  const reduced = useReducedMotion();
  const setup = useRef(setupParticles(state.current)).current;
  const status = useStage(canvas, setup, !reduced);
  const fallback = reduced || status === 'failed';

  useEffect(() => {
    if (fallback || !section.current) return undefined;
    const st = ScrollTrigger.create({ trigger: section.current, start: 'top top', end: 'bottom top', scrub: true, onUpdate: (s) => { state.current.progress = s.progress; } });
    return () => st.kill();
  }, [fallback]);

  return (
    <section ref={section} className={`lp-particles ${fallback ? 'is-static' : ''}`} aria-labelledby="pl-title">
      <div className="pl-stage">
        {!fallback && <div ref={canvas} className="lp-gl" />}
        {fallback && <p className="pl-static" aria-hidden="true">DTGYM</p>}
      </div>
      <div className="pl-copy">
        <h2 id="pl-title" className="lp-eyebrow">Built by DTEmpire</h2>
        <p className="lp-lede">Leave it all on the floor. Every rep turns to dust and comes back stronger.</p>
      </div>
    </section>
  );
}
