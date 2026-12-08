/**
 * URL del worker de pdf.js empaquetado con la app (asset local con hash, precacheado
 * por Workbox). Nunca se usa un CDN: sin conexión, el worker sale del precache.
 */
export const PDF_WORKER_URL = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
