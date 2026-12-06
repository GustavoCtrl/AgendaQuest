import type { MaterialColors } from '@expo/ui/jetpack-compose';

import { colors } from '../theme';

/**
 * Tema dos diálogos nativos do @expo/ui (Material 3).
 *
 * Sem isto o <Host> segue o tema do APARELHO (modo escuro) e a paleta do papel de parede
 * (Material You, Android 12+), enquanto o app é sempre claro (app.json: userInterfaceStyle light).
 * No teste da 5b o diálogo abriu escuro, com o destaque cinza-escuro do app quase invisível.
 * Forçamos o esquema claro e trocamos os papéis usados pelos seletores pela paleta neutra do app.
 */
export const PICKER_COLOR_SCHEME = 'light' as const;

/** '#RRGGBB' → '#RRGGBBFF' (formato dos papéis do Material no @expo/ui). */
function opaque<const Hex extends `#${string}`>(hex: Hex): `${Hex}FF` {
  return `${hex}FF`;
}

const pastel = '#E8EEF6'; // mesmo tom do módulo Geral
const dial = '#F1F0ED';

export const PICKER_COLOR_OVERRIDES: Partial<MaterialColors> = {
  // Destaques: dia escolhido, ponteiro do relógio, botões OK/Cancelar.
  primary: opaque(colors.primary),
  onPrimary: opaque(colors.onPrimary),
  // Hora/minuto selecionados no TimePicker.
  primaryContainer: opaque(pastel),
  onPrimaryContainer: opaque(colors.text),
  secondaryContainer: opaque(pastel),
  onSecondaryContainer: opaque(colors.text),
  // Fundo do diálogo (o Material 3 usa surfaceContainerHigh) e o texto sobre ele.
  surface: opaque(colors.background),
  surfaceContainer: opaque(colors.background),
  surfaceContainerLow: opaque(colors.background),
  surfaceContainerHigh: opaque(colors.background),
  // Mostrador do relógio e segmentos não selecionados.
  surfaceContainerHighest: opaque(dial),
  // Sem a película colorida da elevação sobre o branco.
  surfaceTint: '#00000000',
  onSurface: opaque(colors.text),
  // Letras dos dias da semana, "Selecionar data", setas: mais escuro que textMuted (≈10:1 no branco).
  onSurfaceVariant: '#374151FF',
  outline: opaque(colors.textMuted),
  outlineVariant: opaque(colors.border),
};
