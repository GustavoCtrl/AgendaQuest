import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { StatusActions } from '@/components/agenda/StatusActions';
import type { SearchPickerLabels } from '@/components/SearchPicker';
import { SearchPicker } from '@/components/SearchPicker';
import { colors, radius, spacing } from '@/components/theme';
import { isAppError } from '@/core/errors';
import type { FocusPanelProps } from '@/core/modules/types';

import { ExerciseBlock, setText } from './ExerciseBlock';
import type { SetValues } from './setValues';
import type { WorkoutExercise, WorkoutExerciseId, WorkoutSet } from './types';
import { useWorkoutExerciseRepository, useWorkoutSetRepository } from './useHealthRepositories';
import { workoutExercises } from './workoutSession';

interface Workout {
  readonly sets: readonly WorkoutSet[];
  readonly catalog: readonly WorkoutExercise[];
  /** Exercícios na tela, na ordem da tela (ver workoutExercises). */
  readonly shown: readonly WorkoutExerciseId[];
}

const PICKER_LABELS: SearchPickerLabels = {
  title: 'Adicionar exercício',
  placeholder: 'Buscar ou criar (ex.: Supino reto)',
  empty: 'Nenhum exercício ainda. Digite um nome para criar.',
  allExcluded: 'Todos os exercícios já estão no treino. Digite um nome para criar outro.',
  nameExcluded: 'Esse exercício já está no treino.',
};

const exerciseName = (exercise: WorkoutExercise) => exercise.name;

type LoadState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly workout: Workout }
  | { readonly status: 'error' };

/**
 * Painel do treino no Modo Foco (spec 4.1): exercícios do catálogo, séries registradas à mão com a
 * última sessão de cada exercício, e Concluir/Pular/Reabrir. Cada série é gravada na hora.
 */
export function WorkoutFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const exercises = useWorkoutExerciseRepository();
  const setsRepo = useWorkoutSetRepository();
  const [attempt, setAttempt] = useState(0);
  /** Guardado com a chave da carga: chave diferente = ainda carregando. */
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly state: LoadState } | null>(
    null,
  );
  const [pickerOpen, setPickerOpen] = useState(false);

  const key = `${event.id}#${attempt}`;
  const state: LoadState = loaded?.key === key ? loaded.state : { status: 'loading' };

  useEffect(() => {
    let active = true;
    Promise.all([setsRepo.listForEvent(event.id), exercises.list()]).then(
      ([sets, catalog]) => {
        if (!active) return;
        const shown = workoutExercises(sets).map((group) => group.exerciseId);
        setLoaded({ key, state: { status: 'ready', workout: { sets, catalog, shown } } });
      },
      () => {
        if (active) setLoaded({ key, state: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [setsRepo, exercises, event.id, key]);

  /** Muda o treino carregado (as ações só existem com ele pronto). */
  function update(change: (workout: Workout) => Workout) {
    setLoaded((previous) =>
      previous?.state.status === 'ready'
        ? { ...previous, state: { status: 'ready', workout: change(previous.state.workout) } }
        : previous,
    );
  }

  function show(exerciseId: WorkoutExerciseId, catalog?: readonly WorkoutExercise[]) {
    update((workout) => ({
      ...workout,
      catalog: catalog ?? workout.catalog,
      shown: workout.shown.includes(exerciseId) ? workout.shown : [...workout.shown, exerciseId],
    }));
    setPickerOpen(false);
  }

  async function createExercise(name: string): Promise<boolean> {
    try {
      const exercise = await createOrFind(name);
      show(exercise.id, await exercises.list());
      return true;
    } catch {
      Alert.alert('Não foi possível criar o exercício', 'Tente novamente.');
      return false;
    }
  }

  /** Nome já usado (catálogo desatualizado nesta tela): usa o existente. */
  async function createOrFind(name: string): Promise<WorkoutExercise> {
    try {
      return await exercises.create({ name });
    } catch (error) {
      if (!isAppError(error, 'duplicate_name')) throw error;
      const existing = await exercises.findByName(name);
      if (existing === null) throw error;
      return existing;
    }
  }

  async function addSet(exerciseId: WorkoutExerciseId, values: SetValues) {
    try {
      const created = await setsRepo.add({ eventId: event.id, exerciseId, ...values });
      update((workout) => ({ ...workout, sets: [...workout.sets, created] }));
    } catch (error) {
      Alert.alert('Não foi possível registrar a série', addSetErrorMessage(error));
    }
  }

  function confirmDelete(set: WorkoutSet, position: number) {
    Alert.alert(`Excluir a ${position}ª série?`, setText(set), [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void deleteSet(set) },
    ]);
  }

  async function deleteSet(set: WorkoutSet) {
    try {
      await setsRepo.softDelete(set.id);
      update((workout) => ({
        ...workout,
        sets: workout.sets.filter((other) => other.id !== set.id),
      }));
    } catch {
      Alert.alert('Não foi possível excluir a série', 'Tente novamente.');
    }
  }

  return (
    <View style={styles.panel}>
      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.textMuted} style={styles.loading} />
      ) : state.status === 'error' ? (
        <View style={styles.message}>
          <Text style={styles.messageText}>Não foi possível carregar o treino.</Text>
          <SecondaryButton label="Tentar de novo" onPress={() => setAttempt((n) => n + 1)} />
        </View>
      ) : (
        <WorkoutBody
          workout={state.workout}
          event={event}
          onAddExercise={() => setPickerOpen(true)}
          onAddSet={addSet}
          onDeleteSet={confirmDelete}
        />
      )}

      <StatusActions event={event} onEventChange={onEventChange} />

      {state.status === 'ready' ? (
        <SearchPicker
          visible={pickerOpen}
          items={state.workout.catalog}
          nameOf={exerciseName}
          labels={PICKER_LABELS}
          excludeIds={new Set<string>(state.workout.shown)}
          onPick={(exercise) => show(exercise.id)}
          onCreate={createExercise}
          onClose={() => setPickerOpen(false)}
        />
      ) : null}
    </View>
  );
}

function addSetErrorMessage(error: unknown): string {
  if (isAppError(error, 'validation')) {
    if (error.issues.some((issue) => issue.field === 'eventId')) {
      return 'Este treino foi excluído.';
    }
    if (error.issues.some((issue) => issue.field === 'exerciseId')) {
      return 'Este exercício foi excluído do catálogo.';
    }
  }
  return 'Tente novamente.';
}

function WorkoutBody({
  workout,
  event,
  onAddExercise,
  onAddSet,
  onDeleteSet,
}: {
  readonly workout: Workout;
  readonly event: FocusPanelProps['event'];
  readonly onAddExercise: () => void;
  readonly onAddSet: (exerciseId: WorkoutExerciseId, values: SetValues) => Promise<void>;
  readonly onDeleteSet: (set: WorkoutSet, position: number) => void;
}) {
  const groups = workoutExercises(workout.sets, workout.shown);
  const names = new Map(workout.catalog.map((exercise) => [exercise.id, exercise.name]));

  return (
    <View style={styles.body}>
      {groups.length === 0 ? (
        <Text style={styles.messageText}>Nenhum exercício ainda. Adicione o primeiro.</Text>
      ) : null}
      {groups.map((group) => (
        <ExerciseBlock
          key={group.exerciseId}
          exerciseId={group.exerciseId}
          name={names.get(group.exerciseId) ?? 'Exercício excluído'}
          sets={group.sets}
          workout={event}
          onAddSet={(values) => onAddSet(group.exerciseId, values)}
          onDeleteSet={onDeleteSet}
        />
      ))}
      <SecondaryButton label="+ Adicionar exercício" onPress={onAddExercise} />
      {workout.sets.length > 0 ? (
        <Text style={styles.hint}>Toque e segure uma série para excluí-la.</Text>
      ) : null}
    </View>
  );
}

function SecondaryButton({
  label,
  onPress,
}: {
  readonly label: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
    >
      <Text style={styles.secondaryLabel}>{label}</Text>
    </Pressable>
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
    textAlign: 'center',
    color: colors.textMuted,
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
