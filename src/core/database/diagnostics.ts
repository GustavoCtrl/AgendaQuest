import { isAppError } from '../errors';
import { levelProgress } from '../gamification/level';
import type { AttributeXp } from '../gamification/types';
import { totalXp, xpTotalsFromCache, xpTotalsFromLedger } from '../gamification/xpLedgerRepository';
import { toNameKey } from '../text/nameKey';
import type { SqlDatabase, SqlExecutor } from './driver';
import { LATEST_SCHEMA_VERSION } from './migrations';
import { writeWithUniqueName } from './uniqueName';

/**
 * Checagens que só fazem sentido no aparelho (motor JS Hermes + expo-sqlite/SQLCipher reais).
 * Exibidas em Configurações, só em desenvolvimento. Nada é gravado: o teste de escrita roda numa
 * transação desfeita no final.
 */
export interface DiagnosticCheck {
  readonly label: string;
  readonly ok: boolean;
  readonly detail: string;
}

export async function runDiagnostics(db: SqlDatabase): Promise<DiagnosticCheck[]> {
  return [
    await checkCipher(db),
    await checkSchema(db),
    await checkAutoVacuum(db),
    await checkXpTotals(db),
    checkNameKeyNormalization(),
    await checkUniqueViolationMessage(db),
  ];
}

async function checkCipher(db: SqlDatabase): Promise<DiagnosticCheck> {
  const row = await db.getFirst<{ cipher_version: string }>('PRAGMA cipher_version;');
  const version = row?.cipher_version ?? null;
  return {
    label: 'Criptografia (SQLCipher)',
    ok: version !== null && version.length > 0,
    detail: version ?? 'indisponível',
  };
}

async function checkSchema(db: SqlDatabase): Promise<DiagnosticCheck> {
  const row = await db.getFirst<{ version: number | null }>(
    'SELECT max(version) AS version FROM schema_migrations',
  );
  const version = row?.version ?? 0;
  return {
    label: 'Schema do banco',
    ok: version === LATEST_SCHEMA_VERSION,
    detail: `v${version} (app espera v${LATEST_SCHEMA_VERSION})`,
  };
}

/**
 * A manutenção só devolve espaço ao sistema com auto_vacuum = INCREMENTAL, que só vale se foi
 * ligado antes da primeira tabela (CONNECTION_PRAGMAS). Mostra o que o arquivo realmente tem.
 */
async function checkAutoVacuum(db: SqlDatabase): Promise<DiagnosticCheck> {
  const row = await db.getFirst<{ auto_vacuum: number }>('PRAGMA auto_vacuum;');
  const mode = row?.auto_vacuum ?? -1;
  const names: Readonly<Record<number, string>> = {
    0: 'desligado',
    1: 'completo',
    2: 'incremental',
  };
  return {
    label: 'Auto vacuum',
    ok: mode === 2,
    detail: names[mode] ?? `desconhecido (${mode})`,
  };
}

/**
 * Os totais do personagem (cache em character_stats, atualizado a cada conquista) batem com a soma
 * do livro-razão de XP (a fonte da verdade)?
 */
async function checkXpTotals(db: SqlDatabase): Promise<DiagnosticCheck> {
  const cache = await xpTotalsFromCache(db);
  const ledger = await xpTotalsFromLedger(db);
  const text = (xp: AttributeXp) =>
    `Força ${xp.strength} · Intelecto ${xp.intellect} · Disciplina ${xp.discipline}`;
  const ok =
    cache.strength === ledger.strength &&
    cache.intellect === ledger.intellect &&
    cache.discipline === ledger.discipline;
  return {
    label: 'XP do personagem',
    ok,
    detail: ok
      ? `${text(cache)} (nível ${levelProgress(totalXp(cache)).level})`
      : `totais ${text(cache)}, livro-razão ${text(ledger)}`,
  };
}

/** String.prototype.normalize depende do suporte a Unicode do motor JS (Hermes no aparelho). */
function checkNameKeyNormalization(): DiagnosticCheck {
  const cases: readonly (readonly [string, string])[] = [
    ['  Elevação   LATERAL ', 'elevacao lateral'],
    ['İstanbul', 'istanbul'],
    ['Ação'.normalize('NFD'), 'acao'],
  ];
  const failures = cases.filter(([input, expected]) => toNameKey(input) !== expected);
  return {
    label: 'Normalização de nomes',
    ok: failures.length === 0,
    detail:
      failures.length === 0
        ? '"Elevação" = "elevacao"'
        : failures.map(([input]) => `"${input}" → "${toNameKey(input)}"`).join('; '),
  };
}

const ROLLBACK = Symbol('diagnostics-rollback');
const PROBE_TABLE = 'study_subjects'; // qualquer tabela com name_key serve; nada é gravado

/**
 * O plano B de writeWithUniqueName reconhece a violação pelo texto do SQLite. Aqui o "concorrente"
 * grava DEPOIS da verificação prévia, então só o plano B pode barrar: testa a mensagem real do driver.
 */
async function checkUniqueViolationMessage(db: SqlDatabase): Promise<DiagnosticCheck> {
  const label = 'Nome duplicado (mensagem do driver)';
  const nameKey = toNameKey('__diagnostico__');
  let outcome: unknown = null;

  try {
    await db.transaction(async (tx) => {
      try {
        await writeWithUniqueName(
          tx,
          { table: PROBE_TABLE, entity: 'diagnostics' },
          nameKey,
          null,
          async () => {
            await insertProbe(tx, 'diag-concorrente', nameKey);
            return insertProbe(tx, 'diag-nosso', nameKey);
          },
        );
      } catch (error) {
        outcome = error;
      }
      throw ROLLBACK;
    });
  } catch (error) {
    if (error !== ROLLBACK) outcome = error;
  }

  if (isAppError(outcome, 'duplicate_name') && outcome.existingId === 'diag-concorrente') {
    return { label, ok: true, detail: 'violação do índice convertida em DuplicateNameError' };
  }
  const message =
    typeof outcome === 'object' && outcome !== null && 'message' in outcome
      ? String(outcome.message)
      : String(outcome);
  return { label, ok: false, detail: message };
}

function insertProbe(tx: SqlExecutor, id: string, nameKey: string) {
  return tx.run(
    `INSERT INTO ${PROBE_TABLE} (id, name, name_key, created_at, updated_at) VALUES (?, ?, ?, 0, 0)`,
    [id, nameKey, nameKey],
  );
}
