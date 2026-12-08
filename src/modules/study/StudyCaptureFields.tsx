import { StyleSheet, Text, TextInput, View } from 'react-native';

import { colors, radius, spacing } from '@/components/theme';

import type { StudyCaptureDraft } from './studyCapture';
import { summaryCounterText } from './studyCapture';
import type { AutosaveStatus } from './useDraftAutosave';

type CaptureField = keyof StudyCaptureDraft;

/** Perguntas de ancoragem da spec (3.1), na ordem. */
const ANCHORS: readonly { readonly field: CaptureField; readonly question: string }[] = [
  { field: 'looksLike', question: 'Com o que isso se parece?' },
  { field: 'whyExists', question: 'Por que isso existe?' },
  { field: 'whereBreaks', question: 'Onde essa regra/conceito quebra?' },
];

const REQUIRED_MESSAGE: Partial<Record<CaptureField, string>> = {
  blankSummary: 'Escreva o Resumo em Branco para concluir.',
  feynmanExplanation: 'Escreva a Explicação Feynman para concluir.',
};

const AUTOSAVE_TEXT: Readonly<Record<AutosaveStatus, string | null>> = {
  idle: null,
  saving: 'Salvando rascunho…',
  saved: 'Rascunho salvo',
  error: 'Não foi possível salvar o rascunho. Ele será salvo de novo na próxima alteração.',
};

const MAX_TEXT = 10_000;
const MAX_ANCHOR = 2_000;

interface StudyCaptureProps {
  readonly draft: StudyCaptureDraft;
  readonly onChange: (draft: StudyCaptureDraft) => void;
  /** Campos obrigatórios vazios (só depois de tentar concluir). */
  readonly missing: ReadonlySet<CaptureField>;
  readonly autosave: AutosaveStatus;
  readonly disabled: boolean;
}

/**
 * Captura Ativa (spec 3.2, etapa 1): Resumo em Branco e Explicação Feynman, obrigatórios para
 * concluir, e as três perguntas de ancoragem, opcionais. Nada de resumos anteriores aqui: o
 * Resumo em Branco é escrito de memória.
 */
export function StudyCapture({ draft, onChange, missing, autosave, disabled }: StudyCaptureProps) {
  function set(field: CaptureField, text: string) {
    onChange({ ...draft, [field]: text });
  }
  const autosaveText = AUTOSAVE_TEXT[autosave];

  return (
    <View style={styles.capture}>
      <CaptureInput
        title="Resumo em Branco"
        help="Sem consultar o material, escreva de memória o que você aprendeu. As lacunas mostram o que revisar."
        value={draft.blankSummary}
        onChangeText={(text) => set('blankSummary', text)}
        placeholder="O que eu lembro…"
        footer={summaryCounterText(draft.blankSummary)}
        error={missing.has('blankSummary') ? REQUIRED_MESSAGE.blankSummary : undefined}
        disabled={disabled}
        tall
      />
      <CaptureInput
        title="Explicação Feynman"
        help="Explique como para alguém que nunca viu o assunto: palavras simples, uma analogia e um exemplo prático."
        value={draft.feynmanExplanation}
        onChangeText={(text) => set('feynmanExplanation', text)}
        placeholder="É como se…"
        error={missing.has('feynmanExplanation') ? REQUIRED_MESSAGE.feynmanExplanation : undefined}
        disabled={disabled}
        tall
      />

      <View style={styles.anchors}>
        <Text style={styles.sectionTitle}>Perguntas de ancoragem</Text>
        <Text style={styles.help}>Opcionais: ligam o assunto ao que você já sabe.</Text>
        {ANCHORS.map(({ field, question }) => (
          <CaptureInput
            key={field}
            label={question}
            value={draft[field]}
            onChangeText={(text) => set(field, text)}
            placeholder="Opcional"
            maxLength={MAX_ANCHOR}
            disabled={disabled}
          />
        ))}
      </View>

      {autosaveText !== null ? (
        <Text
          style={[styles.autosave, autosave === 'error' && styles.autosaveError]}
          accessibilityLiveRegion="polite"
        >
          {autosaveText}
        </Text>
      ) : null}
    </View>
  );
}

function CaptureInput({
  title,
  label,
  help,
  value,
  onChangeText,
  placeholder,
  footer,
  error,
  disabled,
  tall = false,
  maxLength = MAX_TEXT,
}: {
  /** Título de seção (campos principais). */
  readonly title?: string;
  /** Rótulo pequeno (perguntas de ancoragem). */
  readonly label?: string;
  readonly help?: string;
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly placeholder: string;
  readonly footer?: string;
  readonly error?: string;
  readonly disabled: boolean;
  readonly tall?: boolean;
  readonly maxLength?: number;
}) {
  const name = title ?? label ?? '';
  return (
    <View style={styles.field}>
      {title !== undefined ? <Text style={styles.sectionTitle}>{title}</Text> : null}
      {label !== undefined ? <Text style={styles.label}>{label}</Text> : null}
      {help !== undefined ? <Text style={styles.help}>{help}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        multiline
        textAlignVertical="top"
        autoCapitalize="sentences"
        maxLength={maxLength}
        editable={!disabled}
        accessibilityLabel={name}
        style={[
          styles.input,
          tall ? styles.tall : styles.short,
          error !== undefined && styles.inputError,
        ]}
      />
      {footer !== undefined ? <Text style={styles.footer}>{footer}</Text> : null}
      {error !== undefined ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/** Textos de um bloco concluído (somente leitura; Reabrir libera a edição). */
export function StudyCaptureView({ draft }: { readonly draft: StudyCaptureDraft }) {
  const anchors = ANCHORS.filter(({ field }) => draft[field].trim() !== '');
  return (
    <View style={styles.capture}>
      <ReadOnlyBlock title="Resumo em Branco" text={draft.blankSummary} />
      <ReadOnlyBlock title="Explicação Feynman" text={draft.feynmanExplanation} />
      {anchors.map(({ field, question }) => (
        <ReadOnlyBlock key={field} title={question} text={draft[field]} small />
      ))}
    </View>
  );
}

function ReadOnlyBlock({
  title,
  text,
  small = false,
}: {
  readonly title: string;
  readonly text: string;
  readonly small?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={small ? styles.label : styles.sectionTitle}>{title}</Text>
      <Text style={styles.readOnly}>{text.trim() === '' ? '—' : text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  capture: {
    gap: spacing.xl,
  },
  anchors: {
    gap: spacing.md,
  },
  field: {
    gap: spacing.xs,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: colors.text,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
  },
  help: {
    fontSize: 14,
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
    lineHeight: 22,
    color: colors.text,
  },
  tall: {
    minHeight: 160,
  },
  short: {
    minHeight: 64,
  },
  inputError: {
    borderColor: colors.danger,
  },
  footer: {
    fontSize: 13,
    color: colors.textMuted,
  },
  error: {
    fontSize: 13,
    color: colors.danger,
  },
  autosave: {
    fontSize: 13,
    textAlign: 'center',
    color: colors.textMuted,
  },
  autosaveError: {
    color: colors.danger,
  },
  readOnly: {
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
});
