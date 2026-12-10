import { describe, expect, it } from 'vitest';
import { CAA_PRESETS } from '../microbiology/caaPresets';
import { evaluateLot, parseLocaleNumber, parseUnitResult } from '../microbiology/samplingPlan';
import { buildProtocolText, emptyProtocol, PROTOCOL_WARNINGS } from '../microbiology/protocol';
import { splitRichLines } from '../report/subheadings';

// Manual UADE 118, Sección B, Cuestionario, ejercicio 23 (manteca, CAA Art. 596).
const LOTS: Record<string, { ct: string[]; c45: string[]; sa: string[]; sal: string[] }> = {
  MA001: { ct: ['< 3', '64', '< 3', '64', '20'], c45: ['< 3', '< 3', '< 3', '< 3', '< 3'], sa: ['< 10', '50', '< 10', '< 10', '< 10'], sal: Array(5).fill('ND') },
  MA002: { ct: ['< 3', '< 3', '7', '< 3', '< 3'], c45: ['< 3', '< 3', '< 3', '< 3', '< 3'], sa: ['< 10', '< 10', '200', '10', '< 10'], sal: Array(5).fill('ND') },
  MA003: { ct: ['39', '3', '64', '3', '< 3'], c45: ['7', '3', '< 3', '< 3', '< 3'], sa: ['< 10', '10', '< 10', '< 10', '< 10'], sal: Array(5).fill('ND') },
  MA004: { ct: ['3', '95', '3', '< 3', '43'], c45: ['< 3', '23', '< 3', '< 3', '< 3'], sa: ['< 10', '20', '< 10', '30', '< 10'], sal: Array(5).fill('ND') },
};
const manteca = CAA_PRESETS.find((p) => p.id === 'manteca-596')!;

describe('Planes de muestreo y criterios CAA', () => {
  it('interpreta los resultados de las unidades', () => {
    expect(parseUnitResult('< 3')).toMatchObject({ kind: 'value', op: '<', value: 3 });
    expect(parseUnitResult('ND').kind).toBe('absent');
    expect(parseUnitResult('Presencia').kind).toBe('present');
    expect(parseLocaleNumber('1.000')).toBe(1000);
    expect(parseLocaleNumber('2,3')).toBe(2.3);
    expect(parseLocaleNumber('1,5×10³')).toBe(1500);
    expect(parseLocaleNumber('10^5')).toBe(1e5);
  });

  it('el preset de manteca transcribe el Art. 596 del manual', () => {
    expect(manteca.criteria.map((c) => [c.parameter, c.n, c.c, c.m, c.M ?? null, !!c.mStrict])).toEqual([
      ['Coliformes totales', 5, 2, 10, 100, false],
      ['Coliformes (45 °C)', 5, 2, 3, 10, true],
      ['Estafilococos coagulasa (+)', 5, 1, 10, 100, false],
      ['Salmonella spp.', 5, 0, undefined, null, false],
    ]);
  });

  it('Ej. 23 con el Art. 596 completo: solo MA003 es APTO', () => {
    const verdicts = Object.entries(LOTS).map(([lot, r]) => {
      const ev = evaluateLot({ lot, product: 'Manteca', source: 'CAA, Art. 596', criteria: manteca.criteria, results: { c1: r.ct, c2: r.c45, c3: r.sa, c4: r.sal } });
      return [lot, ev.verdict, ev.criteria.filter((c) => c.status === 'fail').map((c) => c.criterion.parameter)];
    });
    expect(verdicts).toEqual([
      ['MA001', 'no-apto', ['Coliformes totales']],
      ['MA002', 'no-apto', ['Estafilococos coagulasa (+)']],
      ['MA003', 'apto', []],
      ['MA004', 'no-apto', ['Coliformes (45 °C)', 'Estafilococos coagulasa (+)']],
    ]);
  });

  it('Ej. 23 evaluando solo coliformes totales y S. aureus: el resultado no cambia', () => {
    const subset = manteca.criteria.filter((c) => c.id === 'c1' || c.id === 'c3');
    const out = Object.entries(LOTS).map(([lot, r]) => evaluateLot({ lot, product: 'Manteca', source: 'CAA, Art. 596', criteria: subset, results: { c1: r.ct, c3: r.sa } }).verdict);
    expect(out).toEqual(['no-apto', 'no-apto', 'apto', 'no-apto']);
  });

  it('el párrafo técnico nombra el motivo del rechazo', () => {
    const r = LOTS.MA001!;
    const ev = evaluateLot({ lot: 'MA001', product: 'Manteca', source: 'CAA, Art. 596', criteria: manteca.criteria, results: { c1: r.ct, c2: r.c45, c3: r.sa, c4: r.sal } });
    expect(ev.paragraph).toContain('3 unidades marginales (entre m y M) superan c = 2');
    expect(ev.paragraph).toContain('NO APTO');
  });

  it('helados (Art. 1078): hongos y levaduras > 100/g no rechazan el lote', () => {
    const helado = CAA_PRESETS.find((p) => p.id === 'helado-1078-i')!;
    const ev = evaluateLot({ lot: 'H1', product: 'Helado', source: helado.source, criteria: helado.criteria,
      results: { c1: ['5000'], c2: ['10'], c3: ['< 1'], c4: ['< 10'], c5: ['Ausencia'], c6: ['800'] } });
    expect(ev.verdict).toBe('apto');
    expect(ev.criteria.at(-1)!.status).toBe('note');
    expect(ev.warnings.map((w) => w.code)).toContain('plan-informative');
  });

  it('un «< X» mayor que m se evalúa en el peor caso y se advierte', () => {
    const ev = evaluateLot({ lot: 'X', product: 'Manteca', source: 'CAA, Art. 596', criteria: [manteca.criteria[0]!], results: { c1: ['< 30', '5', '5', '5', '5'] } });
    expect(ev.criteria[0]!.marginal).toBe(1);
    expect(ev.warnings.map((w) => w.code)).toContain('plan-indeterminate');
  });

  it('faltan resultados → evaluación incompleta', () => {
    const ev = evaluateLot({ lot: 'X', product: 'Manteca', source: 'CAA, Art. 596', criteria: [manteca.criteria[0]!], results: { c1: ['5', '5'] } });
    expect(ev.verdict).toBe('incompleto');
  });
});

describe('Protocolo de Análisis (pág. 11)', () => {
  it('incluye los rótulos, las firmas y las dos advertencias obligatorias', () => {
    const text = buildProtocolText({ ...emptyProtocol(), numeroOrden: '12', resultados: 'Coliformes totales: 64 UFC/g' }, ['Ana Pérez', 'Luis Gómez']);
    expect(text).toContain('Protocolo de Análisis N° 12');
    for (const w of PROTOCOL_WARNINGS) expect(text).toContain(w);
    expect(text).toContain('Aclaración: Ana Pérez');
    const subs = splitRichLines(text).filter((l) => l.sub).map((l) => l.text);
    expect(subs).toContain('Resultados de los ensayos:');
    expect(subs).toContain('Advertencias:');
  });

  it('el párrafo nombra los parámetros sin romper °C y une con «y»', () => {
    const r = LOTS.MA004!;
    const ev = evaluateLot({ lot: 'MA004', product: 'Manteca', source: 'CAA, Art. 596', criteria: manteca.criteria, results: { c1: r.ct, c2: r.c45, c3: r.sa, c4: r.sal } });
    expect(ev.paragraph).toContain('por coliformes (45 °C) y estafilococos coagulasa (+) y resulta NO APTO');
  });
});
