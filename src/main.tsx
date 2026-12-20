import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import './ui/global.css';
import { App } from './App';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root missing');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
