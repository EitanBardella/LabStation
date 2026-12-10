import { describe, expect, it } from 'vitest';
import { splitRichLines } from '../report/subheadings';

const subs = (t: string) => splitRichLines(t).filter((l) => l.sub).map((l) => l.text);

describe('Subtítulos internos de las secciones', () => {
  const proc = [
    'Aparatos',
    'Espectrofotómetro UV-Vis, cubetas de 1 cm.',
    'Reactivos:',
    'Solución patrón de KMnO4 1,00×10⁻³ M.',
    'Preparación de la serie de diluciones.',
    'Tomar alícuotas de 5, 10, 15, 20 y 25 mL y llevar a 100 mL.',
    '2.I. Sensibilidad y acidez.',
    '2.2. Lectura de las muestras',
    'a. Pesar 4 g de NaOH.',
    'b. Blanco de reactivos',
    'Soluciones a preparar:',
    'Se mide la absorbancia de cada patrón frente al blanco a 525 nm, registrando los valores obtenidos en la tabla.',
  ].join('\n');

  it('detecta rótulos, numeración de subsección y líneas que presentan una lista', () => {
    expect(subs(proc)).toEqual([
      'Aparatos', 'Reactivos:', 'Preparación de la serie de diluciones.', '2.I. Sensibilidad y acidez.',
      '2.2. Lectura de las muestras', 'b. Blanco de reactivos', 'Soluciones a preparar:',
    ]);
  });

  it('los pasos y los párrafos largos quedan como texto', () => {
    const plain = splitRichLines(proc).filter((l) => !l.sub).map((l) => l.text);
    expect(plain).toContain('a. Pesar 4 g de NaOH.');
    expect(plain).toContain('Espectrofotómetro UV-Vis, cubetas de 1 cm.');
    expect(plain.at(-1)).toMatch(/^Se mide la absorbancia/);
  });

  it('marcas manuales: **subtítulo** y ### subtítulo (sin los símbolos)', () => {
    expect(splitRichLines('**Curva de calibración**\nTexto.\n### Observaciones finales\nMás texto.')).toEqual([
      { text: 'Curva de calibración', sub: true }, { text: 'Texto.', sub: false },
      { text: 'Observaciones finales', sub: true }, { text: 'Más texto.', sub: false },
    ]);
  });

  it('es autocontenida: funciona reconstruida desde toString() (como en el iframe aislado)', () => {
    const rebuilt = new Function(`return (${splitRichLines.toString()});`)() as typeof splitRichLines;
    expect(rebuilt('Materiales\nVaso de precipitados.')).toEqual([{ text: 'Materiales', sub: true }, { text: 'Vaso de precipitados.', sub: false }]);
  });

  it('ignora líneas vacías y valores nulos', () => {
    expect(splitRichLines(null)).toEqual([]);
    expect(splitRichLines('\n\n  \n')).toEqual([]);
  });
});
