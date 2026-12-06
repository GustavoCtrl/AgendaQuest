import { randomBytes } from 'node:crypto';

import type { IdGenerator, RandomBytes } from '@/core/ids/uuidv7';
import { createUuidV7Generator } from '@/core/ids/uuidv7';
import type { Clock } from '@/core/time/clock';

/** Fonte aleatória criptográfica do Node, no formato que o gerador espera. */
export const nodeRandomBytes: RandomBytes = (length) => new Uint8Array(randomBytes(length));

/** UUIDv7 real, com o relógio do teste. */
export function createTestIdGenerator(clock: Clock): IdGenerator {
  return createUuidV7Generator({ clock, randomBytes: nodeRandomBytes });
}
