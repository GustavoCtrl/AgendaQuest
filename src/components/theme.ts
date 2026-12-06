import type { ModuleType } from '@/core/agenda/types';

/**
 * Paleta provisória (spec 2: interface limpa, módulos diferenciados por cores suaves/pastéis).
 * Neutros quentes + um pastel por módulo; o texto sempre em cinza escuro para manter o contraste.
 */
export const colors = {
  background: '#FFFFFF',
  surface: '#F7F6F3',
  border: '#E7E5E0',
  text: '#1F2937',
  textMuted: '#6B7280',
  primary: '#1F2937',
  onPrimary: '#FFFFFF',
  danger: '#B91C1C',
  success: '#15803D',
} as const;

export interface ModuleAppearance {
  readonly label: string;
  /** Fundo pastel do cartão do evento. */
  readonly background: string;
  /** Faixa lateral e detalhes (mais saturado que o fundo). */
  readonly accent: string;
}

export const MODULE_APPEARANCE: Readonly<Record<ModuleType, ModuleAppearance>> = {
  general: { label: 'Geral', background: '#E8EEF6', accent: '#7A93B8' },
  health: { label: 'Saúde', background: '#E3F2E6', accent: '#6FA67A' },
  study: { label: 'Estudo', background: '#EEE8F7', accent: '#9B87C2' },
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const radius = { sm: 8, md: 12 } as const;
