import type { ValidationIssue } from '../errors';
import { DuplicateNameError } from '../errors';
import type { NameKey } from '../text/nameKey';
import { toNameKey } from '../text/nameKey';
import type { SqlExecutor } from './driver';

/**
 * Unicidade por `name_key` entre registros vivos (índice UNIQUE parcial WHERE deleted_at IS NULL).
 * Usado pelas tabelas com nome escolhido pelo usuário (disciplinas, exercícios...).
 */
export interface UniqueNameTarget {
  /** Tabela com colunas id, name_key e deleted_at. Sempre uma constante do repositório. */
  readonly table: string;
  /** Nome da entidade no DuplicateNameError (ex.: 'study_subject'). */
  readonly entity: string;
}

const TABLE_NAME = /^[a-z_]+$/;

function assertTableName(table: string): void {
  // O nome da tabela entra no SQL por interpolação (não existe bind para identificadores).
  if (!TABLE_NAME.test(table)) throw new Error(`Invalid table name "${table}".`);
}

/** Nome limpo para exibição: sem espaços nas pontas e sem espaços repetidos no meio. */
export function normalizeDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/**
 * Regra 'required' sobre o name_key, não só sobre o texto: um nome feito só de acentos soltos
 * (ex.: '́') não é vazio, mas geraria uma chave vazia.
 */
export function validateName(field: string, name: string): ValidationIssue[] {
  return toNameKey(name).length === 0 ? [{ field, rule: 'required' }] : [];
}

export async function findLiveIdByNameKey(
  db: SqlExecutor,
  table: string,
  nameKey: NameKey,
): Promise<string | null> {
  assertTableName(table);
  const row = await db.getFirst<{ id: string }>(
    `SELECT id FROM ${table} WHERE name_key = ? AND deleted_at IS NULL`,
    [nameKey],
  );
  return row?.id ?? null;
}

/**
 * Executa `write` (INSERT/UPDATE que grava `nameKey`) garantindo nome único:
 * 1. Verifica antes: caminho normal, já devolve o ID existente no DuplicateNameError.
 *    `ownId` = o próprio registro (renomear "calculo" para "Cálculo" não conflita consigo mesmo).
 * 2. Se mesmo assim o índice UNIQUE recusar (outra gravação entrou entre a verificação e a escrita,
 *    ex.: toque duplo em "Salvar" fora de transação), converte no mesmo DuplicateNameError.
 */
export async function writeWithUniqueName<T>(
  db: SqlExecutor,
  target: UniqueNameTarget,
  nameKey: NameKey,
  ownId: string | null,
  write: () => Promise<T>,
): Promise<T> {
  const existingId = await findLiveIdByNameKey(db, target.table, nameKey);
  if (existingId !== null && existingId !== ownId) {
    throw new DuplicateNameError(target.entity, nameKey, existingId);
  }

  try {
    return await write();
  } catch (error) {
    if (!isNameKeyUniqueViolation(error, target.table)) throw error;
    const winnerId = await findLiveIdByNameKey(db, target.table, nameKey);
    if (winnerId === null || winnerId === ownId) throw error;
    throw new DuplicateNameError(target.entity, nameKey, winnerId);
  }
}

/**
 * Reconhece a violação pelo texto do SQLite, presente na mensagem do node:sqlite e do expo-sqlite.
 * Não usa instanceof: erros do node:sqlite vêm de fora do sandbox do Jest.
 */
function isNameKeyUniqueViolation(error: unknown, table: string): boolean {
  const message =
    typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  return message.includes(`UNIQUE constraint failed: ${table}.name_key`);
}
