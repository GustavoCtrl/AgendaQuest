import { useRef, useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { normalizeDisplayName } from '@/core/database/uniqueName';
import { canCreateName, searchByName } from '@/core/text/nameSearch';

import { colors, radius, spacing } from './theme';

/** Textos da janela, conforme o que se escolhe (exercício, disciplina, tópico). */
export interface SearchPickerLabels {
  /** Cabeçalho, ex.: "Adicionar exercício". */
  readonly title: string;
  /** Exemplo no campo de busca, ex.: "Buscar ou criar (ex.: Supino reto)". */
  readonly placeholder: string;
  /** Lista vazia e busca em branco. */
  readonly empty: string;
  /** Busca em branco, mas tudo o que existe está em `excludeIds`. */
  readonly allExcluded?: string;
  /** O nome digitado existe, mas está em `excludeIds`. */
  readonly nameExcluded?: string;
}

interface SearchPickerProps<T extends { readonly id: string }> {
  readonly visible: boolean;
  /** Na ordem em que devem aparecer. */
  readonly items: readonly T[];
  readonly nameOf: (item: T) => string;
  readonly labels: SearchPickerLabels;
  /** Não aparecem na lista (ex.: exercícios que já estão no treino). */
  readonly excludeIds?: ReadonlySet<string>;
  readonly onPick: (item: T) => void;
  /**
   * Cria um item com esse nome e o escolhe. Não lança: quem chama avisa o erro.
   * false = não criou; a busca fica como está para tentar de novo.
   */
  readonly onCreate: (name: string) => Promise<boolean>;
  readonly onClose: () => void;
}

const NO_EXCLUSIONS: ReadonlySet<string> = new Set();

/** Janela de busca: escolhe um item da lista ou cria um novo pelo nome digitado. */
export function SearchPicker<T extends { readonly id: string }>({
  visible,
  items,
  nameOf,
  labels,
  excludeIds = NO_EXCLUSIONS,
  onPick,
  onCreate,
  onClose,
}: SearchPickerProps<T>) {
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);

  const results = searchByName(items, query, nameOf).filter((item) => !excludeIds.has(item.id));
  const offerCreate = canCreateName(items, query, nameOf);
  const name = normalizeDisplayName(query);

  function close() {
    setQuery('');
    onClose();
  }

  function pick(item: T) {
    setQuery('');
    onPick(item);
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
            {labels.title}
          </Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={close}>
            <Text style={styles.cancel}>Cancelar</Text>
          </Pressable>
        </View>

        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={labels.placeholder}
          placeholderTextColor={colors.textMuted}
          autoFocus
          autoCapitalize="sentences"
          returnKeyType="done"
          maxLength={100}
          accessibilityLabel={labels.placeholder}
          style={styles.search}
        />

        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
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
              <Text style={styles.empty}>{emptyMessage(labels, items.length, name)}</Text>
            )
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => pick(item)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Text style={styles.rowText}>{nameOf(item)}</Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

/** Lista vazia sem "Criar": busca em branco, ou o nome digitado existe mas foi excluído da lista. */
function emptyMessage(labels: SearchPickerLabels, itemCount: number, name: string): string {
  if (name !== '') return labels.nameExcluded ?? labels.empty;
  return itemCount === 0 ? labels.empty : (labels.allExcluded ?? labels.empty);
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
