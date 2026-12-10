/**
 * Planes de muestreo (2 y 3 clases) contra criterios del CAA / SENASA transcriptos del Manual 118,
 * y Protocolo de Análisis (pág. 11). Lote, resultados y protocolo se guardan en el TP
 * (dataset 'micro-protocol'), así viajan en el .labpack.
 */
import { useMemo } from 'react';
import { Button, Card, Field, Notice, NumberInput, TextArea, TextField, Warnings } from '../../../../components/ui';
import { useApp } from '../../../../state/AppState';
import { CAA_PRESETS, customPreset, type FoodPreset } from '../../../../core/microbiology/caaPresets';
import { criterionLabel, evaluateLot, type Criterion, type CriterionEvaluation } from '../../../../core/microbiology/samplingPlan';
import { buildProtocolText, emptyProtocol, missingProtocolFields, type ProtocolFields } from '../../../../core/microbiology/protocol';
import { useProjectDataset } from '../../shared';
import { Select, useAppendToSection, type SectionKey } from './common';

interface PlanState {
  presetId: string;
  lot: string;
  product: string;
  results: Record<string, string[]>;
  custom: Criterion[];
}

const defaults = () => ({
  name: 'Protocolo de análisis', xLabel: '', xUnit: '', yLabel: '', yUnit: '', rows: [],
  meta: { plan: { presetId: 'manteca-596', lot: '', product: '', results: {}, custom: customPreset().criteria } as PlanState, protocol: emptyProtocol() } as Record<string, unknown>,
});

const STATUS: Record<CriterionEvaluation['status'], { text: string; cls: string }> = {
  ok: { text: 'Cumple', cls: 'bg-ok-soft text-ok' },
  fail: { text: 'No cumple', cls: 'bg-bad-soft text-bad' },
  note: { text: 'Supera (no habilita rechazo)', cls: 'bg-warn-soft text-warn' },
  incomplete: { text: 'Incompleto', cls: 'bg-paper-2 text-ink-soft' },
};

const PROTOCOL_FIELDS: { key: keyof ProtocolFields; label: string; long?: boolean; placeholder?: string }[] = [
  { key: 'numeroOrden', label: '1. Número de orden' },
  { key: 'fechaEmision', label: '2. Fecha de emisión del protocolo', placeholder: 'dd/mm/aaaa' },
  { key: 'descripcion', label: '3. Descripción de la muestra ensayada', placeholder: 'ej. Manteca, envase 200 g, lote MA003' },
  { key: 'caracteristicas', label: '4. Características y estado de la muestra', placeholder: 'ej. Envase íntegro, refrigerada' },
  { key: 'fechaRecepcion', label: '5. Fecha de recepción de la muestra', placeholder: 'dd/mm/aaaa' },
  { key: 'fechaEnsayo', label: '6. Fecha de realización del ensayo', placeholder: 'dd/mm/aaaa' },
  { key: 'metodologia', label: '7. Metodología analítica por determinación', long: true, placeholder: 'ej. Coliformes totales: FIL 73A:1985' },
  { key: 'resultados', label: '8. Resultados de los ensayos', long: true },
  { key: 'limites', label: '9. Límites microbiológicos permitidos', long: true },
  { key: 'conclusion', label: '10. Conclusión', long: true },
];

export function SamplingPlanTool() {
  const { project } = useApp();
  const append = useAppendToSection();
  const { data, update } = useProjectDataset('micro-protocol', defaults);
  const meta = data.meta as { plan?: PlanState; protocol?: ProtocolFields };
  const plan: PlanState = { ...(defaults().meta.plan as PlanState), ...meta.plan };
  const protocol: ProtocolFields = { ...emptyProtocol(), ...meta.protocol };
  const setPlan = (patch: Partial<PlanState>) => update({ meta: { ...data.meta, plan: { ...plan, ...patch } } });
  const setProtocol = (patch: Partial<ProtocolFields>) => update({ meta: { ...data.meta, protocol: { ...protocol, ...patch } } });

  const preset: FoodPreset = plan.presetId === 'custom' ? customPreset(plan.custom) : CAA_PRESETS.find((p) => p.id === plan.presetId) ?? CAA_PRESETS[0]!;
  const lotName = plan.lot.trim() || 'sin identificar';
  const product = plan.product.trim() || preset.label;
  const evaluation = useMemo(() => {
    try {
      return { ok: true as const, ev: evaluateLot({ lot: lotName, product, source: preset.source, criteria: preset.criteria, results: plan.results }) };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [lotName, product, preset, plan.results]);

  const setResult = (cid: string, i: number, value: string) => {
    const arr = [...(plan.results[cid] ?? [])];
    arr[i] = value;
    setPlan({ results: { ...plan.results, [cid]: arr } });
  };
  const setCustom = (i: number, patch: Partial<Criterion>) => setPlan({ custom: plan.custom.map((c, j) => (j === i ? { ...c, ...patch } : c)) });

  const groups = [...new Set(CAA_PRESETS.map((p) => p.group))];
  const integrantes = project?.header.integrantes.map((m) => m.nombre).filter(Boolean) ?? [];
  const protocolText = buildProtocolText(protocol, integrantes);
  const missing = missingProtocolFields(protocol);
  const fillFromEvaluation = () => {
    if (!evaluation.ok) return;
    const ev = evaluation.ev;
    setProtocol({
      resultados: ev.criteria.map((c) => `${c.criterion.parameter} ${c.criterion.unit}: ${c.units.map((u) => u.raw.trim() || '—').join('; ')}`).join('\n'),
      limites: `${preset.source}:\n${preset.criteria.map((c) => `${c.parameter} ${c.unit}: ${criterionLabel(c)}`).join('\n')}`,
      conclusion: ev.verdict === 'apto'
        ? `La muestra (lote ${lotName}) CUMPLE con los criterios microbiológicos de ${preset.source}: APTA para el consumo.`
        : ev.verdict === 'no-apto'
          ? `La muestra (lote ${lotName}) NO CUMPLE con ${preset.source} (${ev.criteria.filter((c) => c.status === 'fail').map((c) => c.criterion.parameter).join(', ')}): NO APTA para el consumo.`
          : `Evaluación incompleta: faltan resultados.`,
      descripcion: protocol.descripcion || `${product}, lote ${lotName}`,
    });
  };

  const verdict = evaluation.ok ? evaluation.ev.verdict : null;
  const sendButtons = (text: string, disabled: boolean) => (
    <div className="flex flex-wrap gap-2">
      {(['resultados_discusion', 'conclusiones'] as SectionKey[]).map((k) => (
        <Button key={k} variant={k === 'resultados_discusion' ? 'primary' : 'secondary'} disabled={disabled || !project} onClick={() => void append(k, text)}>
          {k === 'resultados_discusion' ? 'Volcar a Resultados y discusión' : 'Volcar a Conclusiones'}
        </Button>
      ))}
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <Card title="Lote y criterio" subtitle={preset.page ? `${preset.source} · Manual 118, pág. ${preset.page}` : 'Estándar interno'}>
          <div className="flex flex-col gap-4">
            <Field label="Producto y norma">
              {(id) => (
                <select id={id} className="input" value={plan.presetId} onChange={(e) => setPlan({ presetId: e.target.value })}>
                  {groups.map((g) => (
                    <optgroup key={g} label={g}>
                      {CAA_PRESETS.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{p.label} ({p.source})</option>)}
                    </optgroup>
                  ))}
                  <option value="custom">Personalizado (n, c, m, M)</option>
                </select>
              )}
            </Field>
            {preset.note && <Notice tone="info">{preset.note}</Notice>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField label="Lote" value={plan.lot} onChange={(lot) => setPlan({ lot })} placeholder="ej. MA003" />
              <TextField label="Producto (como figura en el informe)" value={plan.product} onChange={(p) => setPlan({ product: p })} placeholder={preset.label} />
            </div>

            {plan.presetId === 'custom' && (
              <fieldset className="flex flex-col gap-2 rounded-lg border border-rule p-3">
                <legend className="px-1 text-[14px] font-semibold">Criterios del estándar interno</legend>
                {plan.custom.map((c, i) => (
                  <div key={c.id} className="grid grid-cols-2 gap-2 border-b border-rule pb-2 last:border-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.4fr)]">
                    <TextField label="Parámetro" value={c.parameter} onChange={(parameter) => setCustom(i, { parameter })} />
                    <TextField label="Unidad" value={c.unit} onChange={(unit) => setCustom(i, { unit })} />
                    <Field label="Plan">
                      {(id) => <Select id={id} value={c.kind} onChange={(kind) => setCustom(i, { kind })} options={[{ value: '3-class', label: '3 clases (m, M)' }, { value: '2-class', label: '2 clases (m)' }, { value: 'presence', label: 'Ausencia' }]} />}
                    </Field>
                    {(['n', 'c', 'm', 'M'] as const).filter((k) => !(k === 'M' && c.kind !== '3-class') && !(k === 'm' && c.kind === 'presence')).map((k) => (
                      <label key={k} className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">{k}
                        <NumberInput ariaLabel={`${k} de ${c.parameter}`} value={c[k]} onChange={(v) => setCustom(i, { [k]: v ?? 0 })} />
                      </label>
                    ))}
                    <Button size="sm" variant="ghost" className="self-end" disabled={plan.custom.length === 1} onClick={() => setPlan({ custom: plan.custom.filter((_, j) => j !== i) })}>Quitar</Button>
                  </div>
                ))}
                <Button size="sm" onClick={() => setPlan({ custom: [...plan.custom, { id: `c${Date.now()}`, parameter: 'Parámetro', unit: 'UFC/g', kind: '3-class', n: 5, c: 2, m: 10, M: 100 }] })}>+ Criterio</Button>
              </fieldset>
            )}
          </div>
        </Card>

        <Card title="Resultados por unidad de muestra" subtitle="Números, «< 10», «> 300», «ND», «Ausencia» o «Presencia».">
          <div className="flex flex-col gap-4">
            {preset.criteria.map((c) => (
              <fieldset key={`${preset.id}-${c.id}`} className="flex flex-col gap-1.5">
                <legend className="text-[14px] font-semibold text-ink">{c.parameter} <span className="font-normal text-ink-soft">{c.unit}</span></legend>
                <span className="text-[13px] text-ink-faint">{criterionLabel(c)}{c.informative ? ' · no habilita el rechazo' : ''}</span>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {Array.from({ length: c.n }, (_, i) => (
                    <input key={i} className="input num" aria-label={`${c.parameter}, unidad ${i + 1}`} placeholder={`u.m. ${i + 1}`}
                      value={plan.results[c.id]?.[i] ?? ''} onChange={(e) => setResult(c.id, i, e.target.value)} />
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </Card>
      </div>

      {evaluation.ok ? (
        <Card title={`Dictamen del lote ${lotName}`} actions={
          <span className={`rounded-md px-3 py-1.5 text-[15px] font-bold ${verdict === 'apto' ? 'bg-ok-soft text-ok' : verdict === 'no-apto' ? 'bg-bad-soft text-bad' : 'bg-paper-2 text-ink-soft'}`} role="status">
            {verdict === 'apto' ? 'APTO · CUMPLE' : verdict === 'no-apto' ? 'NO APTO · RECHAZADO' : 'INCOMPLETO'}
          </span>
        }>
          <div className="flex flex-col gap-4">
            <ul className="flex flex-col divide-y divide-rule rounded-lg border border-rule">
              {evaluation.ev.criteria.map((c) => (
                <li key={c.criterion.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium text-ink">{c.criterion.parameter} <span className="font-normal text-ink-soft">{c.criterion.unit}</span></div>
                    <div className="text-[13px] text-ink-soft">
                      {c.criterion.kind === '3-class' ? `${c.acceptable} ≤ m · ${c.marginal} entre m y M · ${c.unacceptable} > M` : `${c.acceptable} aceptables · ${c.unacceptable + c.marginal} defectuosas`} — {c.reason}
                    </div>
                  </div>
                  <span className={`rounded px-2 py-1 text-[13px] font-semibold ${STATUS[c.status].cls}`}>{STATUS[c.status].text}</span>
                </li>
              ))}
            </ul>
            <Warnings warnings={evaluation.ev.warnings} />
            <div>
              <h3 className="mb-1 text-[14px] font-semibold text-ink">Párrafo técnico</h3>
              <p className="rounded-lg border border-rule bg-paper-2/50 px-3 py-2 text-[15px] leading-relaxed text-ink">{evaluation.ev.paragraph}</p>
            </div>
            {sendButtons(evaluation.ev.paragraph, false)}
          </div>
        </Card>
      ) : <Notice tone="bad">{evaluation.error}</Notice>}

      <Card title="Protocolo de Análisis" subtitle="Contenido mínimo del Manual 118, pág. 11. Las advertencias 12 y 13 se agregan solas; la numeración de páginas la pone el pie del .docx.">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <Button onClick={fillFromEvaluation} disabled={!evaluation.ok}>Completar 8, 9 y 10 con el dictamen del lote</Button>
            {PROTOCOL_FIELDS.map((f) => f.long
              ? <TextArea key={f.key} label={f.label} rows={3} value={protocol[f.key]} onChange={(v) => setProtocol({ [f.key]: v })} placeholder={f.placeholder} />
              : <TextField key={f.key} label={f.label} value={protocol[f.key]} onChange={(v) => setProtocol({ [f.key]: v })} placeholder={f.placeholder} />)}
            <p className="text-[13px] text-ink-faint">11. Firmas: se usan los integrantes del encabezado del TP{integrantes.length ? ` (${integrantes.length})` : ' (todavía no cargaste ninguno)'}.</p>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-[14px] font-semibold text-ink">Vista previa</h3>
            <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-lg border border-rule bg-card px-4 py-3 font-sans text-[14px] leading-relaxed text-ink">{protocolText}</pre>
            {missing.length > 0 && <Notice tone="warn">Faltan {missing.length} de 10 campos; quedan como «—» en el texto.</Notice>}
            {sendButtons(protocolText, false)}
          </div>
        </div>
      </Card>
    </div>
  );
}
