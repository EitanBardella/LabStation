import { describe, expect, it } from 'vitest';
import { parseGuideMeta, cuatrimestreText } from '../parser/guideMeta';
import { parseGuide } from '../parser/guideParser';

describe('Metadatos de la guía', () => {
  it('encabezado en una sola línea con separadores', () => {
    const m = parseGuideMeta([
      'Universidad Nacional de Ejemplo – Facultad de Ciencias Exactas',
      'Química Analítica Instrumental – 2° Cuatrimestre 2026 – Comisión B',
      'Guía de Trabajos Prácticos',
    ]);
    expect(m.materia).toBe('Química Analítica Instrumental');
    expect(m.cuatrimestre).toBe('2°');
    expect(m.anio).toBe('2026');
    expect(m.comision).toBe('B');
    expect(cuatrimestreText(m)).toBe('2° cuatrimestre 2026');
  });

  it('rótulos explícitos tienen prioridad', () => {
    const m = parseGuideMeta([
      'Departamento de Química',
      'Asignatura: Fisicoquímica II',
      'Primer cuatrimestre — Ciclo lectivo 2025',
      'Comisión N° 3',
    ]);
    expect(m.materia).toBe('Fisicoquímica II');
    expect(m.cuatrimestre).toBe('1°');
    expect(m.anio).toBe('2025');
    expect(m.comision).toBe('3');
  });

  it('no inventa datos ausentes', () => {
    const m = parseGuideMeta(['Guía de trabajos prácticos', 'Facultad de Farmacia y Bioquímica']);
    expect(m).toMatchObject({ materia: '', cuatrimestre: '', anio: '', comision: '' });
    expect(m.found).toEqual({ materia: false, cuatrimestre: false, anio: false, comision: false });
    expect(cuatrimestreText(m)).toBe('');
  });

  it('parseGuide devuelve los metadatos y reconoce "Propósito" y "Marcha analítica"', () => {
    const text = [
      'Química Analítica – 1er Cuatrimestre 2026',
      'Comisión A',
      'TRABAJO PRÁCTICO N° 4: Determinación de hierro',
      'Propósito',
      'Cuantificar hierro en una muestra de agua.',
      'Marcha analítica',
      '1. Pipetear 10 mL de muestra.',
      '2. Agregar 1 mL de hidroxilamina.',
      'Cuestionario',
      'Pregunta que no se importa.',
    ].join('\n');
    const r = parseGuide(text);
    expect(r.meta).toMatchObject({ materia: 'Química Analítica', cuatrimestre: '1°', anio: '2026', comision: 'A' });
    expect(r.blocks).toHaveLength(1);
    expect(r.blocks[0]!.numero_tp).toBe('4');
    expect(r.blocks[0]!.sections.objetivo).toBe('Cuantificar hierro en una muestra de agua.');
    expect(r.blocks[0]!.sections.procedimiento).toBe('1. Pipetear 10 mL de muestra.\n2. Agregar 1 mL de hidroxilamina.');
  });
});

import { projectFromGuide } from '../parser/guideToProject';

describe('projectFromGuide', () => {
  it('arma el TP con lo detectado y lista los campos completados', () => {
    const r = parseGuide([
      'Química Analítica – 2° Cuatrimestre 2026 – Comisión B',
      'TRABAJO PRÁCTICO N° 2: Espectroscopía UV-Vis',
      'Objetivo',
      'Determinar KMnO4.',
    ].join('\n'));
    const d = projectFromGuide(r.blocks[0]!, r.meta);
    expect(d.header).toMatchObject({ materia: 'Química Analítica', cuatrimestre: '2° cuatrimestre 2026', comision: 'B', numero_tp: '2', titulo_tp: 'Espectroscopía UV-Vis' });
    expect(d.sections.objetivo).toBe('Determinar KMnO4.');
    expect(d.filled).toEqual(['materia', 'cuatrimestre', 'comision', 'numero_tp', 'titulo_tp', 'objetivo']);
  });
});
