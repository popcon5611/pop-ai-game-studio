import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.js';
import './ui/styles/design-system.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
