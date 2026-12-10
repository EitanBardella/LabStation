/// <reference lib="webworker" />
/** Corre la detección de colonias fuera del hilo de la interfaz (los deslizadores no se traban). */
import { detectColonies, type DetectOptions } from '../../../../core/microbiology/colonyDetect';

interface Job { id: number; data: Uint8ClampedArray; width: number; height: number; opts: DetectOptions }

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (e: MessageEvent<Job>) => {
  const { id, data, width, height, opts } = e.data;
  try {
    scope.postMessage({ id, result: detectColonies(data, width, height, opts) });
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
