import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/components/theme';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

/**
 * Tela 3 — Evolução, Personagem e Configurações (spec 2). Personagem, atributos e gráficos
 * são da Fase 2; por enquanto a tela dá acesso às configurações.
 */
export default function EvolutionScreen() {
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Evolução
        </Text>
      </View>
      <View style={styles.content}>
        <Text style={styles.body}>
          Seu personagem, os atributos e os gráficos de progresso aparecem aqui a partir da Fase 2.
        </Text>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          onPress={() => router.push('/settings')}
        >
          <Text style={styles.rowText}>Configurações</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.text,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textMuted,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowText: {
    fontSize: 16,
    color: colors.text,
  },
  chevron: {
    fontSize: 22,
    color: colors.textMuted,
  },
});
