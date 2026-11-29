import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { MusicProvider } from './music/MusicProvider';
import { SessionProvider } from './session';
import '@fontsource/anton/400.css';
import '@fontsource-variable/inter-tight';
import './styles.css';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <SessionProvider>
        <MusicProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </MusicProvider>
      </SessionProvider>
    </StrictMode>,
  );
}
