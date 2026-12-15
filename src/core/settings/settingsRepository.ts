import type { RepositoryDependencies } from '../database/repository';
import { DataIntegrityError, ValidationError } from '../errors';
import type { AppSettingKey, AppSettings, MaintenanceReport } from './types';
import { DEFAULT_APP_SETTINGS, MAX_HEIGHT_CM, MIN_HEIGHT_CM } from './types';

/**
 * Validador de cada chave. Record sobre AppSettingKey: adicionar uma configuração em types.ts
 * sem validador aqui é erro de compilação.
 */
const VALIDATORS: { readonly [K in AppSettingKey]: (value: unknown) => value is AppSettings[K] } = {
  'onboarding.completed': (value): value is boolean => typeof value === 'boolean',
  'agenda.weekStartsOn': (value): value is 0 | 1 => value === 0 || value === 1,
  'health.sleepGoalHours': (value): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 24,
  'health.proteinGoalG': (value): value is number | null =>
    value === null || (Number.isInteger(value) && (value as number) >= 0),
  'security.appLock': (value): value is boolean => typeof value === 'boolean',
  'maintenance.lastRun': (value): value is MaintenanceReport | null =>
    value === null || isMaintenanceReport(value),
  'xp.backfilledAt': (value): value is number | null =>
    value === null || (Number.isSafeInteger(value) && (value as number) >= 0),
  'profile.heightCm': (value): value is number | null =>
    value === null ||
    (typeof value === 'number' && value >= MIN_HEIGHT_CM && value <= MAX_HEIGHT_CM),
};

function isMaintenanceReport(value: unknown): value is MaintenanceReport {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return ['at', 'durationMs', 'freedPages', 'freePagesLeft', 'sizeBytes'].every(
    (field) =>
      typeof record[field] === 'number' &&
      Number.isFinite(record[field]) &&
      (record[field] as number) >= 0,
  );
}

export interface SettingsRepository {
  /** Valor salvo ou o padrão de DEFAULT_APP_SETTINGS. Valor salvo inválido → DataIntegrityError. */
  get<K extends AppSettingKey>(key: K): Promise<AppSettings[K]>;
  /** Grava (upsert). Valor inválido → ValidationError (field = a chave). */
  set<K extends AppSettingKey>(key: K, value: AppSettings[K]): Promise<void>;
}

export function createSettingsRepository({
  db,
  clock,
}: Pick<RepositoryDependencies, 'db' | 'clock'>): SettingsRepository {
  return {
    async get(key) {
      const row = await db.getFirst<{ value: string }>(
        'SELECT value FROM app_settings WHERE key = ?',
        [key],
      );
      if (row === null) return DEFAULT_APP_SETTINGS[key];

      let parsed: unknown;
      try {
        parsed = JSON.parse(row.value);
      } catch {
        throw new DataIntegrityError('app_settings', key, 'value is not valid JSON');
      }
      if (!VALIDATORS[key](parsed)) {
        throw new DataIntegrityError('app_settings', key, `invalid value ${row.value}`);
      }
      return parsed;
    },

    async set(key, value) {
      if (!VALIDATORS[key](value)) {
        throw new ValidationError([{ field: key, rule: 'invalid' }]);
      }
      const now = clock.now();
      await db.run(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, JSON.stringify(value), now],
      );
    },
  };
}
