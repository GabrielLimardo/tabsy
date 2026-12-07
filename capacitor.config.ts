import type { CapacitorConfig } from '@capacitor/cli';

/** APK de Android: envuelve el mismo build web (dist/) en una app nativa. */
const config: CapacitorConfig = {
  appId: 'app.cuentasclaras',
  appName: 'Cuentas Claras',
  webDir: 'dist',
  backgroundColor: '#0b0d12',
  android: {
    backgroundColor: '#0b0d12',
  },
  plugins: {
    // Iconos claros en la barra de estado (la app es oscura). Los margenes los pone el CSS con env(safe-area-inset-*).
    SystemBars: { style: 'DARK', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
