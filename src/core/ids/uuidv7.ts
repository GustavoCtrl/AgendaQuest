import type { Clock } from '../time/clock';
import type { EpochMs } from '../types/primitives';

/**
 * UUIDv7 (RFC 9562, seção 5.7), gerado no app para todas as PKs TEXT.
 *
 *   unix_ts_ms (48) | ver=7 (4) | rand_a (12) | var=10 (2) | rand_b (62)
 *
 * O prefixo de tempo faz os IDs crescerem com o tempo: inserções vão para o fim do índice da PK
 * (sem reordenar páginas) e não colidem ao restaurar backups de outro aparelho.
 *
 * Monotonicidade (RFC 9562, 6.2, método 2): os 74 bits de rand_a + rand_b formam um contador.
 * - Milissegundo novo → contador sorteado de novo.
 * - Mesmo milissegundo OU relógio voltou → mantém o último ms e soma 1 ao contador.
 * - Contador esgotado (só se o sorteio cair no topo) → avança 1 ms e sorteia de novo.
 * Resultado: cada ID é estritamente maior que o anterior, na comparação de texto (= BINARY do SQLite).
 * IDs não são segredo: dentro do mesmo ms o próximo é previsível, e isso não importa aqui.
 */

export type RandomBytes = (length: number) => Uint8Array;

export interface IdGenerator {
  /** Uso: `ids.newId<EventId>()`. */
  newId<Id extends string = string>(): Id;
}

export interface UuidV7Dependencies {
  readonly clock: Clock;
  /** Gerador criptográfico (expo-crypto no app, node:crypto nos testes). */
  readonly randomBytes: RandomBytes;
}

const MAX_TIMESTAMP_MS = 2 ** 48 - 1;
/** 74 bits aleatórios cabem em 10 bytes (sobram 6 bits, descartados). */
const SEED_BYTES = 10;
const RAND_A_MAX = 0x0fff; // 12 bits
const RAND_B_HIGH_MAX = 0x3fffffff; // 30 bits superiores de rand_b
const RAND_B_LOW_MAX = 0xffffffff; // 32 bits inferiores de rand_b

const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const HEX_BYTE = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'));

export function createUuidV7Generator({ clock, randomBytes }: UuidV7Dependencies): IdGenerator {
  let lastMs = -1;
  let randA = 0;
  let randBHigh = 0;
  let randBLow = 0;

  function reseed(): void {
    const bytes = randomBytes(SEED_BYTES);
    if (bytes.length !== SEED_BYTES) {
      throw new RangeError(`UUIDv7 needs ${SEED_BYTES} random bytes, got ${bytes.length}.`);
    }
    const [b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, b7 = 0, b8 = 0, b9 = 0] = bytes;
    randA = ((b0 << 8) | b1) & RAND_A_MAX;
    randBHigh = ((b2 & 0x3f) << 24) | (b3 << 16) | (b4 << 8) | b5;
    randBLow = ((b6 << 24) | (b7 << 16) | (b8 << 8) | b9) >>> 0;
  }

  /** Soma 1 ao contador de 74 bits. Retorna false se ele estourar. */
  function increment(): boolean {
    if (randBLow < RAND_B_LOW_MAX) {
      randBLow += 1;
      return true;
    }
    randBLow = 0;
    if (randBHigh < RAND_B_HIGH_MAX) {
      randBHigh += 1;
      return true;
    }
    randBHigh = 0;
    if (randA < RAND_A_MAX) {
      randA += 1;
      return true;
    }
    return false;
  }

  function advanceMs(): void {
    if (lastMs >= MAX_TIMESTAMP_MS) {
      throw new RangeError('UUIDv7 timestamp overflow.');
    }
    lastMs += 1;
    reseed();
  }

  return {
    newId<Id extends string = string>(): Id {
      const now = clock.now();
      if (!Number.isSafeInteger(now) || now < 0 || now > MAX_TIMESTAMP_MS) {
        throw new RangeError(`Clock returned an invalid timestamp: ${now}`);
      }
      if (now > lastMs) {
        lastMs = now;
        reseed();
      } else if (!increment()) {
        advanceMs();
      }
      return formatUuidV7(lastMs, randA, randBHigh, randBLow) as Id;
    },
  };
}

function formatUuidV7(ms: number, randA: number, randBHigh: number, randBLow: number): string {
  const bytes = new Uint8Array(16);
  // 48 bits não cabem nos operadores bit a bit (32 bits): extrai os bytes por divisão.
  let rest = ms;
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  bytes[6] = 0x70 | (randA >>> 8); // versão 7
  bytes[7] = randA & 0xff;
  bytes[8] = 0x80 | (randBHigh >>> 24); // variante 10 (RFC 9562)
  bytes[9] = (randBHigh >>> 16) & 0xff;
  bytes[10] = (randBHigh >>> 8) & 0xff;
  bytes[11] = randBHigh & 0xff;
  bytes[12] = randBLow >>> 24;
  bytes[13] = (randBLow >>> 16) & 0xff;
  bytes[14] = (randBLow >>> 8) & 0xff;
  bytes[15] = randBLow & 0xff;

  let hex = '';
  for (const byte of bytes) hex += HEX_BYTE[byte];
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Formato canônico em minúsculas, versão 7, variante RFC 9562. */
export function isUuidV7(value: string): boolean {
  return UUID_V7_PATTERN.test(value);
}

/** Instante embutido no ID (útil para depuração e testes). */
export function uuidV7Timestamp(id: string): EpochMs {
  if (!isUuidV7(id)) throw new RangeError(`Not a UUIDv7: "${id}"`);
  return parseInt(id.slice(0, 8) + id.slice(9, 13), 16);
}
