/**
 * De una guía parseada a los campos de un TP nuevo: qué se completa y qué quedó vacío.
 */
import type { ProjectHeader, ProjectSections } from '../model';
import type { GuideBlock } from './guideParser';
import { cuatrimestreText, type GuideMeta } from './guideMeta';

export type AutofillField = 'materia' | 'cuatrimestre' | 'comision' | 'numero_tp' | 'titulo_tp' | 'objetivo' | 'marco_teorico' | 'procedimiento';

export interface GuideProjectDraft {
  header: Partial<Pick<ProjectHeader, 'materia' | 'cuatrimestre' | 'comision' | 'numero_tp' | 'titulo_tp'>>;
  sections: Partial<Pick<ProjectSections, 'objetivo' | 'marco_teorico' | 'procedimiento'>>;
  /** Campos completados desde la guía (para marcarlos en la UI). */
  filled: AutofillField[];
}

export function projectFromGuide(block: GuideBlock, meta: GuideMeta): GuideProjectDraft {
  const header: GuideProjectDraft['header'] = {
    materia: meta.materia,
    cuatrimestre: cuatrimestreText(meta),
    comision: meta.comision,
    numero_tp: block.numero_tp,
    titulo_tp: block.titulo_tp,
  };
  const sections: GuideProjectDraft['sections'] = {
    objetivo: block.sections.objetivo,
    marco_teorico: block.sections.marco_teorico,
    procedimiento: block.sections.procedimiento,
  };
  const filled = ([...Object.entries(header), ...Object.entries(sections)] as [AutofillField, string | undefined][])
    .filter(([, v]) => (v ?? '').trim() !== '')
    .map(([k]) => k);
  return { header, sections, filled };
}
