// Shared WebGL stage: one renderer per effect canvas, sized to its box, rendering only while the
// canvas is on screen and the tab is visible. Effects provide setup(); this owns the loop.
import { useEffect, useRef, useState, type RefObject } from 'react';
import * as THREE from 'three';

export interface StageApi {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface Effect {
  frame(time: number, delta: number): void;
  resize?(width: number, height: number): void;
  dispose?(): void;
}

export const isCoarsePointer = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const pixelRatio = (cap = 1.75) => Math.min(typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1, isCoarsePointer() ? 1.5 : cap);

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/**
 * Mounts a WebGL effect inside [hostRef]. The canvas + context exist only while the host is near
 * the viewport (so a long page never holds more than ~2 live contexts) and render only while it is
 * on screen and the tab is visible. Returns 'failed' when WebGL is unavailable or the context is
 * lost, so the caller can show its static fallback. `enabled=false` skips WebGL entirely.
 */
export function useStage(hostRef: RefObject<HTMLElement | null>, setup: (stage: StageApi) => Effect, enabled = true): 'idle' | 'running' | 'failed' {
  const [status, setStatus] = useState<'idle' | 'running' | 'failed'>('idle');
  const setupRef = useRef(setup);
  setupRef.current = setup;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !enabled) return undefined;
    let teardown: (() => void) | null = null;
    let failed = false;

    const mount = () => {
      if (teardown || failed) return;
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      host.appendChild(canvas);
      let renderer: THREE.WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
      } catch {
        canvas.remove();
        failed = true;
        setStatus('failed');
        return;
      }
      renderer.setPixelRatio(pixelRatio());
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      const stage: StageApi = { renderer, canvas, width: 1, height: 1 };
      const effect = setupRef.current(stage);

      const resize = () => {
        const box = host.getBoundingClientRect();
        stage.width = Math.max(1, Math.round(box.width));
        stage.height = Math.max(1, Math.round(box.height));
        renderer.setSize(stage.width, stage.height, false);
        effect.resize?.(stage.width, stage.height);
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(host);

      let visible = false;
      let raf = 0;
      let last = performance.now();
      const loop = (now: number) => {
        raf = 0;
        if (!visible || document.hidden) return;
        const delta = Math.min(0.05, (now - last) / 1000);
        last = now;
        effect.frame(now / 1000, delta);
        raf = requestAnimationFrame(loop);
      };
      const start = () => {
        if (raf || !visible || document.hidden) return;
        last = performance.now();
        raf = requestAnimationFrame(loop);
      };
      const io = new IntersectionObserver(([entry]) => { visible = Boolean(entry?.isIntersecting); start(); }, { rootMargin: '120px' });
      io.observe(host);
      const onVis = () => start();
      document.addEventListener('visibilitychange', onVis);
      const onLost = (e: Event) => { e.preventDefault(); failed = true; teardown?.(); setStatus('failed'); };
      canvas.addEventListener('webglcontextlost', onLost);
      setStatus('running');

      teardown = () => {
        teardown = null;
        cancelAnimationFrame(raf);
        io.disconnect();
        ro.disconnect();
        document.removeEventListener('visibilitychange', onVis);
        canvas.removeEventListener('webglcontextlost', onLost);
        effect.dispose?.();
        renderer.dispose();
        renderer.forceContextLoss();
        canvas.remove();
      };
    };

    // create the context a little before the section arrives; release it once it is well away
    const near = new IntersectionObserver(([entry]) => { if (entry?.isIntersecting) mount(); else teardown?.(); }, { rootMargin: '75% 0px' });
    near.observe(host);
    return () => { near.disconnect(); teardown?.(); };
  }, [hostRef, enabled]);

  return enabled ? status : 'idle';
}

/** Draws text/graphics into a canvas that becomes a texture (fonts must be loaded first). */
export function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export async function fontsReady(): Promise<void> {
  try {
    await Promise.all([document.fonts.load('400 120px Anton'), document.fonts.load('600 40px "Inter Tight Variable"')]);
  } catch {
    /* fall back to system fonts */
  }
}

export const DISPLAY_FONT = 'Anton, Impact, "Arial Narrow", sans-serif';
export const BODY_FONT = '"Inter Tight Variable", system-ui, sans-serif';
export const COLORS = { ink: '#0b0b0c', ember: '#ff5a1f', emberDeep: '#c93a0a', bone: '#efe9df', steel: '#8b8e94', haze: '#1a1b1e' } as const;
