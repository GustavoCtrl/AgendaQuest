import type { Brand } from './brand';

/** Instante absoluto em milissegundos desde a época Unix (UTC). Todas as colunas `*_at`. */
export type EpochMs = number;

/**
 * Data civil local 'YYYY-MM-DD', sem fuso. Usada quando o conceito é "o dia do usuário"
 * (check-in diário, períodos de rollup), e não um instante.
 */
export type LocalDate = Brand<string, 'LocalDate'>;

/** Cor hexadecimal, ex.: '#F2C6B4'. */
export type HexColor = `#${string}`;

export interface Timestamps {
  readonly createdAt: EpochMs;
  readonly updatedAt: EpochMs;
}

/** Exclusão lógica: o fluxo normal do app nunca apaga registros fisicamente. */
export interface SoftDeletable {
  readonly deletedAt: EpochMs | null;
}

const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLocalDate(value: string): value is LocalDate {
  const match = LOCAL_DATE_PATTERN.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Date.UTC normaliza datas inválidas (2025-02-30 → 2025-03-02): se o round-trip mudar, é inválida.
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function parseLocalDate(value: string): LocalDate {
  if (!isLocalDate(value)) {
    throw new RangeError(`Invalid LocalDate "${value}" (expected YYYY-MM-DD)`);
  }
  return value;
}

/** Data civil de `date` no fuso horário atual do dispositivo. */
export function toLocalDate(date: Date): LocalDate {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}` as LocalDate;
}
