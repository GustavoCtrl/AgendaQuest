import { randomBytes as nodeRandomBytes } from 'node:crypto';

import type { EventId } from '@/core/agenda/types';
import type { RandomBytes } from '@/core/ids/uuidv7';
import { createUuidV7Generator, isUuidV7, uuidV7Timestamp } from '@/core/ids/uuidv7';

import { createManualClock } from '../../support/manualClock';
import { openTestDatabase } from '../../support/nodeSqlite';

/** Sempre devolve os mesmos bytes e conta as chamadas. */
function fixedRandom(bytes: readonly number[]): RandomBytes & { calls: number } {
  const source = Object.assign(
    (length: number) => {
      source.calls += 1;
      return Uint8Array.from(bytes.slice(0, length));
    },
    { calls: 0 },
  );
  return source;
}

const nodeRandom: RandomBytes = (length) => new Uint8Array(nodeRandomBytes(length));

/** Bytes que reproduzem rand_a = 0xCC3 e rand_b = 0x18C4DC0C0C07398F do exemplo da RFC 9562. */
const RFC_SEED = [0x0c, 0xc3, 0x18, 0xc4, 0xdc, 0x0c, 0x0c, 0x07, 0x39, 0x8f];
const RFC_TIMESTAMP = 0x017f22e279b0;

describe('UUIDv7', () => {
  it('reproduz o vetor de teste da RFC 9562 (apêndice A.6)', () => {
    const ids = createUuidV7Generator({
      clock: createManualClock(RFC_TIMESTAMP),
      randomBytes: fixedRandom(RFC_SEED),
    });
    const id = ids.newId();
    expect(id).toBe('017f22e2-79b0-7cc3-98c4-dc0c0c07398f');
    expect(isUuidV7(id)).toBe(true);
    expect(uuidV7Timestamp(id)).toBe(RFC_TIMESTAMP);
  });

  it('no mesmo milissegundo soma 1 ao contador, sem sortear de novo', () => {
    const random = fixedRandom(RFC_SEED);
    const ids = createUuidV7Generator({ clock: createManualClock(RFC_TIMESTAMP), randomBytes: random });
    expect([ids.newId(), ids.newId(), ids.newId()]).toEqual([
      '017f22e2-79b0-7cc3-98c4-dc0c0c07398f',
      '017f22e2-79b0-7cc3-98c4-dc0c0c073990',
      '017f22e2-79b0-7cc3-98c4-dc0c0c073991',
    ]);
    expect(random.calls).toBe(1);
  });

  it('sorteia de novo a cada milissegundo novo', () => {
    const random = fixedRandom(RFC_SEED);
    const clock = createManualClock(RFC_TIMESTAMP);
    const ids = createUuidV7Generator({ clock, randomBytes: random });
    ids.newId();
    clock.advance(1);
    const next = ids.newId();
    expect(random.calls).toBe(2);
    expect(uuidV7Timestamp(next)).toBe(RFC_TIMESTAMP + 1);
  });

  it('relógio voltando no tempo: mantém o último ms e continua crescente', () => {
    const clock = createManualClock(RFC_TIMESTAMP);
    const ids = createUuidV7Generator({ clock, randomBytes: nodeRandom });
    const first = ids.newId();
    clock.advance(-60 * 60 * 1000); // ajuste de NTP / fuso para trás
    const second = ids.newId();
    expect(second > first).toBe(true);
    expect(uuidV7Timestamp(second)).toBe(RFC_TIMESTAMP);
  });

  it('contador esgotado: avança 1 ms e sorteia de novo', () => {
    const random = fixedRandom(new Array<number>(10).fill(0xff));
    const ids = createUuidV7Generator({ clock: createManualClock(RFC_TIMESTAMP), randomBytes: random });
    const first = ids.newId();
    expect(first).toBe('017f22e2-79b0-7fff-bfff-ffffffffffff');
    const second = ids.newId();
    expect(uuidV7Timestamp(second)).toBe(RFC_TIMESTAMP + 1);
    expect(second > first).toBe(true);
    expect(random.calls).toBe(2);
  });

  it('10 mil IDs com relógio irregular: todos únicos, válidos e já em ordem', () => {
    const clock = createManualClock(RFC_TIMESTAMP);
    const ids = createUuidV7Generator({ clock, randomBytes: nodeRandom });
    const generated: string[] = [];
    for (let index = 0; index < 10_000; index += 1) {
      // Mistura: mesmo ms, ms seguinte e saltos para trás.
      if (index % 7 === 0) clock.advance(1);
      if (index % 997 === 0) clock.advance(-5_000);
      generated.push(ids.newId());
    }
    expect(new Set(generated).size).toBe(generated.length);
    expect(generated.every(isUuidV7)).toBe(true);
    expect([...generated].sort()).toEqual(generated);
  });

  it('ORDER BY id no SQLite devolve a ordem de geração (comparação BINARY)', async () => {
    const { db, close } = openTestDatabase();
    try {
      const clock = createManualClock(RFC_TIMESTAMP);
      const ids = createUuidV7Generator({ clock, randomBytes: nodeRandom });
      const generated: string[] = [];
      for (let index = 0; index < 200; index += 1) {
        if (index % 3 === 0) clock.advance(1);
        generated.push(ids.newId());
      }
      await db.exec('CREATE TABLE t (id TEXT PRIMARY KEY NOT NULL)');
      // Insere em ordem embaralhada para o teste não passar por acaso.
      for (const id of [...generated].reverse()) await db.run('INSERT INTO t (id) VALUES (?)', [id]);
      const rows = await db.getAll<{ id: string }>('SELECT id FROM t ORDER BY id');
      expect(rows.map((row) => row.id)).toEqual(generated);
    } finally {
      close();
    }
  });

  it('newId<T>() devolve o tipo nominal pedido', () => {
    const ids = createUuidV7Generator({ clock: createManualClock(), randomBytes: nodeRandom });
    const id: EventId = ids.newId<EventId>();
    expect(isUuidV7(id)).toBe(true);
  });

  it.each([Number.NaN, -1, 1.5, 2 ** 48])('recusa relógio inválido: %p', (value) => {
    const ids = createUuidV7Generator({ clock: createManualClock(value), randomBytes: nodeRandom });
    expect(() => ids.newId()).toThrow(RangeError);
  });

  it('recusa gerador aleatório que devolve tamanho errado', () => {
    const ids = createUuidV7Generator({
      clock: createManualClock(),
      randomBytes: () => new Uint8Array(4),
    });
    expect(() => ids.newId()).toThrow(RangeError);
  });

  it.each([
    '017F22E2-79B0-7CC3-98C4-DC0C0C07398F', // maiúsculas
    '017f22e2-79b0-4cc3-98c4-dc0c0c07398f', // versão 4
    '017f22e2-79b0-7cc3-c8c4-dc0c0c07398f', // variante errada
    '017f22e279b07cc398c4dc0c0c07398f', // sem hífens
  ])('isUuidV7 rejeita %s', (value) => {
    expect(isUuidV7(value)).toBe(false);
    expect(() => uuidV7Timestamp(value)).toThrow(RangeError);
  });
});
