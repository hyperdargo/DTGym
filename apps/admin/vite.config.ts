import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev proxy to the backend. The browser bundle only knows relative /api paths.
export default defineConfig({
  plugins: [react()],
  // Served under /admin/ next to the member site (one origin, one tunnel). ADMIN_BASE=/ for a root deploy.
  base: process.env.ADMIN_BASE ?? '/admin/',
  server: { port: 5174, proxy: { '/api': 'http://localhost:4000' } },
  build: { sourcemap: false },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'], setupFiles: [] },
});
