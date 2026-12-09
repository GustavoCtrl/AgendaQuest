import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { StatusActions } from '@/components/agenda/StatusActions';
import { colors, radius, spacing } from '@/components/theme';
import type { StatusAction } from '@/core/agenda/statusActions';
import { isAppError } from '@/core/errors';
import type { FocusPanelProps } from '@/core/modules/types';

import type { MeasurementPoint } from './bodyMeasurementRepository';
import {
  BODY_METRIC_INFO,
  measurementInputText,
  measurementRangeHint,
  parseMeasurement,
  previousMeasurementText,
  TREND_POINTS,
  trendText,
} from './bodyMetrics';
import type { BodyMetric } from './types';
import { BODY_METRICS } from './types';
import { useBodyMeasurementRepository } from './useHealthRepositories';

type Values = ReadonlyMap<BodyMetric, number>;

/**
 * Por que está salvando:
 * - typing: pausa na digitação; valor ainda incompleto ("8" de "82,5") não acusa erro;
 * - check: saiu do campo, fechou o teclado ou Concluir/Pular; valor inválido aparece em vermelho;
 * - leave: a tela fechou ou o app foi para segundo plano; grava o que der, sem avisos.
 */
type SaveMode = 'typing' | 'check' | 'leave';

/** Espera depois da última tecla: grava nas pausas, não a cada número. */
const TYPING_PAUSE_MS = 800;

interface Loaded {
  readonly saved: Values;
  /** Medições anteriores de cada medida (as mais recentes), da mais antiga para a mais nova. */
  readonly history: ReadonlyMap<BodyMetric, readonly MeasurementPoint[]>;
}

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly data: Loaded }
  | { readonly status: 'error' };

/**
 * Painel das medidas corporais no Modo Foco: um campo por medida, com a medida anterior e a
 * diferença (cores neutras: subir ou descer não é bom nem ruim por si). Cada campo é salvo numa
 * pausa da digitação e ao sair dele (fechar o teclado no Android não tira o foco do campo, então
 * não dá para depender só disso); o que faltar é salvo ao fechar a tela. Concluir salva o que ainda
 * está sendo digitado e exige pelo menos uma medida.
 */
export function BodyCheckFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const repository = useBodyMeasurementRepository();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly state: LoadState } | null>(
    null,
  );
  /** Texto dos campos sendo editados (sem entrada = mostra o valor salvo). */
  const [drafts, setDrafts] = useState<Partial<Record<BodyMetric, string>>>({});
  const [invalid, setInvalid] = useState<ReadonlySet<BodyMetric>>(new Set());
  // Refs para os salvamentos em fila enxergarem o estado mais novo (não só o do último render).
  const draftsRef = useRef<Partial<Record<BodyMetric, string>>>({});
  const savedRef = useRef<Values>(new Map());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timers = useRef(new Map<BodyMetric, ReturnType<typeof setTimeout>>());

  const key = `${event.id}@${event.startAt}#${attempt}`;
  const state: LoadState = loaded?.key === key ? loaded.state : { status: 'loading' };

  useEffect(() => {
    let active = true;
    Promise.all([
      repository.listForEvent(event.id),
      // Uma a menos que a linha de evolução: a última posição é a de hoje.
      repository.history({ id: event.id, startAt: event.startAt }, TREND_POINTS - 1),
    ]).then(
      ([measurements, history]) => {
        if (!active) return;
        const saved = new Map(measurements.map((m) => [m.metric, m.value] as const));
        savedRef.current = saved;
        draftsRef.current = {};
        setDrafts({});
        setInvalid(new Set());
        setLoaded({ key, state: { status: 'ready', data: { saved, history } } });
      },
      () => {
        if (active) setLoaded({ key, state: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [repository, event.id, event.startAt, key]);

  function setDraft(metric: BodyMetric, text: string | undefined) {
    const next = { ...draftsRef.current };
    if (text === undefined) delete next[metric];
    else next[metric] = text;
    draftsRef.current = next;
    setDrafts(next);
  }

  function markInvalid(metric: BodyMetric, bad: boolean) {
    setInvalid((current) => {
      if (current.has(metric) === bad) return current;
      const next = new Set(current);
      if (bad) next.add(metric);
      else next.delete(metric);
      return next;
    });
  }

  function setSaved(metric: BodyMetric, value: number | null) {
    const next = new Map(savedRef.current);
    if (value === null) next.delete(metric);
    else next.set(metric, value);
    savedRef.current = next;
    setLoaded((previous) =>
      previous?.state.status === 'ready'
        ? {
            ...previous,
            state: { status: 'ready', data: { ...previous.state.data, saved: next } },
          }
        : previous,
    );
  }

  /** Salva o campo (se mudou). false = valor inválido ou falha. */
  async function saveNow(metric: BodyMetric, mode: SaveMode): Promise<boolean> {
    const text = draftsRef.current[metric];
    if (text === undefined) return true;
    const parsed = parseMeasurement(metric, text);
    if (!parsed.ok) {
      if (mode === 'check') markInvalid(metric, true);
      return false;
    }
    markInvalid(metric, false);
    if (parsed.value === (savedRef.current.get(metric) ?? null)) {
      setDraft(metric, undefined);
      return true;
    }
    try {
      if (parsed.value === null) await repository.clear(event.id, metric);
      else await repository.set(event.id, metric, parsed.value);
      setSaved(metric, parsed.value);
      // Só limpa se a pessoa não digitou mais nada enquanto salvava.
      if (draftsRef.current[metric] === text) setDraft(metric, undefined);
      return true;
    } catch (error) {
      if (mode === 'leave') return false;
      Alert.alert(
        `Não foi possível salvar: ${BODY_METRIC_INFO[metric].label}`,
        isAppError(error, 'validation') && error.issues.some((i) => i.field === 'eventId')
          ? 'Este acompanhamento foi excluído.'
          : 'Tente novamente.',
      );
      return false;
    }
  }

  /** Salvamentos um de cada vez, na ordem (pausa, saída do campo e Concluir podem chegar juntos). */
  function save(metric: BodyMetric, mode: SaveMode): Promise<boolean> {
    const timer = timers.current.get(metric);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.current.delete(metric);
    }
    const run = queue.current.then(() => saveNow(metric, mode));
    queue.current = run;
    return run;
  }

  function saveAll(mode: SaveMode): Promise<boolean[]> {
    return Promise.all(
      BODY_METRICS.filter((metric) => draftsRef.current[metric] !== undefined).map((metric) =>
        save(metric, mode),
      ),
    );
  }

  function changeText(metric: BodyMetric, text: string) {
    setDraft(metric, text);
    markInvalid(metric, false);
    const timer = timers.current.get(metric);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.set(
      metric,
      setTimeout(() => void save(metric, 'typing'), TYPING_PAUSE_MS),
    );
  }

  const onKeyboardHidden = useEffectEvent(() => void saveAll('check'));
  const onLeave = useEffectEvent(() => void saveAll('leave'));

  useEffect(() => {
    const keyboard = Keyboard.addListener('keyboardDidHide', () => onKeyboardHidden());
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active') onLeave();
    });
    return () => {
      keyboard.remove();
      appState.remove();
      onLeave();
    };
  }, []);

  async function beforeAction(action: StatusAction): Promise<boolean> {
    if (action === 'reopen') return true;
    const results = await saveAll('check');
    if (results.includes(false)) {
      Alert.alert('Confira as medidas', 'Algum valor não pôde ser salvo. Corrija e tente de novo.');
      return false;
    }
    if (action === 'complete' && savedRef.current.size === 0) {
      Alert.alert(
        'Nenhuma medida ainda',
        'Preencha pelo menos uma medida para concluir. Se não deu para medir, use Pular.',
      );
      return false;
    }
    return true;
  }

  return (
    <View style={styles.panel}>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.textMuted} style={styles.loading} />
      ) : state.status === 'error' ? (
        <View style={styles.message}>
          <Text style={styles.messageText}>Não foi possível carregar as medidas.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setAttempt((n) => n + 1)}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
          >
            <Text style={styles.secondaryLabel}>Tentar de novo</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.body}>
          <Text style={styles.hint}>Preencha só o que mediu. As medidas são salvas sozinhas.</Text>
          {BODY_METRICS.map((metric) => {
            const saved = state.data.saved.get(metric) ?? null;
            return (
              <MeasurementField
                key={metric}
                metric={metric}
                text={drafts[metric] ?? (saved === null ? '' : measurementInputText(saved))}
                invalid={invalid.has(metric)}
                previousText={previousMeasurementText(
                  metric,
                  state.data.history.get(metric)?.at(-1),
                  saved,
                  event.startAt,
                )}
                onChangeText={(text) => changeText(metric, text)}
                onEndEditing={() => void save(metric, 'check')}
              />
            );
          })}
        </View>
      )}

      <StatusActions event={event} onEventChange={onEventChange} onBeforeAction={beforeAction} />

      {state.status === 'ready' ? <Evolution data={state.data} at={event.startAt} /> : null}
    </View>
  );
}

/**
 * Evolução de cada medida até este acompanhamento (o valor de hoje entra assim que é salvo). Só
 * aparece com alguma medida feita pelo menos duas vezes.
 */
function Evolution({ data, at }: { readonly data: Loaded; readonly at: number }) {
  const lines = BODY_METRICS.flatMap((metric) => {
    const today = data.saved.get(metric);
    const points = [
      ...(data.history.get(metric) ?? []),
      ...(today === undefined ? [] : [{ value: today, at }]),
    ];
    const text = trendText(metric, points);
    return text === null ? [] : [{ metric, text }];
  });
  if (lines.length === 0) return null;
  return (
    <View style={styles.evolution}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        Evolução
      </Text>
      {lines.map((line) => (
        <Text key={line.metric} style={styles.trend}>
          {line.text}
        </Text>
      ))}
    </View>
  );
}

function MeasurementField({
  metric,
  text,
  invalid,
  previousText,
  onChangeText,
  onEndEditing,
}: {
  readonly metric: BodyMetric;
  readonly text: string;
  readonly invalid: boolean;
  readonly previousText: string | null;
  readonly onChangeText: (text: string) => void;
  readonly onEndEditing: () => void;
}) {
  const { label, unit } = BODY_METRIC_INFO[metric];
  return (
    <View style={styles.field}>
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <TextInput
          value={text}
          onChangeText={onChangeText}
          onEndEditing={onEndEditing}
          keyboardType="decimal-pad"
          maxLength={5}
          placeholder="—"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={`${label}, em ${unit === 'kg' ? 'quilos' : 'centímetros'}`}
          style={[styles.input, invalid && styles.inputError]}
        />
        <Text style={styles.unit}>{unit}</Text>
      </View>
      {invalid ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {measurementRangeHint(metric)}
        </Text>
      ) : previousText !== null ? (
        <Text style={styles.previous}>{previousText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: spacing.xl,
  },
  body: {
    gap: spacing.md,
  },
  loading: {
    paddingVertical: spacing.xl,
  },
  message: {
    alignItems: 'center',
    gap: spacing.md,
  },
  messageText: {
    fontSize: 14,
    textAlign: 'center',
    color: colors.textMuted,
  },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
  },
  field: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  label: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
  },
  input: {
    width: 96,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    fontSize: 16,
    color: colors.text,
    textAlign: 'right',
  },
  inputError: {
    borderColor: colors.danger,
  },
  unit: {
    width: 28,
    fontSize: 16,
    color: colors.textMuted,
  },
  evolution: {
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  trend: {
    fontSize: 14,
    color: colors.text,
  },
  previous: {
    fontSize: 13,
    color: colors.textMuted,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  secondary: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  secondaryLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  pressed: {
    opacity: 0.6,
  },
});
