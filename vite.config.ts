import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { VitePWA } from 'vite-plugin-pwa';

const version = (JSON.parse(readFileSync('package.json', 'utf-8')) as { version: string }).version;

// Con --mode android (APK de Capacitor) no va el service worker: dentro del APK cachearía assets viejos.
export default defineConfig(({ mode }) => ({
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) },
  plugins: [
    react(),
    mode !== 'android' &&
    VitePWA({
      registerType: 'autoUpdate',
      // Lo pesado que se usa poco (PDF, lector de tickets) se baja recién cuando hace falta, no al instalar.
      workbox: { globIgnores: ['**/jspdf*', '**/html2canvas*', '**/purify*', '**/index.es-*', '**/worker.min-*', '**/firebase-messaging-sw.js'] },
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Tabsy',
        short_name: 'Tabsy',
        description: 'Gastos compartidos, desde el móvil o el navegador',
        lang: 'es',
        theme_color: '#0b0d12',
        background_color: '#0b0d12',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        id: '/',
        orientation: 'portrait',
        categories: ['finance', 'productivity'],
        // Mantener apretado el ícono de la app instalada → "Nuevo gasto" (va al último grupo usado).
        shortcuts: [{ name: 'Nuevo gasto', short_name: 'Gasto', url: '/#/add', icons: [{ src: 'icon-192.png', sizes: '192x192' }] }],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'push-worker/src/**/*.test.ts'],
  },
}));
