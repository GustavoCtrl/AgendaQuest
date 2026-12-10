import type { SqlExecutor } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import { toSqlBoolean } from '../database/repository';
import { DataIntegrityError } from '../errors';
import type { EpochMs } from '../types/primitives';
import type { Attribute, AttributeXp, XpEntryId, XpLedgerEntry, XpSourceType } from './types';
import { ATTRIBUTES, XP_SOURCE_TYPES } from './types';
import type { XpAward } from './xpRules';

/** XP a gravar: a conquista e de onde veio. */
export interface XpGrant extends XpAward {
  /** Id da origem (para eventos, o id do evento: Reabrir/Excluir removem tudo por ele). */
  readonly sourceId: string;
  readonly isDemo: boolean;
  readonly earnedAt: EpochMs;
}

/** Um ganho com o título do evento que o gerou (null se a origem não é um evento). */
export interface XpGain extends XpLedgerEntry {
  readonly sourceTitle: string | null;
}

interface XpLedgerRow {
  readonly id: string;
  readonly attribute: string;
  readonly amount: number;
  readonly source_type: string;
  readonly source_id: string;
  readonly is_demo: number;
  readonly earned_at: number;
}

const TABLE = 'xp_ledger';
const COLUMNS = 'id, attribute, amount, source_type, source_id, is_demo, earned_at';

/** Coluna do total de cada atributo em character_stats. */
const CACHE_COLUMN: Readonly<Record<Attribute, string>> = {
  strength: 'strength_xp',
  intellect: 'intellect_xp',
  discipline: 'discipline_xp',
};

function isAttribute(value: string): value is Attribute {
  return (ATTRIBUTES as readonly string[]).includes(value);
}

function isSourceType(value: string): value is XpSourceType {
  return (XP_SOURCE_TYPES as readonly string[]).includes(value);
}

function rowToEntry(row: XpLedgerRow): XpLedgerEntry {
  if (!isAttribute(row.attribute)) {
    throw new DataIntegrityError(TABLE, row.id, `unknown attribute ${row.attribute}`);
  }
  if (!isSourceType(row.source_type)) {
    throw new DataIntegrityError(TABLE, row.id, `unknown source type ${row.source_type}`);
  }
  return {
    id: row.id as XpEntryId,
    attribute: row.attribute,
    amount: row.amount,
    sourceType: row.source_type,
    sourceId: row.source_id,
    isDemo: row.is_demo === 1,
    earnedAt: row.earned_at,
  };
}

function emptyTotals(): Record<Attribute, number> {
  return { strength: 0, intellect: 0, discipline: 0 };
}

export interface XpLedgerRepository {
  /**
   * Grava cada conquista uma única vez por (origem, tipo, atributo) e soma ao total do personagem.
   * Devolve só as que entraram agora (as repetidas são ignoradas). Use dentro da mesma transação
   * que muda o que gerou o XP.
   */
  grant(grants: readonly XpGrant[]): Promise<XpLedgerEntry[]>;
  /** Remove todo o XP de uma origem e desconta do total. Devolve o que saiu. */
  revokeSource(sourceId: string): Promise<XpLedgerEntry[]>;
  /** Totais do personagem (cache em character_stats). */
  totals(): Promise<AttributeXp>;
  /** Totais somados direto do livro-razão (a fonte da verdade; para o diagnóstico). */
  ledgerTotals(): Promise<AttributeXp>;
  /** Últimos ganhos, do mais novo para o mais antigo, com o título do evento de origem. */
  recent(limit: number): Promise<XpGain[]>;
}

export function createXpLedgerRepository({
  db,
  clock,
  ids,
}: RepositoryDependencies): XpLedgerRepository {
  async function addToCache(attribute: Attribute, delta: number): Promise<void> {
    const column = CACHE_COLUMN[attribute];
    // max(0, ...): o total nunca fica negativo, mesmo com um cache já divergente.
    await db.run(
      `UPDATE character_stats SET ${column} = max(0, ${column} + ?), updated_at = ? WHERE id = 1`,
      [delta, clock.now()],
    );
  }

  return {
    async grant(grants) {
      const added: XpLedgerEntry[] = [];
      for (const grant of grants) {
        if (!Number.isSafeInteger(grant.amount) || grant.amount <= 0) {
          throw new RangeError(`XP amount must be a positive integer, got ${grant.amount}.`);
        }
        const entry: XpLedgerEntry = {
          id: ids.newId<XpEntryId>(),
          attribute: grant.attribute,
          amount: grant.amount,
          sourceType: grant.sourceType,
          sourceId: grant.sourceId,
          isDemo: grant.isDemo,
          earnedAt: grant.earnedAt,
        };
        const result = await db.run(
          `INSERT INTO ${TABLE} (${COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (source_type, source_id, attribute) DO NOTHING`,
          [
            entry.id,
            entry.attribute,
            entry.amount,
            entry.sourceType,
            entry.sourceId,
            toSqlBoolean(entry.isDemo),
            entry.earnedAt,
          ],
        );
        if (result.changes === 0) continue;
        await addToCache(entry.attribute, entry.amount);
        added.push(entry);
      }
      return added;
    },

    async revokeSource(sourceId) {
      const rows = await db.getAll<XpLedgerRow>(
        `SELECT ${COLUMNS} FROM ${TABLE} WHERE source_id = ? ORDER BY earned_at, id`,
        [sourceId],
      );
      if (rows.length === 0) return [];
      const entries = rows.map(rowToEntry);
      await db.run(`DELETE FROM ${TABLE} WHERE source_id = ?`, [sourceId]);
      const removed = emptyTotals();
      for (const entry of entries) removed[entry.attribute] += entry.amount;
      for (const attribute of ATTRIBUTES) {
        if (removed[attribute] > 0) await addToCache(attribute, -removed[attribute]);
      }
      return entries;
    },

    totals: () => xpTotalsFromCache(db),
    ledgerTotals: () => xpTotalsFromLedger(db),

    async recent(limit) {
      const rows = await db.getAll<XpLedgerRow & { source_title: string | null }>(
        `SELECT l.id, l.attribute, l.amount, l.source_type, l.source_id, l.is_demo, l.earned_at,
           e.title AS source_title
         FROM ${TABLE} l LEFT JOIN events e ON e.id = l.source_id
         ORDER BY l.earned_at DESC, l.id DESC LIMIT ?`,
        [Math.max(0, Math.floor(limit))],
      );
      return rows.map((row) => ({ ...rowToEntry(row), sourceTitle: row.source_title }));
    },
  };
}

/** XP total (os três atributos somados): é o que define o nível. */
export function totalXp(xp: AttributeXp): number {
  return xp.strength + xp.intellect + xp.discipline;
}

/** Totais do personagem guardados em character_stats (o cache). */
export async function xpTotalsFromCache(db: SqlExecutor): Promise<AttributeXp> {
  const row = await db.getFirst<{
    strength_xp: number;
    intellect_xp: number;
    discipline_xp: number;
  }>('SELECT strength_xp, intellect_xp, discipline_xp FROM character_stats WHERE id = 1');
  if (row === null) throw new DataIntegrityError('character_stats', '1', 'missing row');
  return {
    strength: row.strength_xp,
    intellect: row.intellect_xp,
    discipline: row.discipline_xp,
  };
}

/** Totais somados do livro-razão (a fonte da verdade). */
export async function xpTotalsFromLedger(db: SqlExecutor): Promise<AttributeXp> {
  const rows = await db.getAll<{ attribute: string; total: number }>(
    `SELECT attribute, sum(amount) AS total FROM ${TABLE} GROUP BY attribute`,
  );
  const totals = emptyTotals();
  for (const row of rows) {
    if (isAttribute(row.attribute)) totals[row.attribute] = row.total;
  }
  return totals;
}
