import Dexie, { type Table } from 'dexie';
import type { AnnexEntry, Asset, Calibration, Dataset, Project } from '../core/model';

export interface SettingRow {
  key: string;
  value: unknown;
}

export class LabStationDB extends Dexie {
  projects!: Table<Project, string>;
  annexEntries!: Table<AnnexEntry, string>;
  calibrations!: Table<Calibration, string>;
  assets!: Table<Asset, string>;
  settings!: Table<SettingRow, string>;
  datasets!: Table<Dataset, string>;

  constructor(name = 'labstation') {
    super(name);
    this.version(1).stores({
      projects: 'id, updatedAt',
      annexEntries: 'id, projectId, order',
      calibrations: 'id, projectId',
      assets: 'id, projectId, kind',
      settings: 'key',
    });
    // v2: series de instrumentos (espectros, titulaciones). Las tablas v1 no cambian.
    this.version(2).stores({
      datasets: 'id, projectId, kind',
    });
  }
}

export const db = new LabStationDB();
