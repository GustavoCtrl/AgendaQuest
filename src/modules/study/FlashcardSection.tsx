import { useEffect, useRef, useState } from 'react';
import type { HostInstance } from 'react-native';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useRevealAboveKeyboard } from '@/components/FocusScrollView';
import { colors, radius, spacing } from '@/components/theme';
import type { AgendaEvent } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { EpochMs } from '@/core/types/primitives';

import type { FlashcardCursor } from './flashcardRepository';
import { cardScheduleText, MAX_CARD_TEXT, OPEN_BLOCK_HINT, reviewPlanText } from './flashcardText';
import type { Flashcard, FlashcardId, StudyTopicId } from './types';
import { useFlashcardService } from './useStudyRepositories';

type ListState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | {
      readonly status: 'ready';
      readonly cards: readonly Flashcard[];
      readonly next: FlashcardCursor | null;
      /** Instante da carga: base de "Revisa amanhã" (o render não lê o relógio). */
      readonly loadedAt: EpochMs;
      readonly loadingMore: boolean;
      readonly moreFailed: boolean;
    };

/** Card sendo escrito: novo (cardId null) ou edição de um existente. */
interface Editor {
  readonly cardId: FlashcardId | null;
  readonly front: string;
  readonly back: string;
  /** Já tentou salvar: mostra os lados vazios. */
  readonly attempted: boolean;
}

const EMPTY_EDITOR: Editor = { cardId: null, front: '', back: '', attempted: false };

interface FlashcardSectionProps {
  readonly topicId: StudyTopicId;
  /** Evento em que os cards são criados (origem do card e horário da revisão marcada). */
  readonly event: AgendaEvent;
  /** O bloco ainda está aberto: a revisão nasce ao concluir. */
  readonly open: boolean;
}

/**
 * Flashcards do tópico no Modo Foco do bloco de estudo (Passo 13b): criar, editar e excluir.
 * Cada card é gravado na hora e entra nas revisões a partir do dia seguinte. A lista vem em
 * páginas de 20, do mais novo para o mais antigo.
 */
export function FlashcardSection({ topicId, event, open }: FlashcardSectionProps) {
  const service = useFlashcardService();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly state: ListState } | null>(
    null,
  );
  const [editor, setEditor] = useState<Editor | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const busyRef = useRef(false);

  const key = `${topicId}#${attempt}`;
  const state: ListState = loaded?.key === key ? loaded.state : { status: 'loading' };

  useEffect(() => {
    let active = true;
    service.topicPage(topicId).then(
      (page) => {
        if (!active) return;
        setLoaded({
          key,
          state: {
            status: 'ready',
            cards: page.cards,
            next: page.next,
            loadedAt: Date.now() as EpochMs,
            loadingMore: false,
            moreFailed: false,
          },
        });
      },
      () => {
        if (active) setLoaded({ key, state: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [service, topicId, key]);

  /** Muda a lista já carregada (ignora se ela foi trocada enquanto isso). */
  function updateList(change: (list: Extract<ListState, { status: 'ready' }>) => ListState) {
    setLoaded((previous) =>
      previous?.key === key && previous.state.status === 'ready'
        ? { key, state: change(previous.state) }
        : previous,
    );
  }

  async function guarded(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      if (isAppError(error, 'validation')) {
        Alert.alert('Não foi possível salvar o card', 'O tópico deste bloco não existe mais.');
      } else {
        Alert.alert('Não foi possível salvar o card', 'Tente novamente.');
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function loadMore() {
    if (state.status !== 'ready' || state.next === null || state.loadingMore) return;
    const after = state.next;
    updateList((list) => ({ ...list, loadingMore: true, moreFailed: false }));
    service.topicPage(topicId, after).then(
      (page) =>
        updateList((list) => ({
          ...list,
          cards: [...list.cards, ...page.cards],
          next: page.next,
          loadingMore: false,
        })),
      () => updateList((list) => ({ ...list, loadingMore: false, moreFailed: true })),
    );
  }

  function save(current: Editor) {
    if (current.front.trim() === '' || current.back.trim() === '') {
      setEditor({ ...current, attempted: true });
      return;
    }
    void guarded(async () => {
      setNotice(null);
      if (current.cardId === null) {
        const { card, review } = await service.create({
          topicId,
          front: current.front,
          back: current.back,
          sourceEventId: event.id,
        });
        updateList((list) => ({ ...list, cards: [card, ...list.cards] }));
        setNotice(reviewPlanText(review, Date.now() as EpochMs) ?? 'Card salvo.');
        // Pronto para o próximo card.
        setEditor(EMPTY_EDITOR);
        return;
      }
      const edited = await service.updateText(current.cardId, current);
      if (edited !== null) {
        updateList((list) => ({
          ...list,
          cards: list.cards.map((card) => (card.id === edited.id ? edited : card)),
        }));
      }
      setEditor(null);
    });
  }

  function confirmRemove(cardId: FlashcardId) {
    Alert.alert(
      'Excluir este card?',
      'Ele sai das revisões. As respostas já dadas ficam guardadas.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Excluir',
          style: 'destructive',
          onPress: () =>
            void guarded(async () => {
              setNotice(null);
              const { review } = await service.remove(cardId);
              updateList((list) => ({
                ...list,
                cards: list.cards.filter((card) => card.id !== cardId),
              }));
              setEditor(null);
              setNotice(
                review.change === 'moved' ? reviewPlanText(review, Date.now() as EpochMs) : null,
              );
            }),
        },
      ],
    );
  }

  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        Flashcards do tópico
      </Text>
      {open ? <Text style={styles.help}>{OPEN_BLOCK_HINT}</Text> : null}

      {editor !== null && editor.cardId === null ? (
        <CardEditor
          editor={editor}
          busy={busy}
          onChange={setEditor}
          onSave={save}
          onCancel={() => setEditor(null)}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={busy || state.status !== 'ready'}
          onPress={() => {
            setNotice(null);
            setEditor(EMPTY_EDITOR);
          }}
          style={({ pressed }) => [styles.addButton, pressed && styles.pressed]}
        >
          <Text style={styles.addText}>+ Novo card</Text>
        </Pressable>
      )}

      {notice !== null ? (
        <Text style={styles.notice} accessibilityLiveRegion="polite">
          {notice}
        </Text>
      ) : null}

      {state.status === 'loading' ? (
        <ActivityIndicator color={colors.textMuted} />
      ) : state.status === 'error' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAttempt((n) => n + 1)}
          style={styles.more}
        >
          <Text style={styles.moreText}>Não foi possível carregar os cards. Tentar de novo</Text>
        </Pressable>
      ) : (
        <View style={styles.list}>
          {state.cards.length === 0 ? (
            <Text style={styles.help}>Nenhum card neste tópico ainda.</Text>
          ) : null}
          {state.cards.map((card) =>
            editor?.cardId === card.id ? (
              <CardEditor
                key={card.id}
                editor={editor}
                busy={busy}
                onChange={setEditor}
                onSave={save}
                onCancel={() => setEditor(null)}
                onRemove={() => confirmRemove(card.id)}
              />
            ) : (
              <Pressable
                key={card.id}
                accessibilityRole="button"
                accessibilityHint="Editar ou excluir o card"
                disabled={busy}
                onPress={() => {
                  setNotice(null);
                  setEditor({
                    cardId: card.id,
                    front: card.front,
                    back: card.back,
                    attempted: false,
                  });
                }}
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              >
                <Text style={styles.front} numberOfLines={3}>
                  {card.front}
                </Text>
                <Text style={styles.back} numberOfLines={3}>
                  {card.back}
                </Text>
                <Text style={styles.schedule}>{cardScheduleText(card, state.loadedAt)}</Text>
              </Pressable>
            ),
          )}
          {state.next !== null ? (
            <Pressable
              accessibilityRole="button"
              disabled={state.loadingMore}
              onPress={loadMore}
              style={({ pressed }) => [styles.more, pressed && styles.pressed]}
            >
              <Text style={styles.moreText}>
                {state.loadingMore
                  ? 'Carregando…'
                  : state.moreFailed
                    ? 'Não foi possível carregar. Tentar de novo'
                    : 'Carregar mais'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

function CardEditor({
  editor,
  busy,
  onChange,
  onSave,
  onCancel,
  onRemove,
}: {
  readonly editor: Editor;
  readonly busy: boolean;
  readonly onChange: (editor: Editor) => void;
  readonly onSave: (editor: Editor) => void;
  readonly onCancel: () => void;
  /** Só na edição. */
  readonly onRemove?: () => void;
}) {
  const frontMissing = editor.attempted && editor.front.trim() === '';
  const backMissing = editor.attempted && editor.back.trim() === '';
  const reveal = useRevealAboveKeyboard();
  const containerRef = useRef<HostInstance>(null);
  // Ao focar um campo, os dois lados e os botões ficam acima do teclado (não só o cursor).
  const revealForm = () => reveal(containerRef.current);
  return (
    <View ref={containerRef} style={styles.editor} collapsable={false}>
      <CardInput
        label="Frente (pergunta)"
        value={editor.front}
        placeholder="Ex.: O que diz o teorema do confronto?"
        error={frontMissing ? 'Escreva a pergunta.' : undefined}
        disabled={busy}
        onFocus={revealForm}
        onChangeText={(front) => onChange({ ...editor, front })}
      />
      <CardInput
        label="Verso (resposta)"
        value={editor.back}
        placeholder="A resposta, curta"
        error={backMissing ? 'Escreva a resposta.' : undefined}
        disabled={busy}
        onFocus={revealForm}
        onChangeText={(back) => onChange({ ...editor, back })}
      />
      <View style={styles.editorActions}>
        <EditorButton
          label={editor.cardId === null ? 'Salvar card' : 'Salvar'}
          primary
          disabled={busy}
          onPress={() => onSave(editor)}
        />
        <EditorButton label="Cancelar" disabled={busy} onPress={onCancel} />
      </View>
      {onRemove !== undefined ? (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={onRemove}
          style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
        >
          <Text style={styles.removeText}>Excluir card</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function CardInput({
  label,
  value,
  placeholder,
  error,
  disabled,
  onFocus,
  onChangeText,
}: {
  readonly label: string;
  readonly value: string;
  readonly placeholder: string;
  readonly error: string | undefined;
  readonly disabled: boolean;
  readonly onFocus: () => void;
  readonly onChangeText: (text: string) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        multiline
        textAlignVertical="top"
        autoCapitalize="sentences"
        onFocus={onFocus}
        maxLength={MAX_CARD_TEXT}
        editable={!disabled}
        accessibilityLabel={label}
        style={[styles.input, error !== undefined && styles.inputError]}
      />
      {error !== undefined ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function EditorButton({
  label,
  primary = false,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly primary?: boolean;
  readonly disabled: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.primary : styles.secondary,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonLabel, primary ? styles.primaryLabel : styles.secondaryLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.md,
  },
  title: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
  },
  help: {
    fontSize: 14,
    color: colors.textMuted,
  },
  notice: {
    fontSize: 14,
    color: colors.success,
  },
  addButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  addText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  list: {
    gap: spacing.sm,
  },
  card: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
  },
  front: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text,
  },
  back: {
    fontSize: 15,
    color: colors.text,
  },
  schedule: {
    fontSize: 13,
    color: colors.textMuted,
  },
  editor: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  input: {
    minHeight: 64,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  inputError: {
    borderColor: colors.danger,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  editorActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  button: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
  },
  primary: {
    backgroundColor: colors.primary,
  },
  secondary: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  buttonLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  primaryLabel: {
    color: colors.onPrimary,
  },
  secondaryLabel: {
    color: colors.text,
  },
  remove: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  removeText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.danger,
  },
  more: {
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  moreText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  pressed: {
    opacity: 0.6,
  },
});
