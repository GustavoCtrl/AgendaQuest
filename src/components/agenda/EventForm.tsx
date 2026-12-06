import { Stack } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { EventDraft } from '@/core/agenda/eventDraft';
import { changeDraftEnd, changeDraftStart, draftFieldsToValidate } from '@/core/agenda/eventDraft';
import { validateEventFields } from '@/core/agenda/eventValidation';
import type { ModuleKind } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';

import { DateTimeField } from '../form/DateTimeField';
import { colors, MODULE_APPEARANCE, radius, spacing } from '../theme';
import { messagesByField } from '../validationMessages';

interface EventFormProps {
  /** Título do cabeçalho ("Novo evento", "Editar evento"). */
  readonly screenTitle: string;
  readonly initialDraft: EventDraft;
  /** Módulo e tipo do evento: definem a validação e o rótulo do módulo (não mudam aqui). */
  readonly moduleKind: ModuleKind;
  /**
   * Grava o rascunho já validado. Quem chama decide para onde navegar. Se lançar, o formulário
   * avisa e libera o botão de novo.
   */
  readonly onSubmit: (draft: EventDraft) => Promise<void>;
  /** Abrir o título com o teclado (criação) ou não (edição, para ver o evento primeiro). */
  readonly autoFocusTitle?: boolean;
  /** Conteúdo extra no fim do formulário (ex.: botão de excluir na edição). */
  readonly footer?: ReactNode;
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
}: EventFormProps) {
  const headerHeight = useHeaderHeight();
  const [draft, setDraft] = useState(initialDraft);
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const savingRef = useRef(false);

  const issues = validateEventFields(draftFieldsToValidate(draft, moduleKind));
  const errors = attempted ? messagesByField(issues) : {};
  const appearance = MODULE_APPEARANCE[moduleKind.moduleType];

  async function save() {
    if (savingRef.current) return;
    setAttempted(true);
    if (issues.length > 0) return;

    savingRef.current = true;
    setSaving(true);
    try {
      await onSubmit(draft);
    } catch (error) {
      savingRef.current = false;
      setSaving(false);
      // Validação já foi feita acima; aqui só chega algo inesperado (ex.: falha do banco).
      if (!isAppError(error, 'validation')) {
        Alert.alert(
          'Não foi possível salvar',
          'As alterações não foram gravadas. Tente novamente.',
        );
      }
    }
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: screenTitle,
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: saving }}
              disabled={saving}
              hitSlop={8}
              onPress={save}
              style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
            >
              <Text style={[styles.headerButtonText, saving && styles.disabledText]}>Salvar</Text>
            </Pressable>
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
          <View style={styles.field}>
            <Text style={styles.label}>Título</Text>
            <TextInput
              value={draft.title}
              onChangeText={(title) => setDraft((current) => ({ ...current, title }))}
              placeholder="Ex.: Consulta, reunião, pagar conta"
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

          <View style={styles.moduleRow}>
            <View style={[styles.moduleDot, { backgroundColor: appearance.accent }]} />
            <Text style={styles.moduleText}>Módulo: {appearance.label}</Text>
          </View>

          {footer}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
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
  headerButton: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  headerButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.primary,
  },
  disabledText: {
    color: colors.textMuted,
  },
  pressed: {
    opacity: 0.6,
  },
});
