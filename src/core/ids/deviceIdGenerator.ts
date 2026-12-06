import * as Crypto from 'expo-crypto';

import { systemClock } from '../time/clock';
import { createUuidV7Generator } from './uuidv7';

/**
 * Gerador de IDs do aparelho. getRandomValues é síncrono e vai direto ao gerador nativo
 * (ao contrário de getRandomBytes, que cai para Math.random em alguns modos de desenvolvimento).
 */
export const deviceIdGenerator = createUuidV7Generator({
  clock: systemClock,
  randomBytes: (length) => Crypto.getRandomValues(new Uint8Array(length)),
});
