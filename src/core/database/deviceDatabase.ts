import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SQLite from 'expo-sqlite';

import { DATABASE_KEY_BYTES, databaseKeyFromBytes } from '../security/databaseKey';
import { expoSecretStore } from '../security/expoSecretStore';
import type { RunResult, SqlDatabase, SqlExecutor, SqlParams, SqlValue } from './driver';
import { MIGRATIONS } from './migrations';
import type { DatabasePlatform } from './openAppDatabase';
import { createDatabaseSession, openEphemeralDatabase } from './openAppDatabase';

export const DATABASE_FILE_NAME = 'agendaquest.db';

/** Banco descartável do teste de desempenho (Passo 10c). Nunca o banco do usuário. */
export const SCRATCH_DATABASE_FILE_NAME = 'agendaquest-perf.db';

/** O SQLite em modo WAL mantém dois arquivos auxiliares que precisam acompanhar o principal. */
const DATABASE_FILE_SUFFIXES = ['', '-wal', '-shm'] as const;

function databaseFile(name: string): File {
  // defaultDatabaseDirectory é um caminho absoluto; o File do expo-file-system espera uma URI file://.
  const directory: string = SQLite.defaultDatabaseDirectory;
  return new File(`file://${directory}`, name);
}

function isPositional(params: SqlParams): params is readonly SqlValue[] {
  return Array.isArray(params);
}

function toBindParams(params: SqlParams | undefined): SQLite.SQLiteBindParams {
  if (params === undefined) return [];
  return isPositional(params) ? [...params] : { ...params };
}

/** Primitivas cruas sobre a conexão do expo-sqlite. Fila e transações: createSqlDatabase. */
function expoSqliteExecutor(database: SQLite.SQLiteDatabase): SqlExecutor {
  return {
    exec(sql: string): Promise<void> {
      return database.execAsync(sql);
    },
    async run(sql: string, params?: SqlParams): Promise<RunResult> {
      const result = await database.runAsync(sql, toBindParams(params));
      return { changes: result.changes, lastInsertRowId: result.lastInsertRowId };
    },
    getAll<Row>(sql: string, params?: SqlParams): Promise<Row[]> {
      return database.getAllAsync<Row>(sql, toBindParams(params));
    },
    getFirst<Row>(sql: string, params?: SqlParams): Promise<Row | null> {
      return database.getFirstAsync<Row>(sql, toBindParams(params));
    },
  };
}

const devicePlatform: DatabasePlatform = {
  async databaseExists() {
    return databaseFile(DATABASE_FILE_NAME).exists;
  },
  async openConnection() {
    const database = await SQLite.openDatabaseAsync(DATABASE_FILE_NAME);
    return { executor: expoSqliteExecutor(database), close: () => database.closeAsync() };
  },
  async quarantineDatabase(suffix) {
    const quarantinedName = `${DATABASE_FILE_NAME}.${suffix}`;
    for (const fileSuffix of DATABASE_FILE_SUFFIXES) {
      const file = databaseFile(`${DATABASE_FILE_NAME}${fileSuffix}`);
      if (file.exists) file.rename(`${quarantinedName}${fileSuffix}`);
    }
    return quarantinedName;
  },
};

/** Sessão única do banco do aparelho, usada pelo DatabaseProvider na raiz do app. */
export const deviceDatabaseSession = createDatabaseSession({
  platform: devicePlatform,
  secrets: expoSecretStore,
  // Versão assíncrona: vai direto ao gerador nativo. A síncrona cai para Math.random em alguns modos de dev.
  randomBytes: (length) => Crypto.getRandomBytesAsync(length),
  migrations: MIGRATIONS,
  verifyChecksums: __DEV__,
});

function deleteScratchFiles(): void {
  for (const fileSuffix of DATABASE_FILE_SUFFIXES) {
    const file = databaseFile(`${SCRATCH_DATABASE_FILE_NAME}${fileSuffix}`);
    if (file.exists) file.delete();
  }
}

/**
 * Abre um banco descartável, criptografado com uma chave aleatória que não é guardada, ao lado do
 * banco do app (que não é tocado). Apaga a sobra de um teste interrompido antes de criar.
 * `close` fecha e apaga o arquivo.
 */
export async function openScratchDatabase(): Promise<{
  readonly db: SqlDatabase;
  close(): Promise<void>;
}> {
  deleteScratchFiles();
  const key = databaseKeyFromBytes(await Crypto.getRandomBytesAsync(DATABASE_KEY_BYTES));
  const database = await SQLite.openDatabaseAsync(SCRATCH_DATABASE_FILE_NAME);
  const close = async () => {
    await database.closeAsync();
    deleteScratchFiles();
  };
  try {
    const executor = expoSqliteExecutor(database);
    const db = await openEphemeralDatabase({ executor, close }, key, MIGRATIONS);
    return { db, close };
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
}
