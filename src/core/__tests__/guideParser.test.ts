import { describe, expect, it } from 'vitest';
import { matchHeading, normalizeGuideText, parseGuide, reflow } from '../parser/guideParser';

/** Texto sintético con la forma de una guía anual (contenido de prueba, no teórico). */
const GUIDE = `Química Analítica — Guía de trabajos prácticos
Índice
Trabajo Práctico N° 1 ........ 2
Trabajo Práctico N° 2 ........ 5

TRABAJO PRÁCTICO N° 1: Preparación de soluciones
Objetivos:
Texto de objetivo uno, que sigue en
la línea siguiente.
Marco teórico
Párrafo de marco teórico A con pala-
bra cortada.
Materiales y reactivos
- Matraz aforado de 100 mL
- Balanza analítica
Procedimiento
1. Paso uno del TP1.
2. Paso dos del TP1.
Cuestionario
¿Pregunta que no debe aparecer?
3

TRABAJO PRÁCTICO N° 2
Espectrofotometría UV-Visible
1. Objetivo
Objetivo del TP2.
2. Fundamento teórico
Fundamento del TP2.
3. Desarrollo experimental
Desarrollo del TP2.
4. Resultados
Tabla de resultados que no debe aparecer.
Bibliografía
Referencia que no debe aparecer.`;

describe('Parser de guías de TP', () => {
  const r = parseGuide(GUIDE);

  it('detecta dos bloques (ignorando el índice) con número y título', () => {
    expect(r.blocks.map((b) => b.numero_tp)).toEqual(['1', '2']);
    expect(r.blocks[0]!.titulo_tp).toBe('Preparación de soluciones');
    expect(r.blocks[1]!.titulo_tp).toBe('Espectrofotometría UV-Visible');
    expect(r.blocks.every((b) => b.found.numero_tp && b.found.titulo_tp)).toBe(true);
  });

  it('TP1: secciones limpias, reflujo de líneas y corte en Cuestionario', () => {
    const b = r.blocks[0]!;
    expect(b.sections.objetivo).toBe('Texto de objetivo uno, que sigue en la línea siguiente.');
    expect(b.sections.marco_teorico).toBe('Párrafo de marco teórico A con palabra cortada.');
    expect(b.sections.procedimiento).toContain('Materiales y reactivos\n- Matraz aforado de 100 mL\n- Balanza analítica');
    expect(b.sections.procedimiento).toContain('Procedimiento\n1. Paso uno del TP1.\n2. Paso dos del TP1.');
    expect(b.sections.procedimiento).not.toContain('Pregunta');
    expect(b.sections.procedimiento).not.toMatch(/\n3$/);
  });

  it('TP2: encabezados numerados, sin arrastrar Resultados ni Bibliografía', () => {
    const b = r.blocks[1]!;
    expect(b.sections.objetivo).toBe('Objetivo del TP2.');
    expect(b.sections.marco_teorico).toBe('Fundamento del TP2.');
    expect(b.sections.procedimiento).toBe('Desarrollo del TP2.');
    expect(JSON.stringify(b)).not.toContain('no debe aparecer');
    expect(b.found).toEqual({ numero_tp: true, titulo_tp: true, objetivo: true, marco_teorico: true, procedimiento: true });
  });

  it('variantes: "TP Nº 3 - título" y "Objetivos:" con contenido en la misma línea', () => {
    const g = parseGuide('TP Nº 3 - Cromatografía en capa fina\nObjetivos: separar los pigmentos.\nTécnica:\nSembrar la muestra.');
    expect(g.blocks).toHaveLength(1);
    expect(g.blocks[0]!.numero_tp).toBe('3');
    expect(g.blocks[0]!.titulo_tp).toBe('Cromatografía en capa fina');
    expect(g.blocks[0]!.sections.objetivo).toBe('separar los pigmentos.');
    expect(g.blocks[0]!.sections.procedimiento).toBe('Sembrar la muestra.');
    expect(g.blocks[0]!.found.marco_teorico).toBe(false);
  });

  it('sin encabezado de TP devuelve un único bloque', () => {
    const g = parseGuide('Objetivo\nMedir el pH.');
    expect(g.blocks).toHaveLength(1);
    expect(g.blocks[0]!.numero_tp).toBe('');
    expect(g.blocks[0]!.sections.objetivo).toBe('Medir el pH.');
  });

  it('no confunde oraciones con encabezados', () => {
    expect(matchHeading('Desarrollo de la experiencia en dos etapas.')).toBeNull();
    expect(matchHeading('Objetivo')?.kind).toBe('objetivo');
    expect(matchHeading('II. Marco Teórico')?.kind).toBe('marco_teorico');
    expect(matchHeading('Cálculos')?.kind).toBe('stop');
  });

  it('normaliza NBSP, numeración de página y reflujo', () => {
    expect(normalizeGuideText('a b\nPágina 2 de 9\n12\nc')).toEqual(['a b', 'c']);
    expect(reflow(['uno', 'dos.', 'tres', '', 'cuatro'])).toBe('uno dos.\ntres\ncuatro');
  });
});
