import type { SqlExecutor } from '../database/driver';
import type { RepositoryDependencies } from '../database/repository';
import { DataIntegrityError } from '../errors';
import { parseAvatarConfig, serializeAvatarConfig } from './avatarCatalog';
import type { AvatarConfig, CharacterStats } from './types';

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
