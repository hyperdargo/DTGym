import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev proxy to the backend. The browser bundle only knows relative /api paths.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' } },
  build: { sourcemap: false },
  test: { environment: 'jsdom', include: ['test/**/*.test.{ts,tsx}'], setupFiles: [] },
});
