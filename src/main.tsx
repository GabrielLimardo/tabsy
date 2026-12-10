import './app/migrateStorageRun'; // primero de todo: pasa las claves cc: (nombre antiguo) a tabsy:
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './app/install'; // registra el aviso de instalación antes de que llegue
import { listenBackButton, listenDeepLinks } from './app/native';
import { StoreProvider } from './app/store';
import { applyTheme, watchSystemTheme } from './app/theme';
import './styles.css';

listenDeepLinks();
listenBackButton();
applyTheme();
watchSystemTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
