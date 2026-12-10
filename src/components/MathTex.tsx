/**
 * Fórmula LaTeX renderizada con KaTeX (paquete local, cargado bajo demanda).
 * Mientras carga, o si KaTeX no puede con la expresión, se muestra el texto de respaldo.
 */
import { useEffect, useState } from 'react';

type Katex = typeof import('katex').default;
let katexPromise: Promise<Katex> | null = null;
function loadKatex(): Promise<Katex> {
  katexPromise ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(([m]) => m.default);
  return katexPromise;
}

export function MathTex({ tex, fallback, display = false, className = '' }: {
  tex: string;
  /** Texto Unicode a mostrar mientras carga o si falla la conversión. */
  fallback?: string;
  display?: boolean;
  className?: string;
}) {
  const [html, setHtml] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadKatex()
      .then((k) => {
        if (!alive) return;
        try { setHtml(k.renderToString(tex, { displayMode: display, throwOnError: true, output: 'html' })); } catch { setHtml(null); }
      })
      .catch(() => alive && setHtml(null));
    return () => { alive = false; };
  }, [tex, display]);
  if (html === null) return <span className={className}>{fallback ?? tex}</span>;
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
