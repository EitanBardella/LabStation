import { describe, expect, it } from 'vitest';
import source from 'docx-templates/lib/browser.js?raw';
import { buildSrcdoc, toClassicScript } from '../sandboxFrame';

describe('Inyección autocontenida de docx-templates en el iframe', () => {
  it('convierte el bundle ESM en un script clásico que expone createReport', () => {
    const code = toClassicScript(source);
    expect(code).not.toMatch(/^\s*import\s/m);
    expect(code).not.toMatch(/export\s*\{/);
    const win: Record<string, unknown> = {};
    // Evalúa el bundle con un `window` simulado
    new Function('window', 'globalThis', code)(win, { ...globalThis, window: win });
    const lib = win.__docxTemplates as Record<string, unknown>;
    expect(typeof lib.createReport).toBe('function');
    expect(typeof lib.listCommands).toBe('function');
  });

  it('el srcdoc no referencia recursos externos y declara CSP sin red', () => {
    const html = buildSrcdoc();
    expect(html).toContain("default-src 'none'");
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/https?:\/\/unpkg|cdn\./i);
    // Un único cierre por cada <script>
    expect(html.match(/<\/script>/g)).toHaveLength(2);
  });

  it('noSandbox solo se activa dentro del runner del iframe aislado', () => {
    const html = buildSrcdoc();
    expect(html).toContain('noSandbox: true');
    expect(html).toContain('imagen_grafico');
    expect(html).toContain("default-src 'none'");
  });
});
