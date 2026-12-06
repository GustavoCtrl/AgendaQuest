import type { Brand } from '../types/brand';

/** Chave de 256 bits do SQLCipher, em hexadecimal minúsculo (64 caracteres). */
export type DatabaseKey = Brand<string, 'DatabaseKey'>;

export const DATABASE_KEY_BYTES = 32;

const DATABASE_KEY_PATTERN = /^[0-9a-f]{64}$/;

export function isDatabaseKey(value: string): value is DatabaseKey {
  return DATABASE_KEY_PATTERN.test(value);
}

/** Converte bytes de um gerador criptográfico na chave. Recusa tamanho errado e gerador quebrado (só zeros). */
export function databaseKeyFromBytes(bytes: Uint8Array): DatabaseKey {
  if (bytes.length !== DATABASE_KEY_BYTES) {
    throw new RangeError(
      `Database key needs ${DATABASE_KEY_BYTES} random bytes, got ${bytes.length}.`,
    );
  }
  if (bytes.every((byte) => byte === 0)) {
    throw new Error('Random generator returned only zeros; refusing to create a database key.');
  }
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex as DatabaseKey;
}

/**
 * PRAGMA com chave bruta (raw key). Como a chave já tem 256 bits aleatórios, o SQLCipher dispensa a
 * derivação PBKDF2 e o banco abre sem atraso. Seguro contra injeção: a chave é validada como hex.
 */
export function sqlCipherKeyPragma(key: DatabaseKey): string {
  if (!isDatabaseKey(key)) throw new Error('Invalid database key format.');
  return `PRAGMA key = "x'${key}'";`;
}
