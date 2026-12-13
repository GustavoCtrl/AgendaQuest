import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/components/theme';
import type { EventId } from '@/core/agenda/types';
import { moduleDefinition } from '@/core/modules/registry';
import type { EpochMs } from '@/core/types/primitives';

import { BADGE_DESCRIPTION, BADGE_LABEL } from './overloadText';
import { sessionProgress, suggestNextSet } from './progress';
import type { SetValues } from './setValues';
import { MAX_REPS, MAX_RIR, parseReps, parseRir, parseWeightKg } from './setValues';
import type { WorkoutExerciseId, WorkoutSet } from './types';
import { useWorkoutSetRepository } from './useHealthRepositories';
import { formatSet, summarizeSession, weightInputText } from './workoutFormat';
import type { LastSession } from './workoutSetRepository';

interface ExerciseBlockProps {
  readonly exerciseId: WorkoutExerciseId;
  readonly name: string;
  /** Séries deste treino, na ordem. */
  readonly sets: readonly WorkoutSet[];
  /** Treino aberto: a última sessão é a do treino anterior a ele. */
  readonly workout: { readonly id: EventId; readonly startAt: EpochMs };
  /** Registra a série. Não lança: quem chama avisa o erro. */
  readonly onAddSet: (values: SetValues) => Promise<void>;
  /** Pede a exclusão (quem chama confirma). `position` começa em 1. */
  readonly onDeleteSet: (set: WorkoutSet, position: number) => void;
}

const NO_SETS: readonly WorkoutSet[] = [];
const HEALTH = moduleDefinition('health').appearance;

/**
 * Um exercício no Modo Foco: última sessão, séries de hoje, selo de progresso e a linha para
 * registrar a próxima (já preenchida com a sugestão).
 */
export function ExerciseBlock({
  exerciseId,
  name,
  sets,
  workout,
  onAddSet,
  onDeleteSet,
}: ExerciseBlockProps) {
  const last = useLastSession(exerciseId, workout);
  const previous = last.status === 'ready' && last.session !== null ? last.session.sets : NO_SETS;
  const badge = sessionProgress(sets, previous);

  return (
    <View style={styles.block}>
      <View style={styles.header}>
        {/* O nome abre o histórico de cargas do exercício (Passo 12). */}
        <Pressable
          accessibilityRole="link"
          accessibilityHint="Abre o histórico de cargas"
          onPress={() => router.push({ pathname: '/exercises/[id]', params: { id: exerciseId } })}
          style={({ pressed }) => [styles.nameButton, pressed && styles.pressed]}
        >
          <Text style={styles.name}>
            {name} <Text style={styles.nameChevron}>›</Text>
          </Text>
        </Pressable>
        {badge !== null ? (
          <View style={styles.badge} accessible accessibilityLabel={BADGE_DESCRIPTION[badge]}>
            <Text style={styles.badgeText}>{BADGE_LABEL[badge]}</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.last}>{lastSessionText(last)}</Text>

      {sets.map((set, index) => (
        <Pressable
          key={set.id}
          accessibilityRole="button"
          accessibilityHint="Toque e segure para excluir"
          onLongPress={() => onDeleteSet(set, index + 1)}
          style={({ pressed }) => [styles.setRow, pressed && styles.pressed]}
        >
          <Text style={styles.setNumber}>{index + 1}</Text>
          <Text style={styles.setText}>{setText(set)}</Text>
        </Pressable>
      ))}

      <SetInput onAdd={onAddSet} suggestion={suggestNextSet(sets, previous)} />
    </View>
  );
}

/** "30 kg × 10 · RIR 2". */
export function setText(set: WorkoutSet): string {
  return set.rir === null ? formatSet(set) : `${formatSet(set)} · RIR ${set.rir}`;
}

type LastSessionState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly session: LastSession | null }
  | { readonly status: 'error' };

function lastSessionText(state: LastSessionState): string {
  switch (state.status) {
    case 'loading':
      return 'Última sessão: …';
    case 'error':
      return 'Última sessão: não foi possível carregar';
    case 'ready':
      return state.session === null
        ? 'Primeira vez'
        : `Última sessão: ${summarizeSession(state.session.sets)}`;
  }
}

/** Séries do exercício no treino anterior; recarrega se o treino mudar de horário. */
function useLastSession(
  exerciseId: WorkoutExerciseId,
  { id, startAt }: { readonly id: EventId; readonly startAt: EpochMs },
): LastSessionState {
  const sets = useWorkoutSetRepository();
  const key = `${exerciseId}|${id}|${startAt}`;
  /** Resultado guardado com a chave da busca: chave diferente = ainda carregando. */
  const [result, setResult] = useState<{
    readonly key: string;
    readonly state: LastSessionState;
  } | null>(null);

  useEffect(() => {
    let active = true;
    sets.lastSession(exerciseId, { id, startAt }).then(
      (session) => {
        if (active) setResult({ key, state: { status: 'ready', session } });
      },
      () => {
        if (active) setResult({ key, state: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [sets, exerciseId, id, startAt, key]);

  return result?.key === key ? result.state : { status: 'loading' };
}

/**
 * Carga, repetições e RIR (opcional). Campo ainda não tocado mostra a sugestão (que chega quando a
 * última sessão termina de carregar); o que se digita fica após registrar.
 */
function SetInput({
  onAdd,
  suggestion,
}: {
  readonly onAdd: (values: SetValues) => Promise<void>;
  readonly suggestion: Pick<SetValues, 'weightKg' | 'reps'> | null;
}) {
  /** null = não tocado: vale a sugestão. */
  const [typedWeight, setWeight] = useState<string | null>(null);
  const [typedReps, setReps] = useState<string | null>(null);
  const [rir, setRir] = useState('');
  const weight = typedWeight ?? (suggestion === null ? '' : weightInputText(suggestion.weightKg));
  const reps = typedReps ?? (suggestion === null ? '' : String(suggestion.reps));
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const addingRef = useRef(false);

  async function add() {
    if (addingRef.current) return;
    const weightKg = parseWeightKg(weight);
    const repCount = parseReps(reps);
    const reserve = parseRir(rir);
    if (!weightKg.ok || !repCount.ok || !reserve.ok) {
      const problems: string[] = [];
      if (!weightKg.ok) problems.push('carga (ex.: 30 ou 32,5; 0 = peso corporal)');
      if (!repCount.ok) problems.push(`repetições (1 a ${MAX_REPS})`);
      if (!reserve.ok) problems.push(`RIR (0 a ${MAX_RIR}, ou vazio)`);
      setError(`Confira ${problems.join(', ')}.`);
      return;
    }
    setError(null);
    addingRef.current = true;
    setAdding(true);
    try {
      await onAdd({ weightKg: weightKg.value, reps: repCount.value, rir: reserve.value });
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }

  return (
    <View style={styles.input}>
      <View style={styles.fields}>
        <Field label="Carga (kg)" value={weight} onChange={setWeight} keyboard="decimal-pad" />
        <Field label="Reps" value={reps} onChange={setReps} keyboard="number-pad" />
        <Field label="RIR" value={rir} onChange={setRir} keyboard="number-pad" optional />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Registrar série"
          accessibilityState={{ disabled: adding }}
          disabled={adding}
          onPress={() => void add()}
          style={({ pressed }) => [styles.addButton, (pressed || adding) && styles.pressed]}
        >
          <Text style={styles.addLabel}>+ Série</Text>
        </Pressable>
      </View>
      {error !== null ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  keyboard,
  optional = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (text: string) => void;
  readonly keyboard: 'decimal-pad' | 'number-pad';
  readonly optional?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        keyboardType={keyboard}
        placeholder={optional ? 'opc.' : undefined}
        placeholderTextColor={colors.textMuted}
        maxLength={7}
        selectTextOnFocus
        accessibilityLabel={optional ? `${label} (opcional)` : label}
        style={styles.fieldInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    padding: spacing.lg,
    gap: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nameButton: {
    flex: 1,
  },
  nameChevron: {
    fontWeight: '400',
    color: colors.textMuted,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: HEALTH.background,
  },
  badgeText: {
    fontSize: 13,
    fontWeight: '700',
    // Verde escuro sobre o pastel do módulo: o tom de destaque do módulo teria pouco contraste.
    color: colors.success,
  },
  last: {
    fontSize: 14,
    color: colors.textMuted,
  },
  setRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    backgroundColor: colors.background,
  },
  setNumber: {
    minWidth: 20,
    fontSize: 14,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
  },
  setText: {
    fontSize: 16,
    color: colors.text,
  },
  input: {
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  fields: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
  },
  field: {
    flex: 1,
    gap: 2,
  },
  fieldLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  fieldInput: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    fontSize: 16,
    color: colors.text,
    textAlign: 'center',
  },
  addButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  addLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  pressed: {
    opacity: 0.6,
  },
});
