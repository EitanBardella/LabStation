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

import { metaFromFileName } from '../parser/guideMeta';
import { matchHeading } from '../parser/guideParser';

describe('Guías con estructura académica (numeración romana, arábiga y letras)', () => {
  const guia = [
    'Guía Experimental de Química Analítica',
    'TRABAJO PRÁCTICO N° 4: Volumetría ácido-base',
    'I. Objetivo.',
    'Determinar la concentración de ácido acético en una muestra de vinagre',
    'comercial mediante una titulación con NaOH valorado.',
    'II. Desarrollo',
    'Se trabajará en grupos de dos personas.',
    '2.1. Preparación de la solución de NaOH 0,1 N',
    'Pesar 4,0 g de NaOH y llevar a 1000 mL.',
    '2.2. Valoración de la solución de NaOH',
    'Titular con biftalato de potasio.',
    '2.II. Determinación en la muestra',
    'Tomar una alícuota de 10,00 mL de vinagre.',
    'III. Expresión de los resultados',
    'Informar el % m/V de ácido acético.',
    'Cuestionario',
    '1. ¿Por qué se usa fenolftaleína?',
  ].join('\n');

  it('objetivo con "I. Objetivo." y procedimiento con los ensayos numerados hasta "Expresión de los resultados"', () => {
    const { blocks, meta } = parseGuide(guia);
    const b = blocks[0]!;
    expect(b.numero_tp).toBe('4');
    expect(b.found.objetivo).toBe(true);
    expect(b.sections.objetivo).toBe('Determinar la concentración de ácido acético en una muestra de vinagre comercial mediante una titulación con NaOH valorado.');
    expect(b.found.procedimiento).toBe(true);
    const p = b.sections.procedimiento;
    expect(p).toContain('Se trabajará en grupos');
    expect(p).toContain('2.1. Preparación de la solución de NaOH 0,1 N');
    expect(p).toContain('2.II. Determinación en la muestra');
    expect(p).toContain('Tomar una alícuota de 10,00 mL de vinagre.');
    expect(p).not.toContain('% m/V');
    expect(p).not.toContain('fenolftaleína');
    // Título de la guía como materia: "Guía Experimental de Química Analítica" → "Química Analítica"
    expect(meta.materia).toBe('Química Analítica');
  });

  it('variantes de encabezado: 1. Objetivo/s, Objetivos generales, c. Procedimiento., Técnica operatoria', () => {
    expect(matchHeading('1. Objetivo/s')?.kind).toBe('objetivo');
    expect(matchHeading('Objetivo(s):')?.kind).toBe('objetivo');
    expect(matchHeading('Objetivos generales')?.kind).toBe('objetivo');
    expect(matchHeading('a) Propósito')?.kind).toBe('objetivo');
    expect(matchHeading('c. Procedimiento.')?.kind).toBe('procedimiento');
    expect(matchHeading('B. Técnica operatoria')?.kind).toBe('procedimiento');
    expect(matchHeading('2.1. Parte experimental')?.kind).toBe('procedimiento');
    expect(matchHeading('IV. Marcha analítica:')?.kind).toBe('procedimiento');
    expect(matchHeading('III. Expresión de los resultados')?.kind).toBe('stop');
    expect(matchHeading('I. OBJETIVO Determinar el contenido de hierro en el agua')).toMatchObject({ kind: 'objetivo', rest: 'Determinar el contenido de hierro en el agua' });
    // No son encabezados
    expect(matchHeading('2.1. Preparación de la solución patrón')).toBeNull();
    expect(matchHeading('a la solución se le agrega el indicador')).toBeNull();
    expect(matchHeading('Objetivo principal de esta experiencia es medir')).toBeNull();
  });

  it('materia y año desde el nombre del archivo cuando el texto no los trae', () => {
    expect(metaFromFileName('Guia_Experimental_de_Quimica_Analitica_2023.pdf')).toEqual({ materia: 'Química Analítica', anio: '2023' });
    expect(metaFromFileName('TP3-quimica-organica-II.docx')).toEqual({ materia: 'Química Orgánica II', anio: '' });
    expect(metaFromFileName('apuntes.pdf')).toEqual({ materia: '', anio: '' });
    const r = parseGuide('TRABAJO PRÁCTICO N° 1: Gravimetría\nObjetivo\nDeterminar sulfatos.', { fileName: 'Guia_Experimental_de_Quimica_Analitica_2023.pdf' });
    expect(r.meta.materia).toBe('Química Analítica');
    expect(r.meta.anio).toBe('2023');
  });
});

import { guideOutline } from '../parser/guideParser';

describe('guideOutline', () => {
  it('separa encabezados (con su tipo) y párrafos reflujados', () => {
    const out = guideOutline('TRABAJO PRÁCTICO N° 2: Espectrofotometría\nI. Objetivo.\nDeterminar el hierro\nen agua.\nII. Desarrollo\n2.1. Preparar patrones.\nIII. Expresión de los resultados\nInformar mg/L.');
    expect(out.map((i) => (i.type === 'heading' ? `#${i.kind}` : i.text))).toEqual([
      '#tp', '#objetivo', 'Determinar el hierro en agua.', '#procedimiento', '2.1. Preparar patrones.', '#stop', 'Informar mg/L.',
    ]);
  });
});
