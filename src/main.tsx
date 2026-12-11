import './app/migrateStorageRun'; // primero de todo: pasa las claves cc: (nombre antiguo) a tabsy:
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './app/install'; // registra el aviso de instalación antes de que llegue
import { listenBackButton, listenDeepLinks, removeStaleServiceWorker } from './app/native';
import { StoreProvider } from './app/store';
import { applyAccent, applyTheme, watchSystemTheme } from './app/theme';
import { cachedPlus } from './app/plus';
import './styles.css';

removeStaleServiceWorker();
listenDeepLinks();
listenBackButton();
applyTheme();
applyAccent(cachedPlus());
watchSystemTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
