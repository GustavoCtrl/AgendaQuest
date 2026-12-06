/**
 * Paleta provisória (spec 2: interface limpa, módulos diferenciados por cores suaves/pastéis).
 * Neutros quentes; o pastel de cada módulo fica no registro (src/core/modules/registry.ts). O texto é
 * sempre cinza escuro para manter o contraste.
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

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const radius = { sm: 8, md: 12 } as const;
