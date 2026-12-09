import { NativeTabs } from 'expo-router/native-tabs';

import { colors } from '@/components/theme';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/**
 * Abas da spec (2 e 6.4): Agenda (Tela 1) e Evolução/Personagem (Tela 3).
 * O Modo Foco (Tela 2, event/[id]) e as configurações (settings/) ficam fora das abas, na pilha raiz.
 * Ícones `md` (Material Symbols) exigem o pacote expo-symbols no Android.
 */
export default function TabsLayout() {
  return (
    <NativeTabs tintColor={colors.primary} backgroundColor={colors.surface}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon md="calendar_month" />
        <NativeTabs.Trigger.Label>Agenda</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="evolution">
        <NativeTabs.Trigger.Icon md="insights" />
        <NativeTabs.Trigger.Label>Evolução</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
