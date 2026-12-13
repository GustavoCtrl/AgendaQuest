import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { XpFeedback } from '@/components/gamification/XpFeedback';
import { colors, radius, spacing } from '@/components/theme';
import type { AgendaEvent } from '@/core/agenda/types';
import { isAppError } from '@/core/errors';
import type { XpChange } from '@/core/gamification/eventXp';
import { moduleDefinition } from '@/core/modules/registry';
import type { FocusPanelProps } from '@/core/modules/types';
import type { EpochMs } from '@/core/types/primitives';

import { FlashcardSection } from './FlashcardSection';
import { NO_CARDS_HINT, reviewPlanText } from './flashcardText';
import type { StudyBlockDetails, StudyBlockState } from './studyBlocks';
import { StudyCapture, StudyCaptureView } from './StudyCaptureFields';
import type { StudyCaptureDraft } from './studyCapture';
import { captureIssues, draftFromContent } from './studyCapture';
import {
  elapsedSec,
  formatMinutes,
  formatStopwatch,
  TIMER_BUTTON_LABEL,
  timerPhase,
  topicHistoryText,
} from './studyTimer';
import { useDraftAutosave } from './useDraftAutosave';
import { useStudyBlockService } from './useStudyRepositories';

type LoadState =
  | { readonly status: 'loading' }
  | {
      readonly status: 'ready';
      readonly details: StudyBlockDetails;
      /** Texto do histórico, montado ao carregar ("última em 2 de dez." depende do ano atual). */
      readonly historyText: string | null;
      /** Textos da Captura Ativa como estão na tela (o autosave grava em seguida). */
      readonly draft: StudyCaptureDraft;
    }
  | { readonly status: 'error' };

const MS_PER_MIN = 60_000;
const TICK_MS = 1000;

/**
 * Painel do bloco de estudo no Modo Foco (spec 3.1): disciplina e tópico, histórico leve do tópico,
 * cronômetro Iniciar/Pausar/Retomar, Captura Ativa (Resumo em Branco, Feynman, âncoras) com
 * autosave, e Concluir/Pular/Reabrir. O tempo é calculado a partir de instantes gravados, então
 * continua certo se o app for fechado com o cronômetro rodando.
 */
export function StudyFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const service = useStudyBlockService();
  const [attempt, setAttempt] = useState(0);
  /** Guardado com a chave da carga: chave diferente = ainda carregando. */
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly state: LoadState } | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  /** XP da última ação ("+35 XP..." ao concluir); null = nada a mostrar. */
  const [xp, setXp] = useState<XpChange | null>(null);
  /** A revisão marcada ao concluir ("Revisão marcada para amanhã, 19:00."); null = nada. */
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  /** Já tentou concluir: mostra os campos obrigatórios vazios. */
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const busyRef = useRef(false);

  const key = `${event.id}#${attempt}`;
  const state: LoadState = loaded?.key === key ? loaded.state : { status: 'loading' };

  const autosave = useDraftAutosave(async (draft: StudyCaptureDraft) => {
    await service.saveDraft(event.id, draft);
  });

  useEffect(() => {
    let active = true;
    Promise.all([service.details(event.id), service.content(event.id)]).then(
      ([details, content]) => {
        if (!active) return;
        if (details === null) {
          setLoaded({ key, state: { status: 'error' } });
          return;
        }
        const { history } = details;
        const historyText =
          history === null ? null : topicHistoryText(history, Date.now() as EpochMs);
        const draft = draftFromContent(content);
        setLoaded({ key, state: { status: 'ready', details, historyText, draft } });
      },
      () => {
        if (active) setLoaded({ key, state: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [service, event.id, key]);

  /** O texto mudou: mostra na hora e grava depois de uma pausa na digitação. */
  function changeDraft(draft: StudyCaptureDraft) {
    setLoaded((previous) =>
      previous?.state.status === 'ready'
        ? { ...previous, state: { ...previous.state, draft } }
        : previous,
    );
    autosave.change(draft);
  }

  /** Grava uma ação e mostra o evento e a sessão como ficaram no banco. */
  async function run<R extends StudyBlockState>(
    action: () => Promise<R | null>,
    after?: (result: R) => void,
  ) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    setXp(null);
    setReviewNotice(null);
    try {
      const result = await action();
      if (result === null) {
        onEventChange(null);
        return;
      }
      setLoaded((previous) =>
        previous?.state.status === 'ready'
          ? {
              ...previous,
              state: {
                ...previous.state,
                details: { ...previous.state.details, session: result.session },
              },
            }
          : previous,
      );
      setXp(result.xp);
      onEventChange(result.event);
      after?.(result);
    } catch (error) {
      if (
        isAppError(error, 'validation') &&
        error.issues.some((issue) => issue.field === 'status')
      ) {
        Alert.alert('Este bloco já foi encerrado', 'Reabra o bloco para estudar de novo.');
        setAttempt((n) => n + 1);
      } else {
        Alert.alert('Não foi possível salvar', 'Tente novamente.');
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function start() {
    void run(
      () => service.startTimer(event.id),
      (result) => {
        setNotice(pausedNotice(result.pausedTitles));
      },
    );
  }

  /** Concluir: exige Resumo em Branco e Feynman; grava o texto final junto com a conclusão. */
  function conclude(draft: StudyCaptureDraft) {
    if (captureIssues(draft).length > 0) {
      setAttempted(true);
      return;
    }
    void run(
      async () => {
        await autosave.settle();
        return service.conclude(event.id, draft);
      },
      (result) => {
        setAttempted(false);
        setReviewNotice(
          result.review.change === 'none'
            ? NO_CARDS_HINT
            : reviewPlanText(result.review, Date.now() as EpochMs),
        );
      },
    );
  }

  if (state.status === 'loading') {
    return <ActivityIndicator color={colors.textMuted} style={styles.loading} />;
  }
  if (state.status === 'error') {
    return (
      <View style={styles.message}>
        <Text style={styles.muted}>Não foi possível carregar o bloco de estudo.</Text>
        <ActionButton label="Tentar de novo" onPress={() => setAttempt((n) => n + 1)} />
      </View>
    );
  }

  const { details, draft } = state;
  const open = event.status === 'scheduled' || event.status === 'in_progress';
  const concluded = details.session.studiedAt !== null;
  const phase = timerPhase(details.session);
  const missing = new Set(
    attempted ? captureIssues(draft).map((issue) => issue.field as keyof StudyCaptureDraft) : [],
  );

  return (
    <View style={styles.panel}>
      <TopicHeader event={event} details={details} historyText={state.historyText} />

      <View style={styles.timerBox}>
        {concluded ? (
          <StudiedTime details={details} />
        ) : (
          <>
            <Stopwatch details={details} />
            <Text style={styles.muted}>
              Planejado: {formatMinutes((event.endAt - event.startAt) / MS_PER_MIN)}
            </Text>
          </>
        )}
        {open && !concluded ? (
          <ActionButton
            label={TIMER_BUTTON_LABEL[phase]}
            primary
            disabled={busy}
            onPress={
              phase === 'running' ? () => void run(() => service.pauseTimer(event.id)) : start
            }
          />
        ) : null}
        {notice !== null ? <Text style={styles.notice}>{notice}</Text> : null}
      </View>

      {open && !concluded ? (
        <>
          <StudyCapture
            draft={draft}
            onChange={changeDraft}
            missing={missing}
            autosave={autosave.status}
            disabled={busy}
          />
          {details.target !== null ? (
            <FlashcardSection topicId={details.target.topic.id} event={event} open />
          ) : null}
          <XpFeedback change={xp} />
          <View style={styles.actions}>
            <ActionButton
              label="Concluir"
              primary
              grow
              disabled={busy}
              onPress={() => conclude(draft)}
            />
            <ActionButton
              label="Pular"
              grow
              disabled={busy}
              onPress={() => void run(() => service.skip(event.id))}
            />
          </View>
        </>
      ) : (
        <>
          {concluded ? <StudyCaptureView draft={draft} /> : null}
          <XpFeedback change={xp} />
          {reviewNotice !== null ? (
            <Text style={styles.reviewNotice} accessibilityLiveRegion="polite">
              {reviewNotice}
            </Text>
          ) : null}
          {details.target !== null ? (
            <FlashcardSection topicId={details.target.topic.id} event={event} open={false} />
          ) : null}
          <ActionButton
            label="Reabrir"
            disabled={busy}
            onPress={() => void run(() => service.reopen(event.id))}
          />
        </>
      )}
    </View>
  );
}

function pausedNotice(titles: readonly string[]): string | null {
  if (titles.length === 0) return null;
  if (titles.length === 1) return `O cronômetro de "${titles[0]}" foi pausado.`;
  return 'Os cronômetros de outros blocos foram pausados.';
}

function TopicHeader({
  event,
  details,
  historyText,
}: {
  readonly event: AgendaEvent;
  readonly details: StudyBlockDetails;
  readonly historyText: string | null;
}) {
  const { appearance } = moduleDefinition(event.moduleType);
  const { target } = details;
  return (
    <View style={[styles.header, { borderLeftColor: appearance.accent }]}>
      <Text style={styles.subject}>{target?.subject.name ?? 'Disciplina excluída'}</Text>
      <Text style={styles.topic} accessibilityRole="header">
        {target?.topic.title ?? 'Tópico excluído'}
      </Text>
      {historyText !== null ? <Text style={styles.history}>{historyText}</Text> : null}
    </View>
  );
}

/** Tempo de um bloco concluído; sem cronômetro, a duração planejada marcada "(planejado)". */
function StudiedTime({ details }: { readonly details: StudyBlockDetails }) {
  const { durationSec, durationIsPlanned } = details.session;
  const text = durationIsPlanned ? formatMinutes(durationSec / 60) : formatStopwatch(durationSec);
  return (
    <View>
      <Text style={styles.stopwatch} accessibilityLabel={`Tempo estudado: ${text}`}>
        {text}
      </Text>
      <Text style={styles.muted}>
        {durationIsPlanned ? 'Tempo estudado (planejado)' : 'Tempo estudado'}
      </Text>
    </View>
  );
}

/** Tempo estudado; enquanto roda, redesenha a cada segundo a partir do instante gravado. */
function Stopwatch({ details }: { readonly details: StudyBlockDetails }) {
  const { session } = details;
  const running = session.timerStartedAt !== null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, TICK_MS);
    const first = setTimeout(tick, 0);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [running]);

  const text = formatStopwatch(elapsedSec(session, now as EpochMs));
  return (
    <Text style={styles.stopwatch} accessibilityLabel={`Tempo estudado: ${text}`}>
      {text}
    </Text>
  );
}

function ActionButton({
  label,
  primary = false,
  grow = false,
  disabled = false,
  onPress,
}: {
  readonly label: string;
  readonly primary?: boolean;
  /** Divide a linha com outros botões. */
  readonly grow?: boolean;
  readonly disabled?: boolean;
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
        grow && styles.grow,
        primary ? styles.primary : styles.secondary,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      <Text style={[styles.label, primary ? styles.primaryLabel : styles.secondaryLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: spacing.xl,
  },
  loading: {
    paddingVertical: spacing.xl,
  },
  message: {
    alignItems: 'center',
    gap: spacing.md,
  },
  muted: {
    fontSize: 14,
    textAlign: 'center',
    color: colors.textMuted,
  },
  header: {
    gap: spacing.xs,
    paddingLeft: spacing.md,
    borderLeftWidth: 3,
  },
  history: {
    fontSize: 14,
    color: colors.textMuted,
  },
  subject: {
    fontSize: 14,
    color: colors.textMuted,
  },
  topic: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.text,
  },
  timerBox: {
    alignItems: 'stretch',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  stopwatch: {
    fontSize: 48,
    fontWeight: '300',
    textAlign: 'center',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  notice: {
    fontSize: 13,
    textAlign: 'center',
    color: colors.textMuted,
  },
  reviewNotice: {
    fontSize: 15,
    textAlign: 'center',
    color: colors.text,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  grow: {
    flex: 1,
  },
  button: {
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
  dimmed: {
    opacity: 0.6,
  },
  label: {
    fontSize: 16,
    fontWeight: '600',
  },
  primaryLabel: {
    color: colors.onPrimary,
  },
  secondaryLabel: {
    color: colors.text,
  },
});
