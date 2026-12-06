import { Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { colors, radius, spacing } from '@/components/theme';
import type { WeekStart } from '@/core/agenda/calendar';
import { useDatabase } from '@/core/database/DatabaseProvider';
import type { DiagnosticCheck } from '@/core/database/diagnostics';
import { runDiagnostics } from '@/core/database/diagnostics';
import { useAppSetting } from '@/core/settings/useAppSetting';

const WEEK_START_OPTIONS: readonly { readonly value: WeekStart; readonly label: string }[] = [
  { value: 0, label: 'Domingo' },
  { value: 1, label: 'Segunda' },
];

/** Configurações (spec 6.4: settings/). Backup e IA entram nas Fases 3. */
export default function SettingsScreen() {
  const weekStartsOn = useAppSetting('agenda.weekStartsOn');
  const current = weekStartsOn.state.status === 'ready' ? weekStartsOn.state.value : null;

  function choose(value: WeekStart) {
    weekStartsOn.set(value).catch(() => {
      Alert.alert('Não foi possível salvar', 'Tente novamente.');
    });
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: 'Configurações' }} />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Text style={styles.sectionTitle}>Agenda</Text>
        <View style={styles.card}>
          <Text style={styles.label}>Início da semana</Text>
          <View style={styles.segmented} accessibilityRole="radiogroup">
            {WEEK_START_OPTIONS.map((option) => {
              const selected = option.value === current;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected, disabled: current === null }}
                  disabled={current === null}
                  style={[styles.segment, selected && styles.segmentSelected]}
                  onPress={() => choose(option.value)}
                >
                  <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {__DEV__ ? <DiagnosticsSection /> : null}
      </ScrollView>
    </>
  );
}

/** Só em desenvolvimento: confirma no aparelho o que os testes em Node não conseguem. */
function DiagnosticsSection() {
  const db = useDatabase();
  const [checks, setChecks] = useState<readonly DiagnosticCheck[] | null>(null);

  // Só atualiza o estado quando o diagnóstico termina (setState síncrono em efeito é proibido).
  const execute = useCallback(() => {
    runDiagnostics(db).then(setChecks, (error: unknown) =>
      setChecks([{ label: 'Diagnóstico', ok: false, detail: String(error) }]),
    );
  }, [db]);

  useEffect(execute, [execute]);

  function run() {
    setChecks(null);
    execute();
  }

  return (
    <>
      <Text style={styles.sectionTitle}>Diagnóstico (desenvolvimento)</Text>
      <View style={styles.card}>
        {checks === null ? (
          <Text style={styles.detail}>Executando…</Text>
        ) : (
          checks.map((check) => (
            <View key={check.label} style={styles.check}>
              <Text
                style={[styles.checkMark, { color: check.ok ? colors.success : colors.danger }]}
              >
                {check.ok ? '✓' : '✗'}
              </Text>
              <View style={styles.checkBody}>
                <Text style={styles.label}>{check.label}</Text>
                <Text style={styles.detail} selectable>
                  {check.detail}
                </Text>
              </View>
            </View>
          ))
        )}
        <Pressable accessibilityRole="button" style={styles.secondaryButton} onPress={run}>
          <Text style={styles.secondaryButtonText}>Rodar novamente</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  sectionTitle: {
    marginTop: spacing.md,
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
    textTransform: 'uppercase',
  },
  card: {
    padding: spacing.lg,
    gap: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  label: {
    fontSize: 16,
    color: colors.text,
  },
  segmented: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  segmentSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  segmentText: {
    fontSize: 15,
    color: colors.text,
  },
  segmentTextSelected: {
    color: colors.onPrimary,
    fontWeight: '600',
  },
  check: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  checkMark: {
    fontSize: 18,
    fontWeight: '700',
    width: 18,
  },
  checkBody: {
    flex: 1,
    gap: 2,
  },
  detail: {
    fontSize: 12,
    color: colors.textMuted,
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryButtonText: {
    fontSize: 15,
    color: colors.text,
  },
});
