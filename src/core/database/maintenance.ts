import type { SettingsRepository } from '../settings/settingsRepository';
import type { MaintenanceReport } from '../settings/types';
import type { Clock } from '../time/clock';
import type { EpochMs } from '../types/primitives';
import type { SqlExecutor } from './driver';
import { MAINTENANCE_PRAGMAS } from './pragmas';

/** No máximo uma manutenção a cada 6 horas (decisão do Passo 10). */
export const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Espera depois de abrir o app: a primeira tela carrega antes da manutenção. */
export const MAINTENANCE_DELAY_AFTER_OPEN_MS = 30_000;

/**
 * Lê um PRAGMA numérico. O SQLCipher intercepta alguns (`PRAGMA page_size` devolve
 * `{ cipher_page_size: '4096' }`: outra coluna e em texto), então vale a primeira coluna e número em
 * texto também.
 */
async function pragmaNumber(db: SqlExecutor, name: string): Promise<number> {
  const row = await db.getFirst<Record<string, unknown>>(`PRAGMA ${name};`);
  const raw = row === null ? undefined : Object.values(row)[0];
  const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`PRAGMA ${name} returned no number: ${JSON.stringify(row)}`);
  }
  return value;
}

/** Tamanho do arquivo principal do banco (sem o WAL). */
export async function databaseSizeBytes(db: SqlExecutor): Promise<number> {
  return (await pragmaNumber(db, 'page_count')) * (await pragmaNumber(db, 'page_size'));
}

/**
 * Manutenção silenciosa (spec 6.2): checkpoint do WAL, devolve até 256 páginas livres ao sistema e
 * atualiza as estatísticas do planejador. Cada comando passa pela fila do banco (nunca no meio de
 * uma transação) e leva milissegundos.
 */
export async function runMaintenance(db: SqlExecutor, clock: Clock): Promise<MaintenanceReport> {
  const startedAt = clock.now();
  const freeBefore = await pragmaNumber(db, 'freelist_count');
  for (const pragma of MAINTENANCE_PRAGMAS) await db.exec(pragma);
  const freeAfter = await pragmaNumber(db, 'freelist_count');
  const sizeBytes = await databaseSizeBytes(db);
  return {
    at: startedAt,
    durationMs: Math.max(0, clock.now() - startedAt),
    freedPages: Math.max(0, freeBefore - freeAfter),
    freePagesLeft: freeAfter,
    sizeBytes,
  };
}

/** Já passou o intervalo desde a última? Relógio que voltou para trás conta como vencido. */
export function isMaintenanceDue(last: MaintenanceReport | null, now: EpochMs): boolean {
  if (last === null) return true;
  const elapsed = now - last.at;
  return elapsed < 0 || elapsed >= MAINTENANCE_INTERVAL_MS;
}

export interface MaintenanceRunner {
  /**
   * Roda se estiver vencida (ou sempre, com `force`) e grava o resultado. Uma por vez: chamada
   * durante uma em andamento espera a mesma. null = não estava vencida. Falha rejeita (quem chama
   * decide se avisa; a manutenção não é essencial).
   */
  run(options?: { readonly force?: boolean }): Promise<MaintenanceReport | null>;
}

export function createMaintenanceRunner(deps: {
  readonly db: SqlExecutor;
  readonly clock: Clock;
  readonly settings: SettingsRepository;
}): MaintenanceRunner {
  let inFlight: Promise<MaintenanceReport | null> | null = null;

  async function runOnce(force: boolean): Promise<MaintenanceReport | null> {
    const last = await deps.settings.get('maintenance.lastRun');
    if (!force && !isMaintenanceDue(last, deps.clock.now())) return null;
    const report = await runMaintenance(deps.db, deps.clock);
    await deps.settings.set('maintenance.lastRun', report);
    return report;
  }

  return {
    run(options) {
      inFlight ??= runOnce(options?.force === true).finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
  };
}
