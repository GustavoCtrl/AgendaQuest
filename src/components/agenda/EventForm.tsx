import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { EventDraft } from '@/core/agenda/eventDraft';
import { changeDraftEnd, changeDraftStart, draftFieldsToValidate } from '@/core/agenda/eventDraft';
import { validateEventFields } from '@/core/agenda/eventValidation';
import { recurrenceIssues } from '@/core/agenda/recurrence';
import type { ModuleKind } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { NewEventType } from '@/core/modules/registry';
import {
  moduleDefinition,
  moduleKindLabel,
  recurrenceForTypeChange,
  titlePlaceholder,
} from '@/core/modules/registry';
import type { ModuleEventForm } from '@/core/modules/types';

import { DateTimeField } from '../form/DateTimeField';
import { HeaderTextButton } from '../HeaderTextButton';
import { SegmentedControl } from '../SegmentedControl';
import { colors, radius, spacing } from '../theme';
import { messagesByField } from '../validationMessages';
import { RecurrenceField } from './RecurrenceField';

interface EventFormProps {
  /** Título do cabeçalho ("Novo evento", "Editar evento"). */
  readonly screenTitle: string;
  readonly initialDraft: EventDraft;
  /** Módulo e tipo do evento: definem a validação e o rótulo do módulo (não mudam aqui). */
  readonly moduleKind: ModuleKind;
  /**
   * Grava o rascunho já validado. Quem chama decide para onde navegar. 'cancelled' = a pessoa
   * desistiu (ex.: cancelou a pergunta "Só este / Este e os próximos"): o formulário continua
   * aberto e o botão volta. Se lançar, o formulário avisa e libera o botão de novo.
   */
  readonly onSubmit: (draft: EventDraft) => Promise<'saved' | 'cancelled'>;
  /** Abrir o título com o teclado (criação) ou não (edição, para ver o evento primeiro). */
  readonly autoFocusTitle?: boolean;
  /** Conteúdo extra no fim do formulário (ex.: botão de excluir na edição). */
  readonly footer?: ReactNode;
  /**
   * Tipos que a pessoa pode escolher (só na criação). Sem isso o tipo é fixo e aparece como
   * "Tipo: Saúde · Treino" no fim do formulário.
   */
  readonly typeChoices?: {
    readonly options: readonly NewEventType[];
    readonly onChange: (moduleKind: NewEventType['moduleKind']) => void;
  };
  /** Campos e regras do módulo (src/modules/eventForms): seção extra no topo e título padrão. */
  readonly moduleForm?: Pick<ModuleEventForm, 'section' | 'valid' | 'titleFallback'>;
  /** Mostra "Repetir" (criação nos tipos que aceitam repetição; edição de uma repetição). */
  readonly allowRecurrence?: boolean;
}

/**
 * Formulário de evento compartilhado entre criação e edição. Os erros aparecem depois da primeira
 * tentativa de salvar e se atualizam enquanto a pessoa corrige.
 */
export function EventForm({
  screenTitle,
  initialDraft,
  moduleKind,
  onSubmit,
  autoFocusTitle = false,
  footer,
  typeChoices,
  moduleForm,
  allowRecurrence = false,
}: EventFormProps) {
  const headerHeight = useHeaderHeight();
  const [draft, setDraft] = useState(initialDraft);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const savingRef = useRef(false);

  const titleFallback = moduleForm?.titleFallback ?? null;
  // Título igual ao padrão anterior acompanha a troca (ex.: novo tópico na edição);
  // título digitado à mão fica como está.
  const [lastFallback, setLastFallback] = useState(titleFallback);
  if (titleFallback !== lastFallback) {
    setLastFallback(titleFallback);
    if (lastFallback !== null && draft.title.trim() === lastFallback) {
      setDraft((d) => ({ ...d, title: titleFallback ?? '' }));
    }
  }
  // Título vazio com padrão do módulo (ex.: "Cálculo — Derivadas"): vale o padrão. Repetição
  // escolhida num tipo que não a aceita (trocou o tipo depois) não vale.
  const finalDraft: EventDraft = {
    ...draft,
    title: titleFallback !== null && draft.title.trim() === '' ? titleFallback : draft.title,
    recurrence: allowRecurrence ? draft.recurrence : null,
  };
  const issues = [
    ...validateEventFields(draftFieldsToValidate(finalDraft, moduleKind)),
    ...(finalDraft.recurrence === null
      ? []
      : recurrenceIssues(finalDraft.recurrence, finalDraft.startAt)),
  ];
  const errors = attempted ? messagesByField(issues) : {};
  const definition = moduleDefinition(moduleKind.moduleType);

  async function save() {
    if (savingRef.current) return;
    setAttempted(true);
    if (issues.length > 0 || moduleForm?.valid === false) return;

    savingRef.current = true;
    setSaving(true);
    try {
      if ((await onSubmit(finalDraft)) === 'cancelled') {
        savingRef.current = false;
        setSaving(false);
      }
    } catch (error) {
      savingRef.current = false;
      setSaving(false);
      // Os campos já foram validados acima: aqui chega falha do banco ou algo que mudou nele
      // enquanto a tela estava aberta (ex.: o tópico escolhido foi excluído).
      Alert.alert(
        'Não foi possível salvar',
        isAppError(error, 'validation')
          ? 'Algum dado mudou enquanto você editava. Confira os campos e tente novamente.'
          : 'As alterações não foram gravadas. Tente novamente.',
      );
    }
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: screenTitle,
          headerRight: () => (
            <HeaderTextButton label="Salvar" onPress={() => void save()} disabled={saving} />
          ),
        }}
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {typeChoices !== undefined ? (
            <TypeChooser
              options={typeChoices.options}
              selected={moduleKind}
              onChange={(choice) => {
                // Medidas já vêm com "Mensal" marcado (editável); sair delas tira a sugestão.
                const from = findType(typeChoices.options, moduleKind);
                setDraft((current) => ({
                  ...current,
                  recurrence: allowRecurrence
                    ? recurrenceForTypeChange(from, choice, current.recurrence, current.startAt)
                    : current.recurrence,
                }));
                typeChoices.onChange(choice.moduleKind);
              }}
            />
          ) : null}

          {moduleForm?.section?.(attempted)}

          <View style={styles.field}>
            <Text style={styles.label}>Título</Text>
            <TextInput
              value={draft.title}
              onChangeText={(title) => setDraft((current) => ({ ...current, title }))}
              placeholder={titleFallback ?? titlePlaceholder(moduleKind)}
              placeholderTextColor={colors.textMuted}
              autoFocus={autoFocusTitle}
              autoCapitalize="sentences"
              returnKeyType="done"
              maxLength={200}
              accessibilityLabel="Título"
              style={[styles.input, errors.title !== undefined && styles.inputError]}
            />
            {errors.title !== undefined ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {errors.title}
              </Text>
            ) : null}
          </View>

          <DateTimeField
            label="Início"
            value={draft.startAt}
            onChange={(startAt) => setDraft((current) => changeDraftStart(current, startAt))}
            error={errors.startAt}
          />
          <DateTimeField
            label="Fim"
            value={draft.endAt}
            onChange={(endAt) => setDraft((current) => changeDraftEnd(current, endAt))}
            error={errors.endAt}
          />

          {allowRecurrence ? (
            <RecurrenceField
              value={draft.recurrence}
              startAt={draft.startAt}
              onChange={(recurrence) => setDraft((current) => ({ ...current, recurrence }))}
              errors={errors}
            />
          ) : null}

          <View style={styles.field}>
            <Text style={styles.label}>Notas</Text>
            <TextInput
              value={draft.notes}
              onChangeText={(notes) => setDraft((current) => ({ ...current, notes }))}
              placeholder="Opcional"
              placeholderTextColor={colors.textMuted}
              multiline
              textAlignVertical="top"
              maxLength={2000}
              accessibilityLabel="Notas"
              style={[styles.input, styles.notes]}
            />
          </View>

          {typeChoices === undefined ? (
            <View style={styles.moduleRow}>
              <View style={[styles.moduleDot, { backgroundColor: definition.appearance.accent }]} />
              <Text style={styles.moduleText}>Tipo: {moduleKindLabel(moduleKind)}</Text>
            </View>
          ) : null}

          {footer}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

/** "Tipo: Geral | Treino" no topo de "Novo evento". */
function TypeChooser({
  options,
  selected,
  onChange,
}: {
  readonly options: readonly NewEventType[];
  readonly selected: ModuleKind;
  readonly onChange: (choice: NewEventType) => void;
}) {
  const current = findType(options, selected);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>Tipo</Text>
      <SegmentedControl
        role="radio"
        accessibilityLabel="Tipo do evento"
        options={options.map((option) => ({ value: option.id, label: option.label }))}
        value={current?.id ?? ''}
        onChange={(id) => {
          const choice = options.find((option) => option.id === id);
          if (choice !== undefined) onChange(choice);
        }}
      />
    </View>
  );
}

function findType(
  options: readonly NewEventType[],
  { moduleType, kind }: ModuleKind,
): NewEventType | undefined {
  return options.find(
    (option) => option.moduleKind.moduleType === moduleType && option.moduleKind.kind === kind,
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  input: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    fontSize: 16,
    color: colors.text,
  },
  inputError: {
    borderColor: colors.danger,
  },
  notes: {
    minHeight: 96,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  moduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  moduleDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  moduleText: {
    fontSize: 13,
    color: colors.textMuted,
  },
});
