// Public landing page: with reduced motion every effect falls back to static content (no WebGL),
// and the page still offers sign-in, the APK download, the section anchors and the Discord link.
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/session', () => ({ useSession: () => ({ me: null, loading: false }) }));

class NoopObserver {
  observe() { /* jsdom has no layout */ }
  unobserve() { /* noop */ }
  disconnect() { /* noop */ }
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('IntersectionObserver', NoopObserver);
  vi.stubGlobal('ResizeObserver', NoopObserver);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('landing page', () => {
  it('renders static fallbacks and the key calls to action under reduced motion', async () => {
    const { LandingPage } = await import('../src/landing/LandingPage');
    const { container } = render(<MemoryRouter><LandingPage /></MemoryRouter>);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/coach/i);
    expect(container.querySelectorAll('.lp-gl')).toHaveLength(0);
    for (const cls of ['lp-hero', 'lp-fly', 'lp-genie', 'lp-particles', 'lp-hyper']) {
      expect(container.querySelector(`.${cls}`)?.classList.contains('is-static')).toBe(true);
    }
    // fallback content is real, readable text
    expect(screen.getAllByText('Streaks that respect rest days').length).toBeGreaterThan(0);

    const signIn = screen.getAllByRole('link', { name: /sign in/i });
    expect(signIn.every((a) => a.getAttribute('href') === '/login')).toBe(true);
    const apk = screen.getAllByRole('link', { name: /android|apk/i });
    expect(apk.length).toBeGreaterThan(0);
    expect(apk.every((a) => a.getAttribute('href') === '/downloads/DTGym.apk')).toBe(true);
    for (const id of ['about', 'features', 'coach', 'app']) expect(container.querySelector(`#${id}`)).not.toBeNull();
    const discord = screen.getAllByRole('link').filter((a) => a.getAttribute('href') === 'https://discord.gg/gst4RyQPxx');
    expect(discord.length).toBeGreaterThan(0);
    expect(discord.every((a) => a.getAttribute('rel')?.includes('noopener'))).toBe(true);
  });
});
