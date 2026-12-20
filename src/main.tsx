import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import './ui/global.css';
import { App } from './App';

if (import.meta.env.DEV) {
  void import('./dev-hooks').then((m) => m.installDevHooks());
  void import('./bench/autorun').then((m) => m.maybeAutorunBenchmark());
}

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root missing');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
