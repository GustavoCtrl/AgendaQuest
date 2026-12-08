import type { Migration } from './migration';

/**
 * Schema v4 (Passo 9b). IMUTÁVEL após publicado.
 *
 * "Este e os próximos" termina a série antiga e começa outra a partir da repetição editada. Se
 * essa repetição caiu num mês curto (série do dia 31 em 28 de fev.), a nova série precisa
 * lembrar o dia do mês original: month_day. NULL = dia do mês do primeiro início (como na v3).
 */
export const migration0004EventSeriesMonthDay: Migration = {
  version: 4,
  name: 'event_series_month_day',
  sql: `
ALTER TABLE event_series ADD COLUMN month_day INTEGER
  CHECK (month_day IS NULL OR (frequency = 'monthly' AND month_day BETWEEN 1 AND 31));
`,
};
