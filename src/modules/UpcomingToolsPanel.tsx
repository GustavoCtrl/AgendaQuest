import { StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/components/theme';

import type { FocusPanelProps } from '@/core/modules/types';
import { moduleDefinition } from '@/core/modules/registry';

/** Lugar provisório das ferramentas de um módulo que ainda não as tem (Saúde e Estudo). */
export function UpcomingToolsPanel({ event }: FocusPanelProps) {
  const { label } = moduleDefinition(event.moduleType);
  return (
    <View style={styles.box}>
      <Text style={styles.text}>As ferramentas de {label} chegam numa próxima versão.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  text: {
    fontSize: 14,
    textAlign: 'center',
    color: colors.textMuted,
  },
});
