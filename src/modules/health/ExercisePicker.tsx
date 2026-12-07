import { useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, spacing } from '@/components/theme';

import type { WorkoutExercise, WorkoutExerciseId } from './types';
import { canCreateExercise, searchExercises } from './workoutSession';

interface ExercisePickerProps {
  readonly visible: boolean;
  readonly catalog: readonly WorkoutExercise[];
  /** Já estão no treino: não aparecem na lista. */
  readonly excludeIds: ReadonlySet<WorkoutExerciseId>;
  readonly onPick: (exercise: WorkoutExercise) => void;
  /**
   * Cria o exercício com esse nome e o escolhe. Não lança: quem chama avisa o erro.
   * false = não criou; a busca fica como está para tentar de novo.
   */
  readonly onCreate: (name: string) => Promise<boolean>;
  readonly onClose: () => void;
}

/** Janela "Adicionar exercício": busca no catálogo ou cria um novo pelo nome digitado. */
export function ExercisePicker({
  visible,
  catalog,
  excludeIds,
  onPick,
  onCreate,
  onClose,
}: ExercisePickerProps) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);

  const results = searchExercises(catalog, query).filter(
    (exercise) => !excludeIds.has(exercise.id),
  );
  const offerCreate = canCreateExercise(catalog, query);
  const name = query.trim().replace(/\s+/g, ' ');

  function close() {
    setQuery('');
    onClose();
  }

  function pick(exercise: WorkoutExercise) {
    setQuery('');
    onPick(exercise);
  }

  async function create() {
    if (creatingRef.current) return;
    creatingRef.current = true;
    setCreating(true);
    try {
      if (await onCreate(name)) setQuery('');
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            Adicionar exercício
          </Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={close}>
            <Text style={styles.cancel}>Cancelar</Text>
          </Pressable>
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Buscar ou criar (ex.: Supino reto)"
          placeholderTextColor={colors.textMuted}
          autoFocus
          autoCapitalize="sentences"
          returnKeyType="done"
          maxLength={100}
          accessibilityLabel="Nome do exercício"
          style={styles.search}
        />

        <FlatList
          data={results}
          keyExtractor={(exercise) => exercise.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.list}
          // Depois dos resultados: com "sup" digitado, o provável é querer o "Supino" que já existe.
          ListFooterComponent={
            offerCreate ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: creating }}
                disabled={creating}
                onPress={() => void create()}
                style={({ pressed }) => [styles.row, styles.createRow, pressed && styles.pressed]}
              >
                <Text style={styles.createText}>{creating ? 'Criando…' : `Criar “${name}”`}</Text>
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            offerCreate ? undefined : (
              <Text style={styles.empty}>{emptyMessage(catalog.length, name)}</Text>
            )
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => pick(item)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Text style={styles.rowText}>{item.name}</Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

/** Lista vazia sem "Criar": busca em branco, ou o nome digitado já está no treino. */
function emptyMessage(catalogSize: number, name: string): string {
  if (name !== '') return 'Esse exercício já está no treino.';
  return catalogSize === 0
    ? 'Nenhum exercício ainda. Digite um nome para criar.'
    : 'Todos os exercícios já estão no treino. Digite um nome para criar outro.';
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  cancel: {
    fontSize: 16,
    color: colors.textMuted,
  },
  search: {
    marginHorizontal: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 16,
    color: colors.text,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  row: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  createRow: {
    backgroundColor: colors.primary,
  },
  createText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.onPrimary,
  },
  rowText: {
    fontSize: 16,
    color: colors.text,
  },
  empty: {
    paddingVertical: spacing.lg,
    textAlign: 'center',
    fontSize: 14,
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.6,
  },
});
