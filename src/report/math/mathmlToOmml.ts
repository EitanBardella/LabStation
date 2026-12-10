/**
 * Conversor liviano MathML → OMML (Office Math Markup Language), propio y sin dependencias:
 * cubre el subconjunto que emite temml para las fórmulas de LabStation (mi, mn, mo, mtext,
 * mrow, mfrac, msub, msup, msubsup, msqrt, mroot, mover, munder, mspace, mpadded, mstyle).
 * Incluye un parser XML mínimo para no depender del DOM (corre igual en el navegador y en Node).
 */

export const OMML_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/math';

interface XNode {
  tag: string;
  attrs: Record<string, string>;
  children: (XNode | string)[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e] ?? m;
  });
}

/** Parser XML mínimo (sin DTD, CDATA ni comentarios: no los emite temml). */
export function parseXml(xml: string): XNode {
  const root: XNode = { tag: '#root', attrs: {}, children: [] };
  const stack: XNode[] = [root];
  const re = /<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const top = stack[stack.length - 1]!;
    if (m[5] !== undefined) {
      if (m[5].trim() !== '' || top.tag === 'mtext') top.children.push(decode(m[5]));
      continue;
    }
    const [, closing, tag, rawAttrs, selfClose] = m;
    if (closing) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (rawAttrs ?? '').matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      attrs[a[1]!] = decode(a[2] ?? a[3] ?? '');
    }
    const node: XNode = { tag: tag!, attrs, children: [] };
    top.children.push(node);
    if (!selfClose) stack.push(node);
  }
  return root;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const textOf = (n: XNode | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));
const elements = (n: XNode): XNode[] => n.children.filter((c): c is XNode => typeof c !== 'string');

/** Run de OMML. plain = letra recta (números, operadores, texto, identificadores de varias letras). */
function run(text: string, plain: boolean): string {
  if (text === '') return '';
  const rPr = plain ? '<m:rPr><m:sty m:val="p"/></m:rPr>' : '';
  return `<m:r>${rPr}<m:t xml:space="preserve">${esc(text)}</m:t></m:r>`;
}

/** Acentos de MathML (mover) → carácter combinante de OMML. */
const ACCENT_CHR: Record<string, string> = {
  'ˆ': '̂', '^': '̂', '̂': '̂',
  '˜': '̃', '~': '̃', '̃': '̃',
  '˙': '̇', '̇': '̇', '¨': '̈',
  '→': '⃗', '⃗': '⃗', 'ˇ': '̌',
};
const BAR_CHARS = new Set(['‾', '¯', '̄', '̅', '_', '―', '−']);

function children(n: XNode): string {
  return elements(n).map(convert).join('');
}

/** Envuelve el contenido de un argumento (m:e, m:num, …). */
const arg = (tag: string, n: XNode | undefined) => `<m:${tag}>${n ? convert(n) : ''}</m:${tag}>`;

function convert(n: XNode): string {
  const kids = elements(n);
  switch (n.tag) {
    case 'math':
    case 'mrow':
    case 'mstyle':
    case 'mpadded':
    case 'semantics':
    case 'mphantom':
      return n.tag === 'mphantom' ? '' : children(n);
    case 'annotation':
    case 'annotation-xml':
      return '';
    case 'mi': {
      const t = textOf(n);
      const variant = n.attrs.mathvariant;
      const plain = variant === 'normal' || [...t].length > 1;
      return run(t, plain);
    }
    case 'mn':
    case 'mo':
    case 'ms':
      return run(textOf(n), true);
    case 'mtext':
      return run(textOf(n), true);
    case 'mspace':
      return run(' ', true);
    case 'mfrac': {
      const linethickness = n.attrs.linethickness;
      const pr = linethickness === '0' || linethickness === '0px' ? '<m:fPr><m:type m:val="noBar"/></m:fPr>' : '';
      return `<m:f>${pr}${arg('num', kids[0])}${arg('den', kids[1])}</m:f>`;
    }
    case 'msub':
      return `<m:sSub>${arg('e', kids[0])}${arg('sub', kids[1])}</m:sSub>`;
    case 'msup':
      return `<m:sSup>${arg('e', kids[0])}${arg('sup', kids[1])}</m:sSup>`;
    case 'msubsup':
      return `<m:sSubSup>${arg('e', kids[0])}${arg('sub', kids[1])}${arg('sup', kids[2])}</m:sSubSup>`;
    case 'msqrt':
      return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${children(n)}</m:e></m:rad>`;
    case 'mroot':
      return `<m:rad>${arg('deg', kids[1])}${arg('e', kids[0])}</m:rad>`;
    case 'mover': {
      const accent = kids[1] ? textOf(kids[1]).trim() : '';
      if (BAR_CHARS.has(accent)) return `<m:bar><m:barPr><m:pos m:val="top"/></m:barPr>${arg('e', kids[0])}</m:bar>`;
      const chr = ACCENT_CHR[accent];
      if (chr) return `<m:acc><m:accPr><m:chr m:val="${chr}"/></m:accPr>${arg('e', kids[0])}</m:acc>`;
      return `<m:limUpp>${arg('e', kids[0])}${arg('lim', kids[1])}</m:limUpp>`;
    }
    case 'munder':
      return `<m:limLow>${arg('e', kids[0])}${arg('lim', kids[1])}</m:limLow>`;
    case 'munderover':
      return `<m:limUpp><m:e><m:limLow>${arg('e', kids[0])}${arg('lim', kids[1])}</m:limLow></m:e>${arg('lim', kids[2])}</m:limUpp>`;
    case 'mtable':
    case 'mtr':
    case 'mtd':
      return children(n);
    default:
      return kids.length ? children(n) : run(textOf(n), true);
  }
}

/**
 * MathML → `<m:oMath>` (en línea) o `<m:oMathPara>` (párrafo de ecuación centrado).
 * El namespace se declara en el propio elemento: funciona aunque la plantilla no lo declare.
 */
export function mathmlToOmml(mathml: string, display = false): string {
  const root = parseXml(mathml);
  const math = elements(root).find((e) => e.tag === 'math') ?? root;
  const body = convert(math);
  const oMath = `<m:oMath>${body}</m:oMath>`;
  return display
    ? `<m:oMathPara xmlns:m="${OMML_NS}"><m:oMathParaPr><m:jc m:val="center"/></m:oMathParaPr>${oMath}</m:oMathPara>`
    : oMath.replace('<m:oMath>', `<m:oMath xmlns:m="${OMML_NS}">`);
}
