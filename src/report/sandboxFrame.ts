/**
 * Ejecuta docx-templates dentro de un iframe AISLADO:
 *  - sandbox="allow-scripts" SIN allow-same-origin → origen opaco: no puede leer IndexedDB,
 *    localStorage, cookies ni el DOM de la app.
 *  - CSP del srcdoc: default-src 'none' → sin red (connect-src/img-src/etc. bloqueados).
 *  - El bundle de docx-templates (lib/browser.js) se inyecta INLINE en el srcdoc (?raw),
 *    sin pedir nada por red → funciona 100 % offline.
 *  - noSandbox: true (aprobado por el usuario, SOLO aquí). El polyfill de `vm` de la librería
 *    crea un iframe anidado que, dentro de un iframe de origen opaco, recibe OTRO origen opaco y
 *    no puede ejecutar código (SecurityError). Con noSandbox los comandos se evalúan en el realm
 *    de este iframe aislado: la barrera de seguridad es el iframe (sin almacenamiento de la app,
 *    sin red, sin navegación ni popups), no el `vm` de la librería, que nunca lo fue.
 *    Riesgo residual: una plantilla maliciosa puede alterar el .docx que genera o colgar el
 *    iframe con un bucle infinito; no puede leer otros TPs ni enviar datos.
 * La comunicación es solo por postMessage: entra la plantilla + datos, sale el .docx.
 */
import docxTemplatesSource from 'docx-templates/lib/browser.js?raw';
import type { ReportData } from '../core/report/reportData';
import { XML_DELIM } from '../core/report/xmlLiteral';
import { buildJsContext, type ReportImage } from './jsContext';
import { splitRichLines } from '../core/report/subheadings';

export type { ReportImage };

interface RenderRequest {
  id: number;
  template: ArrayBuffer;
  data: ReportData;
  image: ReportImage | null;
  /** Gráficos del anexo: id del asset → imagen. */
  charts: Record<string, ReportImage>;
  /** literalXmlDelimiter (XML crudo para ecuaciones OMML y párrafos). */
  delim: string;
}

type RenderResponse =
  | { id: number; ok: true; result: ArrayBuffer }
  | { id: number; ok: false; errors: string[] };

/** Convierte `export{a as b,...}` final del bundle ESM en un global accesible desde un script clásico. */
export function toClassicScript(esmSource: string): string {
  const m = /export\s*\{([^}]*)\}\s*;?\s*(\/\/# sourceMappingURL=\S*)?\s*$/.exec(esmSource);
  if (!m) throw new Error('Formato inesperado de docx-templates/lib/browser.js');
  const props = m[1]!
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((spec) => {
      const [local, exported] = spec.split(/\s+as\s+/);
      return `${JSON.stringify((exported ?? local)!.trim())}: ${local!.trim()}`;
    });
  const body = esmSource.slice(0, m.index);
  // Evita que una secuencia "</script" cierre el <script> inline
  return `${body}\nwindow.__docxTemplates = {${props.join(', ')}};`.replace(/<\/script/gi, '<\\/script');
}

const RUNNER = `
(function () {
  var lib = window.__docxTemplates;
  var buildJsContext = (${buildJsContext.toString()});
  var splitRichLines = (${splitRichLines.toString()});
  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    var msg = ev.data || {};
    if (typeof msg.id !== 'number') return;
    var ctx = buildJsContext(msg.image || null, msg.charts || {}, msg.delim, splitRichLines);
    lib.createReport({
      template: new Uint8Array(msg.template),
      data: msg.data,
      cmdDelimiter: ['{', '}'],
      literalXmlDelimiter: msg.delim,
      additionalJsContext: ctx,
      failFast: false,
      noSandbox: true // solo dentro de este iframe aislado (ver comentario del módulo)
    }).then(function (out) {
      var buf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
      window.parent.postMessage({ id: msg.id, ok: true, result: buf }, '*', [buf]);
    }).catch(function (e) {
      var list = Array.isArray(e) ? e : [e];
      var errors = list.map(function (x) { return String((x && x.message) || x); });
      window.parent.postMessage({ id: msg.id, ok: false, errors: errors }, '*');
    });
  });
  window.parent.postMessage({ type: 'docx-sandbox-ready' }, '*');
})();
`;

const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'";

export function buildSrcdoc(): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
</head><body><script>${toClassicScript(docxTemplatesSource)}</script><script>${RUNNER}</script></body></html>`;
}

let frame: HTMLIFrameElement | null = null;
let ready: Promise<void> | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (b: ArrayBuffer) => void; reject: (e: Error) => void }>();

function ensureFrame(): Promise<void> {
  if (ready) return ready;
  ready = new Promise<void>((resolve, reject) => {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.setAttribute('aria-hidden', 'true');
    f.title = 'Generador de informes aislado';
    f.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
    const timer = window.setTimeout(() => reject(new Error('El generador de informes no respondió')), 15000);
    window.addEventListener('message', (ev: MessageEvent) => {
      if (ev.source !== f.contentWindow) return; // solo mensajes de NUESTRO iframe
      const msg = ev.data as RenderResponse | { type: string };
      if ('type' in msg && msg.type === 'docx-sandbox-ready') {
        window.clearTimeout(timer);
        resolve();
        return;
      }
      if ('id' in msg) {
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new DocxTemplateError(msg.errors));
      }
    });
    f.srcdoc = buildSrcdoc();
    document.body.appendChild(f);
    frame = f;
  });
  ready.catch(() => {
    frame?.remove();
    frame = null;
    ready = null;
  });
  return ready;
}

export class DocxTemplateError extends Error {
  constructor(public readonly errors: string[]) {
    super(errors.join('\n'));
    this.name = 'DocxTemplateError';
  }
}

/** Renderiza la plantilla en el iframe aislado. La plantilla se transfiere (queda inutilizable aquí). */
export async function renderInSandbox(
  template: ArrayBuffer, data: ReportData, image: ReportImage | null, charts: Record<string, ReportImage> = {},
): Promise<ArrayBuffer> {
  await ensureFrame();
  const id = nextId++;
  const req: RenderRequest = { id, template, data, image, charts, delim: XML_DELIM };
  return new Promise<ArrayBuffer>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    window.setTimeout(() => {
      if (pending.delete(id)) reject(new Error('Tiempo de espera agotado al generar el informe'));
    }, 60000);
    // Origen opaco: no se puede nombrar como targetOrigin → '*'. Solo viajan los datos del informe.
    frame!.contentWindow!.postMessage(req, '*', [template]);
  });
}
