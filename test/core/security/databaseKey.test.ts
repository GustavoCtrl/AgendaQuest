import {
  DATABASE_KEY_BYTES,
  databaseKeyFromBytes,
  isDatabaseKey,
  sqlCipherKeyPragma,
} from '@/core/security/databaseKey';
import type { DatabaseKey } from '@/core/security/databaseKey';

function bytes(fill: (index: number) => number, length = DATABASE_KEY_BYTES): Uint8Array {
  return Uint8Array.from({ length }, (_, index) => fill(index));
}

describe('databaseKeyFromBytes', () => {
  it('converte 32 bytes em 64 caracteres hex minúsculos, preservando zeros à esquerda', () => {
    const key = databaseKeyFromBytes(bytes((index) => index * 8));

    expect(key).toHaveLength(64);
    expect(key.startsWith('00081018')).toBe(true);
    expect(key.endsWith('f8')).toBe(true);
    expect(isDatabaseKey(key)).toBe(true);
  });

  it('usa todos os 256 bits: bytes diferentes geram chaves diferentes', () => {
    const a = databaseKeyFromBytes(bytes(() => 0xab));
    const b = databaseKeyFromBytes(bytes((index) => (index === 31 ? 0xac : 0xab)));

    expect(a).toBe('ab'.repeat(32));
    expect(a).not.toBe(b);
  });

  it.each([0, 16, 31, 33, 64])('recusa %i bytes', (length) => {
    expect(() => databaseKeyFromBytes(bytes(() => 1, length))).toThrow(RangeError);
  });

  it('recusa um gerador quebrado que devolve só zeros', () => {
    expect(() => databaseKeyFromBytes(new Uint8Array(DATABASE_KEY_BYTES))).toThrow(/only zeros/);
  });
});

describe('isDatabaseKey', () => {
  it.each([
    ['vazio', ''],
    ['curto', 'ab'.repeat(31)],
    ['longo', 'ab'.repeat(33)],
    ['maiúsculas', 'AB'.repeat(32)],
    ['não hex', 'zz'.repeat(32)],
    ['com aspas', `${'ab'.repeat(31)}'"`],
  ])('rejeita valor %s', (_, value) => {
    expect(isDatabaseKey(value)).toBe(false);
  });
});

describe('sqlCipherKeyPragma', () => {
  it('monta o PRAGMA de chave bruta (sem derivação PBKDF2)', () => {
    const key = databaseKeyFromBytes(bytes(() => 0x1f));

    expect(sqlCipherKeyPragma(key)).toBe(`PRAGMA key = "x'${'1f'.repeat(32)}'";`);
  });

  it('revalida a chave antes de interpolar, mesmo com um cast indevido', () => {
    const injected = `${'ab'.repeat(31)}'; DROP TABLE events; --` as DatabaseKey;

    expect(() => sqlCipherKeyPragma(injected)).toThrow(/Invalid database key/);
  });
});
