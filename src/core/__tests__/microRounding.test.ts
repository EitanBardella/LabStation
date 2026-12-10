import { describe, expect, it } from 'vitest';
import { formatLimit, roundMicro } from '../microbiology/rounding';

describe('Redondeo microbiológico a 2 cifras', () => {
  it('Manual 118, Anexo I.1 (ICMSF): la 3.ª cifra ≥ 5 sube la 2.ª', () => {
    expect(roundMicro(17200).value).toBe(17000);
    expect(roundMicro(17500).value).toBe(18000);
    expect(roundMicro(17700).value).toBe(18000);
    expect(roundMicro(225).text).toBe('2,3×10²');
    expect(roundMicro(43.5).text).toBe('44');
    expect(roundMicro(4).text).toBe('4');
  });

  it('regla del par: un 5 exacto deja par la 2.ª cifra', () => {
    expect(roundMicro(225, 'half-even').text).toBe('2,2×10²');
    expect(roundMicro(235, 'half-even').text).toBe('2,4×10²');
    expect(roundMicro(225.1, 'half-even').text).toBe('2,3×10²');
    expect(roundMicro(43.5, 'half-even').text).toBe('44');
  });

  it('acarreo y notación científica', () => {
    expect(roundMicro(996).text).toBe('1,0×10³');
    expect(roundMicro(24150).latex).toBe('2{,}4 \\times 10^{4}');
    expect(roundMicro(320).text).toBe('3,2×10²');
    expect(roundMicro(0).text).toBe('0');
  });

  it('límites de detección', () => {
    expect(formatLimit(10).text).toBe('10');
    expect(formatLimit(100).text).toBe('100');
    expect(formatLimit(1).text).toBe('1');
    expect(formatLimit(1e5).text).toBe('1,0×10⁵');
  });
});
