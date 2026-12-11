import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

// GitHub Pages serves 404.html for deep links. If the browser landed on
// /gamehub/play/mindustry, move that path into the hash before rendering.
const base = import.meta.env.BASE_URL;
const { pathname, hash } = window.location;
if (!hash && pathname.startsWith(base) && pathname.length > base.length) {
  const rest = pathname.slice(base.length).replace(/\/+$/, '');
  if (rest) {
    window.history.replaceState(null, '', `${base}#/${rest}`);
  }
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
