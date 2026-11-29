// Effect 5 — genie scroll. A "today" card gets sucked, genie-style, into the DTGym app icon as
// you scroll: the bottom edge pinches first and the rest pours in after it.
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { DTGymMark } from '@gym/ui-core';
import { BODY_FONT, canvasTexture, COLORS, DISPLAY_FONT, fontsReady, useReducedMotion, useStage, type StageApi } from '../gl/stage';

const vertex = /* glsl */ `
uniform float uProgress;
uniform vec2 uTarget;
varying vec2 vUv;
varying float vFade;
void main(){
  vUv = uv;
  vec3 p = position;
  // rows nearer the bottom (uv.y = 0) start first
  float t = clamp(uProgress * 1.8 - (uv.y) * .8, 0., 1.);
  float e = t * t * (3. - 2. * t);
  // horizontal pinch toward the target x, strongest at the bottom
  float pinch = mix(1., .04, e);
  p.x = mix(p.x, uTarget.x, 1. - pinch);
  p.x += (p.x - uTarget.x) * sin(e * 3.14159) * .12;
  p.y = mix(p.y, uTarget.y, e);
  vFade = 1. - smoothstep(.85, 1., e);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}`;
const fragment = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying float vFade;
void main(){
  vec4 c = texture2D(uMap, vUv);
  gl_FragColor = vec4(c.rgb, c.a * vFade);
}`;

const ROWS = [['Bench Press', '4 × 8'], ['Incline DB Press', '3 × 10'], ['Lateral Raise', '3 × 12'], ['Water', '1.8 / 3 L'], ['Streak', '12 days']] as const;

function cardTexture() {
  return canvasTexture(720, 900, (ctx, w, h) => {
    ctx.fillStyle = '#141518';
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 48); ctx.fill();
    ctx.fillStyle = COLORS.ember; ctx.font = `600 30px ${BODY_FONT}`;
    ctx.fillText('SUNDAY · YOUR PICK', 56, 92);
    ctx.fillStyle = COLORS.bone; ctx.font = `92px ${DISPLAY_FONT}`;
    ctx.fillText('TODAY', 56, 200);
    ROWS.forEach(([name, rx], i) => {
      const y = 290 + i * 116;
      ctx.fillStyle = '#1e2024';
      ctx.beginPath(); ctx.roundRect(40, y - 62, w - 80, 96, 22); ctx.fill();
      ctx.fillStyle = COLORS.bone; ctx.font = `600 34px ${BODY_FONT}`; ctx.fillText(name, 72, y);
      ctx.fillStyle = COLORS.steel; ctx.textAlign = 'right'; ctx.fillText(rx, w - 72, y); ctx.textAlign = 'left';
    });
  });
}

function setupGenie(state: { progress: number }) {
  return (stage: StageApi) => {
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
    const uniforms = { uProgress: { value: 0 }, uTarget: { value: new THREE.Vector2(0, -0.8) }, uMap: { value: null as THREE.Texture | null } };
    const geo = new THREE.PlaneGeometry(0.8, 1, 24, 64);
    const mat = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms, transparent: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = 0.18;
    scene.add(mesh);
    let tex: THREE.Texture | null = null;
    void fontsReady().then(() => { tex = cardTexture(); uniforms.uMap.value = tex; });
    return {
      resize(w: number, h: number) {
        const aspect = w / h;
        camera.left = -aspect; camera.right = aspect; camera.updateProjectionMatrix();
        const s = Math.min(1.25, aspect * 1.25);
        mesh.scale.set(s, s, 1);
        // wide screens: card sits right of the heading; narrow: centred under it
        mesh.position.x = aspect > 1.2 ? aspect * 0.38 : 0;
        mesh.position.y = aspect > 1.2 ? 0.18 : 0.05;
        if (aspect <= 1.2) mesh.scale.set(s * 0.82, s * 0.82, 1);
        // target = the icon in the lower centre, in the mesh's local space
        const k = mesh.scale.x;
        uniforms.uTarget.value.set(-mesh.position.x / k, (-0.86 - mesh.position.y) / k);
      },
      frame(_t: number, delta: number) {
        uniforms.uProgress.value += (state.progress - uniforms.uProgress.value) * (1 - Math.exp(-delta * 8));
        stage.renderer.render(scene, camera);
      },
      dispose() { geo.dispose(); mat.dispose(); tex?.dispose(); },
    };
  };
}

export function GenieCard() {
  const track = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const state = useRef({ progress: 0 });
  const reduced = useReducedMotion();
  const setup = useRef(setupGenie(state.current)).current;
  const status = useStage(canvas, setup, !reduced);
  const fallback = reduced || status === 'failed';

  useEffect(() => {
    if (fallback || !track.current) return undefined;
    const st = ScrollTrigger.create({
      trigger: track.current, start: 'top top', end: 'bottom bottom', scrub: true,
      onUpdate: (s) => {
        state.current.progress = s.progress;
        const pop = Math.max(0, (s.progress - 0.55) / 0.45);
        icon.current?.style.setProperty('--pop', String(Math.min(1, pop)));
      },
    });
    return () => st.kill();
  }, [fallback]);

  return (
    <section className={`lp-genie ${fallback ? 'is-static' : ''}`} aria-labelledby="gn-title">
      <div ref={track} className="gn-track">
        <div className="gn-sticky">
          <div className="gn-head">
            <p className="lp-eyebrow">Pocket it</p>
            <h2 id="gn-title" className="lp-display">Your whole day<br />fits in one icon</h2>
          </div>
          {!fallback && <div ref={canvas} className="lp-gl" />}
          {fallback && (
            <ul className="gn-static" aria-label="Today example">
              {ROWS.map(([n, r]) => <li key={n}><span>{n}</span><span>{r}</span></li>)}
            </ul>
          )}
          <div ref={icon} className="gn-icon" aria-hidden="true"><DTGymMark size={72} /></div>
        </div>
      </div>
    </section>
  );
}
