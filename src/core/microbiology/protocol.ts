/**
 * Protocolo de Análisis (Manual UADE 118, «Elaboración y presentación de informes», pág. 11).
 * Contenido mínimo: 14 ítems. Las advertencias 12 y 13 son textuales y obligatorias; la
 * numeración de páginas (ítem 14) la agrega el pie «Página X de Y» de la plantilla .docx.
 */
export interface ProtocolFields {
  numeroOrden: string;
  fechaEmision: string;
  descripcion: string;
  caracteristicas: string;
  fechaRecepcion: string;
  fechaEnsayo: string;
  metodologia: string;
  resultados: string;
  limites: string;
  conclusion: string;
}

export const emptyProtocol = (): ProtocolFields => ({
  numeroOrden: '', fechaEmision: '', descripcion: '', caracteristicas: '', fechaRecepcion: '',
  fechaEnsayo: '', metodologia: '', resultados: '', limites: '', conclusion: '',
});

export const PROTOCOL_WARNINGS = [
  'El resultado del análisis solo se refiere al material sometido a ensayo.',
  'El presente Protocolo de Análisis solo puede ser reproducido íntegramente y con la autorización escrita del Laboratorio.',
] as const;

/** Campos obligatorios vacíos (para avisar antes de volcar el texto). */
export function missingProtocolFields(f: ProtocolFields): (keyof ProtocolFields)[] {
  return (Object.keys(f) as (keyof ProtocolFields)[]).filter((k) => f[k].trim() === '');
}

const or = (s: string) => (s.trim() === '' ? '—' : s.trim());

/**
 * Texto del protocolo, un dato por línea. Los rótulos que terminan en «:» salen como subtítulos
 * internos en el informe (ver core/report/subheadings).
 */
export function buildProtocolText(f: ProtocolFields, integrantes: readonly string[]): string {
  const lines = [
    `**Protocolo de Análisis N° ${or(f.numeroOrden)}**`,
    `Fecha de emisión del protocolo: ${or(f.fechaEmision)}`,
    `Descripción de la muestra ensayada: ${or(f.descripcion)}`,
    `Características y estado de la muestra: ${or(f.caracteristicas)}`,
    `Fecha de recepción de la muestra: ${or(f.fechaRecepcion)}`,
    `Fecha de realización del ensayo: ${or(f.fechaEnsayo)}`,
    'Metodología analítica:',
    ...or(f.metodologia).split(/\r?\n/),
    'Resultados de los ensayos:',
    ...or(f.resultados).split(/\r?\n/),
    'Límites microbiológicos permitidos:',
    ...or(f.limites).split(/\r?\n/),
    'Conclusión:',
    ...or(f.conclusion).split(/\r?\n/),
    'Firma y aclaración de los integrantes del grupo:',
    ...(integrantes.length ? integrantes.map((n) => `Firma: ____________________  Aclaración: ${n}`) : ['Firma: ____________________  Aclaración: ____________________']),
    'Advertencias:',
    ...PROTOCOL_WARNINGS,
  ];
  return lines.map((l) => l.trim()).filter((l) => l !== '').join('\n');
}
