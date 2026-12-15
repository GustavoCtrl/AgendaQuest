import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { authFailureMessage, NO_DEVICE_LOCK_MESSAGE } from '@/components/security/appLockMessages';
import { useAppLock } from '@/components/security/AppLockProvider';
import { colors, radius, spacing } from '@/components/theme';
import type { WeekStart } from '@/core/agenda/calendar';
import { useMaintenanceRunner } from '@/core/database/DatabaseMaintenance';
import { useDatabase } from '@/core/database/DatabaseProvider';
import { openScratchDatabase } from '@/core/database/deviceDatabase';
import type { DiagnosticCheck } from '@/core/database/diagnostics';
import { runDiagnostics } from '@/core/database/diagnostics';
import type { ToggleResult } from '@/core/security/appLock';
import type { MaintenanceReport } from '@/core/settings/types';
import { useAppSetting } from '@/core/settings/useAppSetting';
import { QUERY_TARGET_MS } from '@/devtools/perf/hotQueries';
import type { PerfReport, PerfStage } from '@/devtools/perf/perfTest';
import {
  PERF_STAGE_TEXT,
  perfSummaryText,
  runPerfTest,
  timingText,
} from '@/devtools/perf/perfTest';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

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

        <SecuritySection />

        {__DEV__ ? <DiagnosticsSection /> : null}
        {__DEV__ ? <MaintenanceSection /> : null}
        {__DEV__ ? <PerfTestSection /> : null}
        {__DEV__ ? <AvatarGallerySection /> : null}
      </ScrollView>
    </>
  );
}

/**
 * Bloqueio com biometria ou PIN do aparelho. O interruptor só muda depois da autenticação: ligar
 * prova que dá para desbloquear; desligar impede que alguém com o app aberto tire a trava.
 */
function SecuritySection() {
  const appLock = useAppLock();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function toggle(next: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = next ? await appLock.enable() : await appLock.disable();
      showToggleProblem(result);
    } catch {
      Alert.alert('Não foi possível salvar', 'Tente novamente.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Text style={styles.sectionTitle}>Segurança</Text>
      <View style={styles.card}>
        <View style={styles.switchRow}>
          <View style={styles.switchText}>
            <Text style={styles.label}>Bloquear com biometria ou PIN</Text>
            <Text style={styles.detail}>
              Pede a digital, o rosto ou o PIN do aparelho ao abrir o app.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Bloquear com biometria ou PIN"
            value={appLock.enabled === true}
            disabled={appLock.enabled === null || busy}
            onValueChange={(next) => void toggle(next)}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor={colors.background}
          />
        </View>
      </View>
    </>
  );
}

function showToggleProblem(result: ToggleResult) {
  if (result.kind === 'no_device_lock') {
    Alert.alert('Sem bloqueio de tela', NO_DEVICE_LOCK_MESSAGE);
  } else if (result.kind === 'failed') {
    const message = authFailureMessage(result.reason);
    if (message !== null) Alert.alert('Não foi possível confirmar', message);
  }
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

const dateTimeFormat = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** "08/12, 21:30 · 4 ms · liberou 12 páginas (restam 0) · banco com 1,2 MB". */
function maintenanceText(report: MaintenanceReport): string {
  const size = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(
    report.sizeBytes / (1024 * 1024),
  );
  return [
    dateTimeFormat.format(report.at),
    `${report.durationMs} ms`,
    `liberou ${report.freedPages} páginas (restam ${report.freePagesLeft})`,
    `banco com ${size} MB`,
  ].join(' · ');
}

/** Atalho para a galeria do avatar (desenvolvimento, Passo 14). */
function AvatarGallerySection() {
  return (
    <>
      <Text style={styles.sectionTitle}>Avatar (desenvolvimento)</Text>
      <View style={styles.card}>
        <Text style={styles.detail}>
          Todos os tipos de corpo, biotipos, silhuetas, estágios de Força, peças e estados lado a
          lado, e o simulador de estado.
        </Text>
        <Pressable
          accessibilityRole="button"
          style={styles.secondaryButton}
          onPress={() => router.push('/settings/avatar-gallery')}
        >
          <Text style={styles.secondaryButtonText}>Abrir galeria</Text>
        </Pressable>
      </View>
    </>
  );
}

/** Só em desenvolvimento: última manutenção silenciosa e um botão para rodar na hora. */
function MaintenanceSection() {
  const lastRun = useAppSetting('maintenance.lastRun');
  const runner = useMaintenanceRunner();
  const [running, setRunning] = useState(false);

  function runNow() {
    setRunning(true);
    runner
      .run({ force: true })
      .then(
        () => lastRun.reload(),
        (error: unknown) => Alert.alert('Manutenção falhou', String(error)),
      )
      .finally(() => setRunning(false));
  }

  const state = lastRun.state;
  return (
    <>
      <Text style={styles.sectionTitle}>Manutenção do banco (desenvolvimento)</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Última execução</Text>
        <Text style={styles.detail} selectable>
          {state.status === 'loading'
            ? 'Carregando…'
            : state.status === 'error'
              ? String(state.error)
              : state.value === null
                ? 'Ainda não rodou (roda 30 s depois de abrir o app ou ao sair dele, a cada 6 h).'
                : maintenanceText(state.value)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: running }}
          disabled={running}
          style={styles.secondaryButton}
          onPress={runNow}
        >
          <Text style={styles.secondaryButtonText}>{running ? 'Rodando…' : 'Rodar agora'}</Text>
        </Pressable>
      </View>
    </>
  );
}

type PerfState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'running'; readonly stage: PerfStage }
  | { readonly kind: 'done'; readonly report: PerfReport }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * Só em desenvolvimento (Passo 10c): 2 anos de dados sintéticos num banco descartável e
 * criptografado, separado do banco do app, que é apagado no fim. Mede as consultas das telas.
 */
function PerfTestSection() {
  const [state, setState] = useState<PerfState>({ kind: 'idle' });

  function run() {
    setState({ kind: 'running', stage: 'opening' });
    runPerfTest(openScratchDatabase, Date.now(), (stage) => setState({ kind: 'running', stage }))
      .then((report) => setState({ kind: 'done', report }))
      .catch((error: unknown) => setState({ kind: 'failed', message: String(error) }));
  }

  const running = state.kind === 'running';
  return (
    <>
      <Text style={styles.sectionTitle}>Teste de desempenho (desenvolvimento)</Text>
      <View style={styles.card}>
        <Text style={styles.detail}>
          {`Cria 2 anos de dados num banco separado e descartável (o seu banco não é tocado), mede as consultas das telas e apaga tudo. Meta: menos de ${QUERY_TARGET_MS} ms cada.`}
        </Text>
        {state.kind === 'running' ? (
          <Text style={styles.label}>{PERF_STAGE_TEXT[state.stage]}</Text>
        ) : null}
        {state.kind === 'failed' ? (
          <Text style={[styles.detail, { color: colors.danger }]} selectable>
            {state.message}
          </Text>
        ) : null}
        {state.kind === 'done' ? (
          <>
            <Text style={styles.detail} selectable>
              {perfSummaryText(state.report)}
            </Text>
            {state.report.timings.map((timing) => {
              const ok = timing.medianMs < QUERY_TARGET_MS;
              return (
                <View key={timing.name} style={styles.check}>
                  <Text style={[styles.checkMark, { color: ok ? colors.success : colors.danger }]}>
                    {ok ? '✓' : '✗'}
                  </Text>
                  <View style={styles.checkBody}>
                    <Text style={styles.label}>{timing.name}</Text>
                    <Text style={styles.detail} selectable>
                      {timingText(timing)}
                    </Text>
                  </View>
                </View>
              );
            })}
          </>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: running }}
          disabled={running}
          style={styles.secondaryButton}
          onPress={run}
        >
          <Text style={styles.secondaryButtonText}>
            {running ? 'Rodando…' : state.kind === 'idle' ? 'Rodar teste' : 'Rodar de novo'}
          </Text>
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  switchText: {
    flex: 1,
    gap: 2,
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
