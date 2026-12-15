import type { TimeWindow } from '../agenda/types';
import type { SqlExecutor } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import { DataIntegrityError } from '../errors';
import type { EpochMs } from '../types/primitives';
import { parseAvatarConfig, serializeAvatarConfig } from './avatarCatalog';
import type { BodyReading } from './avatarMeasurements';
import type { CharacterCondition } from './characterCondition';
import { characterCondition, rhythmFocus, rhythmWindow } from './characterCondition';
import type { Attribute, AttributeXp, AvatarConfig, CharacterStats } from './types';

interface CharacterRow {
  readonly strength_xp: number;
  readonly intellect_xp: number;
  readonly discipline_xp: number;
  readonly avatar_config: string | null;
  readonly updated_at: number;
}

/** O personagem numa consulta só: XP de cada atributo (cache) e avatar. */
export async function readCharacterStats(db: SqlExecutor): Promise<CharacterStats> {
  const row = await db.getFirst<CharacterRow>(
    `SELECT strength_xp, intellect_xp, discipline_xp, avatar_config, updated_at
     FROM character_stats WHERE id = 1`,
  );
  if (row === null) throw new DataIntegrityError('character_stats', '1', 'missing row');
  return {
    xp: { strength: row.strength_xp, intellect: row.intellect_xp, discipline: row.discipline_xp },
    avatar: parseAvatarConfig(row.avatar_config),
    updatedAt: row.updated_at,
  };
}

/**
 * Peso e cintura mais recentes, para o "Refletir minhas medidas" do avatar (Passo 14c). Mesma
 * data das telas de Medidas: o início do evento de acompanhamento (ou a data da medida avulsa).
 * Os nomes das medidas são os de BODY_METRICS (módulo de Saúde).
 */
export async function readBodyReading(db: SqlExecutor): Promise<BodyReading> {
  const rows = await db.getAll<{ metric: string; value: number }>(
    `SELECT metric, value FROM (
       SELECT m.metric, m.value,
         row_number() OVER (
           PARTITION BY m.metric
           ORDER BY COALESCE(e.start_at, m.measured_at) DESC, m.measured_at DESC
         ) AS position
       FROM body_measurements m LEFT JOIN events e ON e.id = m.event_id
       WHERE m.deleted_at IS NULL AND (m.event_id IS NULL OR e.deleted_at IS NULL)
         AND m.metric IN ('weight_kg', 'waist_cm')
     )
     WHERE position = 1`,
  );
  const latest = (metric: string) => rows.find((row) => row.metric === metric)?.value ?? null;
  return { weightKg: latest('weight_kg'), waistCm: latest('waist_cm') };
}

/**
 * Quando houve algo concluído em [start, end), mais a última conclusão antes de `start` (para saber
 * há quantos dias o personagem está parado, por mais antigo que seja). Pular não conta, e reabrir
 * ou excluir o evento tira a conclusão dele daqui.
 */
export async function readCompletions(
  db: SqlExecutor,
  { start, end }: TimeWindow,
): Promise<readonly EpochMs[]> {
  const rows = await db.getAll<{ completed_at: number }>(
    `SELECT completed_at FROM events
     WHERE deleted_at IS NULL AND status = 'completed' AND completed_at >= ? AND completed_at < ?
     UNION ALL
     SELECT completed_at FROM (
       SELECT completed_at FROM events
       WHERE deleted_at IS NULL AND status = 'completed' AND completed_at < ?
       ORDER BY completed_at DESC LIMIT 1
     )`,
    [start, end, start],
  );
  return rows.map((row) => row.completed_at);
}

/** XP de cada atributo ganho em [start, end). */
export async function readXpEarned(
  db: SqlExecutor,
  { start, end }: TimeWindow,
): Promise<AttributeXp> {
  const rows = await db.getAll<{ attribute: string; total: number }>(
    `SELECT attribute, sum(amount) AS total FROM xp_ledger
     WHERE earned_at >= ? AND earned_at < ? GROUP BY attribute`,
    [start, end],
  );
  const of = (attribute: Attribute) => rows.find((row) => row.attribute === attribute)?.total ?? 0;
  return { strength: of('strength'), intellect: of('intellect'), discipline: of('discipline') };
}

/**
 * O estado do personagem agora (characterCondition.ts). O XP da semana só é lido quando há ritmo:
 * é ele que diz o foco.
 */
export async function readCharacterCondition(
  db: SqlExecutor,
  now: EpochMs,
): Promise<CharacterCondition> {
  const window = rhythmWindow(now);
  const completions = await readCompletions(db, window);
  const condition = characterCondition({ completions, now });
  if (condition.id !== 'rhythm') return condition;
  return { ...condition, focus: rhythmFocus(await readXpEarned(db, window)) };
}

export interface CharacterRepository {
  read(): Promise<CharacterStats>;
  /** Grava o avatar (só peças e cores do catálogo; o resto volta ao padrão). */
  saveAvatar(config: AvatarConfig): Promise<AvatarConfig>;
}

export function createCharacterRepository({
  db,
  clock,
}: RepositoryDependencies): CharacterRepository {
  return {
    read: () => readCharacterStats(db),
    async saveAvatar(config) {
      const json = serializeAvatarConfig(config);
      await db.run('UPDATE character_stats SET avatar_config = ?, updated_at = ? WHERE id = 1', [
        json,
        clock.now(),
      ]);
      return parseAvatarConfig(json) ?? config;
    },
  };
}
