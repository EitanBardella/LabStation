import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

/**
 * Subruta de publicación en GitHub Pages (https://eitanbardella.github.io/LabStation/).
 * Se usa igual en dev, build y preview para que el Service Worker, el manifest y los assets
 * tengan siempre el mismo scope. Se puede sobrescribir con BASE_PATH (p. ej. BASE_PATH=/ ).
 */
const BASE = normalizeBase(process.env.BASE_PATH ?? '/LabStation/');

function normalizeBase(b: string): string {
  const withLead = b.startsWith('/') ? b : `/${b}`;
  return withLead.endsWith('/') ? withLead : `${withLead}/`;
}

export default defineConfig({
  base: BASE,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'templates/informe-default.docx'],
      manifest: {
        name: 'LabStation — Trabajos prácticos de laboratorio',
        short_name: 'LabStation',
        description: 'Cálculos de mesada, curvas de calibración e informes .docx, 100 % offline.',
        lang: 'es-AR',
        id: BASE,
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        background_color: '#f5f6f2',
        theme_color: '#1e2433',
        icons: [
          { src: `${BASE}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${BASE}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${BASE}icons/icon-512-maskable.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,woff2,docx,webmanifest}'],
        // El chunk de Plotly (~1 MB) y docx-templates quedan precacheados
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Sin red, toda navegación dentro del scope del SW (/LabStation/) recibe el index.html precacheado.
        navigateFallback: `${BASE}index.html`,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks: {
          plotly: ['plotly.js-basic-dist-min', 'react-plotly.js/factory'],
        },
      },
    },
  },
});
