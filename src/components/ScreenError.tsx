import type { ErrorBoundaryProps } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, spacing } from './theme';

/**
 * Tela de erro inesperado ao desenhar uma tela (ErrorBoundary do Expo Router). Cada rota exporta
 * este componente como `ErrorBoundary`: o cabeçalho e o botão de voltar continuam na tela. A raiz
 * também, como último recurso. Não mostra dados da pessoa; o detalhe técnico só em
 * desenvolvimento.
 */
export function ScreenError({ error, retry }: ErrorBoundaryProps) {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          Algo deu errado nesta tela
        </Text>
        <Text style={styles.body}>
          Seus dados continuam salvos. Tente de novo; se o erro voltar, saia da tela e abra outra
          vez.
        </Text>
        {__DEV__ ? (
          <Text style={styles.detail} selectable>
            {error.name}: {error.message}
          </Text>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>Tentar de novo</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  content: {
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: colors.text,
  },
  body: {
    fontSize: 16,
    lineHeight: 23,
    color: colors.text,
  },
  detail: {
    fontSize: 12,
    color: colors.textMuted,
    fontFamily: 'monospace',
  },
  button: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  pressed: {
    opacity: 0.7,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onPrimary,
  },
});
