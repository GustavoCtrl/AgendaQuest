import type { Migration } from './migration';

/**
 * Schema v6 (medidas corporais, Parte A). IMUTÁVEL após publicado.
 *
 * "Mensal" ganha intervalo: a cada 2, 3, 6 ou 12 meses (bimestral, trimestral, semestral, anual).
 * NULL = todo mês (como na v5).
 */
export const migration0006EventSeriesMonthInterval: Migration = {
  version: 6,
  name: 'event_series_month_interval',
  sql: `
ALTER TABLE event_series ADD COLUMN month_interval INTEGER
  CHECK (month_interval IS NULL OR (frequency = 'monthly' AND month_interval BETWEEN 2 AND 12));
`,
};
