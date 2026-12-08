import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import type { SearchPickerLabels } from '@/components/SearchPicker';
import { SearchPicker } from '@/components/SearchPicker';
import { colors, radius, spacing } from '@/components/theme';
import { isAppError } from '@/core/errors';

import type { StudySubject, StudyTopic, StudyTopicId } from './types';
import { useStudySubjectRepository, useStudyTopicRepository } from './useStudyRepositories';

/** Disciplina e tópico escolhidos no formulário (ainda podem faltar). */
export interface StudyTargetDraft {
  readonly subject: StudySubject | null;
  readonly topic: StudyTopic | null;
}

export const EMPTY_STUDY_TARGET: StudyTargetDraft = { subject: null, topic: null };

/** "Cálculo — Derivadas": título do bloco quando a pessoa não escreve um. */
export function studyBlockTitle({ subject, topic }: StudyTargetDraft): string | null {
  return subject === null || topic === null ? null : `${subject.name} — ${topic.title}`;
}

const SUBJECT_LABELS: SearchPickerLabels = {
  title: 'Escolher disciplina',
  placeholder: 'Buscar ou criar (ex.: Cálculo)',
  empty: 'Nenhuma disciplina ainda. Digite um nome para criar.',
};

function topicLabels(subject: StudySubject): SearchPickerLabels {
  return {
    title: `Tópico de ${subject.name}`,
    placeholder: 'Buscar ou criar (ex.: Derivadas)',
    empty: 'Nenhum tópico nesta disciplina ainda. Digite um nome para criar.',
  };
}

const subjectName = (subject: StudySubject) => subject.name;
const topicTitle = (topic: StudyTopic) => topic.title;

type OpenPicker =
  | { readonly kind: 'subject'; readonly items: readonly StudySubject[] }
  | {
      readonly kind: 'topic';
      readonly subject: StudySubject;
      readonly items: readonly StudyTopic[];
    };

interface StudyTargetFieldProps {
  readonly value: StudyTargetDraft;
  readonly onChange: (value: StudyTargetDraft) => void;
  /** Já tentou salvar: mostra o que falta escolher. */
  readonly showErrors: boolean;
  /** Bloco concluído: o tópico fica fixo (só mostra). */
  readonly locked: boolean;
}

/**
 * Disciplina e Tópico de um bloco de estudo, no topo do formulário. Cada um abre uma janela de
 * busca que também cria; trocar a disciplina limpa o tópico (ele pertence a uma disciplina).
 */
export function StudyTargetField({ value, onChange, showErrors, locked }: StudyTargetFieldProps) {
  const subjects = useStudySubjectRepository();
  const topics = useStudyTopicRepository();
  const [picker, setPicker] = useState<OpenPicker | null>(null);

  function openSubjects() {
    subjects.list().then(
      (items) => setPicker({ kind: 'subject', items }),
      () => Alert.alert('Não foi possível abrir as disciplinas', 'Tente novamente.'),
    );
  }

  function openTopics(subject: StudySubject) {
    topics.listBySubject(subject.id).then(
      (items) => setPicker({ kind: 'topic', subject, items }),
      () => Alert.alert('Não foi possível abrir os tópicos', 'Tente novamente.'),
    );
  }

  function chooseSubject(subject: StudySubject) {
    setPicker(null);
    if (subject.id === value.subject?.id) return;
    onChange({ subject, topic: null });
    // Próximo passo natural: já abre os tópicos da disciplina escolhida.
    openTopics(subject);
  }

  function chooseTopic(subject: StudySubject, topic: StudyTopic) {
    setPicker(null);
    onChange({ subject, topic });
  }

  async function createSubject(name: string): Promise<boolean> {
    try {
      chooseSubject(await subjects.create({ name }));
      return true;
    } catch (error) {
      // Nome já usado (lista desatualizada nesta janela): usa a disciplina que existe.
      const existing = isAppError(error, 'duplicate_name') ? await subjects.findByName(name) : null;
      if (existing !== null) {
        chooseSubject(existing);
        return true;
      }
      Alert.alert('Não foi possível criar a disciplina', 'Tente novamente.');
      return false;
    }
  }

  async function createTopic(subject: StudySubject, title: string): Promise<boolean> {
    try {
      chooseTopic(subject, await topics.create({ subjectId: subject.id, title }));
      return true;
    } catch (error) {
      const existing = isAppError(error, 'duplicate_name')
        ? await topics.getById(error.existingId as StudyTopicId)
        : null;
      if (existing !== null) {
        chooseTopic(subject, existing);
        return true;
      }
      Alert.alert('Não foi possível criar o tópico', 'Tente novamente.');
      return false;
    }
  }

  if (locked) {
    return (
      <View style={styles.field}>
        <Text style={styles.label}>Disciplina e tópico</Text>
        <Text style={styles.lockedValue}>{studyBlockTitle(value) ?? 'Tópico excluído'}</Text>
        <Text style={styles.hint}>Bloco concluído: o tópico não muda mais.</Text>
      </View>
    );
  }

  const { subject, topic } = value;
  return (
    <>
      <SelectRow
        label="Disciplina"
        value={subject?.name ?? null}
        placeholder="Escolher disciplina"
        error={showErrors && subject === null ? 'Escolha a disciplina.' : null}
        onPress={openSubjects}
      />
      <SelectRow
        label="Tópico"
        value={topic?.title ?? null}
        placeholder={subject === null ? 'Escolha a disciplina primeiro' : 'Escolher tópico'}
        disabled={subject === null}
        error={showErrors && subject !== null && topic === null ? 'Escolha o tópico.' : null}
        onPress={() => {
          if (subject !== null) openTopics(subject);
        }}
      />

      {picker?.kind === 'subject' ? (
        <SearchPicker
          visible
          items={picker.items}
          nameOf={subjectName}
          labels={SUBJECT_LABELS}
          onPick={chooseSubject}
          onCreate={createSubject}
          onClose={() => setPicker(null)}
        />
      ) : null}
      {picker?.kind === 'topic' ? (
        <SearchPicker
          visible
          items={picker.items}
          nameOf={topicTitle}
          labels={topicLabels(picker.subject)}
          onPick={(picked) => chooseTopic(picker.subject, picked)}
          onCreate={(title) => createTopic(picker.subject, title)}
          onClose={() => setPicker(null)}
        />
      ) : null}
    </>
  );
}

/** Campo que parece um input, mas abre uma janela de escolha. */
function SelectRow({
  label,
  value,
  placeholder,
  error,
  disabled = false,
  onPress,
}: {
  readonly label: string;
  readonly value: string | null;
  readonly placeholder: string;
  readonly error: string | null;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? placeholder}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.select,
          error !== null && styles.selectError,
          (pressed || disabled) && styles.dimmed,
        ]}
      >
        <Text style={[styles.selectText, value === null && styles.placeholder]} numberOfLines={1}>
          {value ?? placeholder}
        </Text>
        <Text style={styles.chevron}>›</Text>
      </Pressable>
      {error !== null ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    gap: spacing.xs,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textMuted,
  },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  selectError: {
    borderColor: colors.danger,
  },
  selectText: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
  },
  placeholder: {
    color: colors.textMuted,
  },
  chevron: {
    fontSize: 20,
    color: colors.textMuted,
  },
  dimmed: {
    opacity: 0.6,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  lockedValue: {
    fontSize: 16,
    color: colors.text,
  },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
  },
});
