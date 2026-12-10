/**
 * Conversión determinista de las fórmulas Unicode de los pasos ("x̄ = Σxᵢ / n",
 * "s_y/x = √(SSres / (n − 2))") a LaTeX, para los pasos que no traen `latex` propio.
 *
 * Gramática acotada: términos separados por = + − y comas; dentro de un término, factores
 * yuxtapuestos o unidos por "·"; "a / b" toma como numerador todos los factores previos del
 * término y como denominador el factor siguiente. Lo que no se reconoce se copia como texto.
 */

const GREEK: Record<string, string> = {
  α: '\\alpha', β: '\\beta', γ: '\\gamma', δ: '\\delta', ε: '\\varepsilon', θ: '\\theta', κ: '\\kappa',
  λ: '\\lambda', μ: '\\mu', µ: '\\mu', ν: '\\nu', π: '\\pi', ρ: '\\rho', σ: '\\sigma', τ: '\\tau', φ: '\\varphi',
  χ: '\\chi', ω: '\\omega', Δ: '\\Delta', Ω: '\\Omega', Φ: '\\Phi', Λ: '\\Lambda',
};
/** Letras precompuestas con barra o sombrero. */
const ACCENTED: Record<string, string> = {
  ȳ: '\\bar{y}', Ā: '\\bar{A}', ā: '\\bar{a}', ē: '\\bar{e}', ŷ: '\\hat{y}', x̂: '\\hat{x}',
};
const SUB: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₊': '+', '₋': '-', 'ᵢ': 'i', 'ⱼ': 'j', 'ₙ': 'n', 'ₓ': 'x', 'ₐ': 'a', 'ₑ': 'e', 'ₘ': 'm', '½': '1/2',
};
const SUP: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁺': '+', '⁻': '-', 'ᴬ': 'A', 'ⁿ': 'n', 'ᵃ': 'a',
};
const MACRON = '̄';
/** Paréntesis que solo contienen una unidad: c(mg/L), V(mL), m_solv(kg). */
const UNIT = /^(?:[mµkdc]?(?:g|L|mol|eq|M))(?:\/[mµkdc]?(?:g|L|mol))?$/;
const HAT = '̂';
/** Palabras en castellano que van como texto, con espacios. */
const WORDS = new Set(['tal', 'que', 'es', 'del', 'de', 'en', 'extremo', 'máxima', 'mínima', 'si', 'con']);
const FUNCS: Record<string, string> = { log: '\\log', ln: '\\ln', exp: '\\exp' };

type Item =
  | { k: 'atom'; tex: string; group?: string }
  | { k: 'op'; op: string }
  | { k: 'word'; text: string };

const isLetter = (c: string) => /\p{L}/u.test(c) && !(c in SUB) && !(c in SUP);

class Parser {
  i = 0;
  constructor(private readonly s: string) {}

  peek(): string { return this.s[this.i] ?? ''; }

  /** Lee subíndices/superíndices Unicode o "_x" que siguen a un átomo. */
  scripts(base: string): string {
    let sub = '';
    let sup = '';
    for (;;) {
      const c = this.peek();
      if (c === '½' && /^\d/.test(this.s[this.i + 1] ?? '')) { sub += `1/2,${this.s[this.i + 1]}`; this.i += 2; continue; }
      if (c in SUB) { sub += SUB[c]; this.i++; if (this.peek() === '.' && (this.s[this.i + 1] ?? '') in SUB) { sub += '.'; this.i++; } continue; }
      if (c in SUP) { sup += SUP[c]; this.i++; continue; }
      if (c === '_') {
        this.i++;
        const special = /^[a-z]\/[a-z]/.exec(this.s.slice(this.i));
        if (special) { sub += special[0]; this.i += 3; continue; }
        const m = /^[\p{L}\d]+/u.exec(this.s.slice(this.i));
        if (m) { sub += m[0].length > 1 && /\p{L}{2,}/u.test(m[0]) ? `\\text{${m[0]}}` : m[0]; this.i += m[0].length; continue; }
        continue;
      }
      break;
    }
    let out = base;
    if (sub) out = `${braceIfNeeded(out)}_{${sub}}`;
    if (sup) out = `${sub ? `{${out}}` : braceIfNeeded(out)}^{${sup}}`;
    return out;
  }

  identifier(): string {
    let raw = '';
    let accent: 'bar' | 'hat' | null = null;
    const start = this.i;
    while (this.i < this.s.length) {
      const c = this.peek();
      if (c === MACRON || c === HAT) { accent = c === MACRON ? 'bar' : 'hat'; this.i++; continue; }
      if (isLetter(c) || (raw && /\d/.test(c))) { raw += c; this.i++; continue; }
      break;
    }
    if (this.i === start) return '';
    let tex: string;
    if (raw in FUNCS) tex = FUNCS[raw]!;
    else if (raw.length === 1) tex = ACCENTED[raw] ?? GREEK[raw] ?? raw;
    else {
      // Varios caracteres: dígitos finales como subíndice (C1 → C_1), el resto en redonda.
      const m = /^(\p{L}+?)(\d+)$/u.exec(raw);
      if (m && m[1]!.length === 1) tex = `${GREEK[m[1]!] ?? m[1]}_{${m[2]}}`;
      else tex = `\\mathrm{${[...raw].map((ch) => (GREEK[ch] ? `${GREEK[ch]} ` : ACCENTED[ch] ?? ch)).join('').trim()}}`;
    }
    if (accent) tex = `\\${accent}{${tex}}`;
    return this.scripts(tex);
  }

  seq(close: string): Item[] {
    const items: Item[] = [];
    while (this.i < this.s.length) {
      const c = this.peek();
      if (c === close) break;
      if (c === ' ') { this.i++; continue; }
      if ('([{'.includes(c)) {
        const end = c === '(' ? ')' : c === '[' ? ']' : '}';
        this.i++;
        const close = this.s.indexOf(end, this.i);
        const rawInner = close === -1 ? '' : this.s.slice(this.i, close);
        if (c === '(' && UNIT.test(rawInner)) {
          this.i = close + 1;
          items.push({ k: 'atom', tex: this.scripts(`(\\mathrm{${rawInner.replace('µ', '\\mu ')}})`) });
          continue;
        }
        const inner = render(this.seq(end));
        if (this.peek() === end) this.i++;
        const tex = c === '(' ? `\\left(${inner}\\right)` : c === '[' ? `[${inner}]` : `\\{${inner}\\}`;
        items.push({ k: 'atom', tex: this.scripts(tex), group: c === '(' ? inner : undefined });
        continue;
      }
      if (c === '|') {
        this.i++;
        const inner = render(this.seq('|'));
        if (this.peek() === '|') this.i++;
        items.push({ k: 'atom', tex: this.scripts(`\\lvert ${inner}\\rvert`) });
        continue;
      }
      if (/\d/.test(c)) {
        const m = /^\d+(?:[.,]\d+)?/.exec(this.s.slice(this.i))!;
        this.i += m[0].length;
        items.push({ k: 'atom', tex: this.scripts(m[0].replace(',', '{,}')) });
        continue;
      }
      if (c === 'Σ' || c === '∑') { this.i++; items.push({ k: 'atom', tex: '\\sum ' }); continue; }
      if (c === '√') {
        this.i++;
        while (this.peek() === ' ') this.i++;
        const next = this.seq1();
        items.push({ k: 'atom', tex: `\\sqrt{${next ? next.group ?? next.tex : ''}}` });
        continue;
      }
      if (c === '%') { this.i++; items.push({ k: 'atom', tex: '\\%' }); continue; }
      if ('=+-−·×/,<>≈→'.includes(c)) {
        this.i++;
        items.push({ k: 'op', op: c === '-' ? '−' : c });
        continue;
      }
      if (isLetter(c)) {
        const w = /^\p{L}+/u.exec(this.s.slice(this.i))![0];
        if (WORDS.has(w) && !/[\p{L}\d_]/u.test(this.s[this.i + w.length] ?? '')) {
          this.i += w.length;
          items.push({ k: 'word', text: w });
          continue;
        }
      }
      if (isLetter(c) || c === MACRON) {
        const id = this.identifier();
        if (id) { items.push({ k: 'atom', tex: id }); continue; }
      }
      // Carácter desconocido: como texto
      this.i++;
      items.push({ k: 'atom', tex: c === '\\' ? '\\backslash ' : `\\text{${c}}` });
    }
    return items;
  }

  /** Un solo átomo (para el radicando de √ sin paréntesis). */
  seq1(): (Item & { k: 'atom' }) | null {
    const before = this.i;
    const c = this.peek();
    if (c === '(') {
      const items = this.seq_until_one();
      return items;
    }
    if (isLetter(c) || /\d/.test(c)) {
      const sub = new Parser(this.s);
      sub.i = this.i;
      const items = sub.seq_atom();
      this.i = sub.i;
      return items;
    }
    this.i = before;
    return null;
  }

  private seq_until_one(): Item & { k: 'atom' } {
    this.i++;
    const inner = render(this.seq(')'));
    if (this.peek() === ')') this.i++;
    return { k: 'atom', tex: this.scripts(`\\left(${inner}\\right)`), group: inner };
  }

  private seq_atom(): Item & { k: 'atom' } {
    const c = this.peek();
    if (/\d/.test(c)) {
      const m = /^\d+(?:[.,]\d+)?/.exec(this.s.slice(this.i))!;
      this.i += m[0].length;
      return { k: 'atom', tex: this.scripts(m[0]) };
    }
    return { k: 'atom', tex: this.identifier() };
  }
}

function braceIfNeeded(tex: string): string {
  return /^(?:\\[a-zA-Z]+|[\p{L}\d])$/u.test(tex) ? tex : `{${tex}}`;
}

const OPS: Record<string, string> = { '=': '=', '+': '+', '−': '-', ',': ',\\;', '<': '<', '>': '>', '≈': '\\approx', '→': '\\to', '×': '\\times' };

/** Renderiza una secuencia aplicando fracciones dentro de cada término. */
function render(items: Item[]): string {
  const out: string[] = [];
  let term: Item[] = [];
  const flushTerm = () => { if (term.length) out.push(renderTerm(term)); term = []; };
  for (const it of items) {
    if (it.k === 'op' && it.op in OPS) { flushTerm(); out.push(OPS[it.op]!); continue; }
    if (it.k === 'word') { flushTerm(); out.push(`\\text{ ${it.text} }`); continue; }
    term.push(it);
  }
  flushTerm();
  return out.join(' ');
}

function renderTerm(items: Item[]): string {
  // Factores separados por "·" (explícito) o yuxtapuestos; "/" arma fracciones.
  type F = { tex: string; group?: string; dotBefore: boolean };
  const factors: F[] = [];
  let pendingDot = false;
  let pendingSlash: F[] | null = null;
  const num: F[] = [];
  let acc: F[] = num;
  const result: string[] = [];
  for (const it of items) {
    if (it.k === 'op' && it.op === '·') { pendingDot = true; continue; }
    if (it.k === 'op' && it.op === '/') { pendingSlash = acc.splice(0); continue; }
    if (it.k !== 'atom') continue;
    const f: F = { tex: it.tex, group: it.group, dotBefore: pendingDot };
    pendingDot = false;
    if (pendingSlash) {
      const numerator = joinFactors(pendingSlash, true);
      const denominator = f.group ?? f.tex;
      acc.push({ tex: `\\frac{${numerator}}{${denominator}}`, dotBefore: pendingSlash[0]?.dotBefore ?? false });
      pendingSlash = null;
      continue;
    }
    acc.push(f);
  }
  if (pendingSlash) acc.push(...pendingSlash, { tex: '/', dotBefore: false });
  factors.push(...acc);
  result.push(joinFactors(factors, false));
  return result.join('');
}

function joinFactors(fs: { tex: string; group?: string; dotBefore: boolean }[], stripSingleGroup: boolean): string {
  if (stripSingleGroup && fs.length === 1 && fs[0]!.group !== undefined) return fs[0]!.group;
  return fs.map((f, i) => (i > 0 && f.dotBefore ? `\\cdot ${f.tex}` : f.tex)).join(' ');
}

/** LaTeX equivalente a una fórmula Unicode de los pasos. Nunca lanza: ante dudas devuelve \text{…}. */
export function formulaToLatex(formula: string): string {
  const s = formula.normalize('NFC').trim();
  if (!s) return '';
  try {
    const p = new Parser(s);
    const items = p.seq('\u0000');
    return render(items).replace(/\s+/g, ' ').trim();
  } catch {
    return `\\text{${s.replace(/[\\{}]/g, '')}}`;
  }
}

/** LaTeX del paso: el propio si existe, si no el derivado de la fórmula. */
export function stepLatex(step: { formula: string; latex?: string }): string {
  return step.latex ?? formulaToLatex(step.formula);
}
