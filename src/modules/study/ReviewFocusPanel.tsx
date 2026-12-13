import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { XpFeedback } from '@/components/gamification/XpFeedback';
import { colors, radius, spacing } from '@/components/theme';
import { isAppError } from '@/core/errors';
import type { XpChange } from '@/core/gamification/eventXp';
import { moduleDefinition } from '@/core/modules/registry';
import type { FocusPanelProps } from '@/core/modules/types';
import type { EpochMs } from '@/core/types/primitives';

import { ActionButton } from './ActionButton';
import { intervalText, rememberedText, reviewPlanText } from './flashcardText';
import type { ReviewDetails, ReviewState } from './reviewService';
import { nextIntervals } from './spacedRepetition';
import type { Flashcard, ReviewRating } from './types';
import { REVIEW_RATING } from './types';
import type { QueueItem, ReviewProgress } from './reviewQueue';
import { afterRating, progressText, startQueue } from './reviewQueue';
import { useReviewService } from './useStudyRepositories';

interface Ready extends ReviewProgress {
  readonly details: ReviewDetails;
}

type LoadState =
  | { readonly status: 'loading' }
  | ({ readonly status: 'ready' } & Ready)
  | { readonly status: 'error' };

const RATINGS: readonly { readonly rating: ReviewRating; readonly label: string }[] = [
  { rating: REVIEW_RATING.again, label: 'Errei' },
  { rating: REVIEW_RATING.hard, label: 'Difícil' },
  { rating: REVIEW_RATING.good, label: 'Bom' },
  { rating: REVIEW_RATING.easy, label: 'Fácil' },
];

/** Sem cards: depois de Concluir, a próxima revisão só nasce com um card novo. */
const ALL_MASTERED = 'Nenhuma revisão nova: os cards deste tópico estão dominados ou excluídos.';

/**
 * Painel da revisão no Modo Foco (Passo 13): a frente do card, "Mostrar resposta" e as notas
 * Errei / Difícil / Bom / Fácil, cada uma com o intervalo que daria. Os errados voltam no fim da
 * fila. Cada nota é gravada na hora, então fechar o app no meio não perde nada: ao voltar, a
 * revisão segue dos cards que faltam, com os errados no fim. Concluir marca a próxima revisão.
 */
export function ReviewFocusPanel({ event, onEventChange }: FocusPanelProps) {
  const service = useReviewService();
  const [attempt, setAttempt] = useState(0);
  /** Guardado com a chave da carga: chave diferente = ainda carregando. */
  const [loaded, setLoaded] = useState<{ readonly key: string; readonly state: LoadState } | null>(
    null,
  );
  const [revealed, setRevealed] = useState(false);
  /** XP da última ação; null = nada a mostrar. */
  const [xp, setXp] = useState<XpChange | null>(null);
  /** A próxima revisão, depois de Concluir ou Pular; null = nada. */
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Trava imediata contra toque duplo (o estado só muda no próximo render). */
  const busyRef = useRef(false);
  /** Quando a frente do card atual apareceu, e quanto levou até "Mostrar resposta". */
  const shownAtRef = useRef(0);
  const responseMsRef = useRef<number | null>(null);

  const key = `${event.id}#${attempt}`;
  const state: LoadState = loaded?.key === key ? loaded.state : { status: 'loading' };

  useEffect(() => {
    let active = true;
    service.details(event.id).then(
      (details) => {
        if (!active) return;
        if (details === null) {
          setLoaded({ key, state: { status: 'error' } });
          return;
        }
        const queue = startQueue(details.cards, details.retry);
        shownAtRef.current = Date.now();
        setRevealed(false);
        setLoaded({ key, state: { status: 'ready', details, queue, tally: details.tally } });
      },
      () => {
        if (active) setLoaded({ key, state: { status: 'error' } });
      },
    );
    return () => {
      active = false;
    };
  }, [service, event.id, key]);

  function update(change: (ready: Ready) => Ready) {
    setLoaded((previous) =>
      previous?.state.status === 'ready'
        ? { ...previous, state: { ...change(previous.state), status: 'ready' } }
        : previous,
    );
  }

  /** Roda uma gravação com a trava contra toque duplo. */
  async function guarded(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function reveal() {
    responseMsRef.current = Date.now() - shownAtRef.current;
    setRevealed(true);
  }

  function rate(item: QueueItem, rating: ReviewRating) {
    void guarded(async () => {
      setXp(null);
      try {
        const result = await service.rate(event.id, item.card.id, rating, responseMsRef.current);
        if (result === null) {
          onEventChange(null);
          return;
        }
        update((ready) => ({ ...ready, ...afterRating(ready, rating, result.card) }));
        if (result.event.status !== event.status) onEventChange(result.event);
      } catch (error) {
        if (isAppError(error, 'validation') && error.issues.some((i) => i.field === 'cardId')) {
          // O card foi excluído em outra tela: segue para o próximo.
          update((ready) => ({ ...ready, queue: ready.queue.slice(1) }));
        } else {
          failed(error);
        }
      }
      shownAtRef.current = Date.now();
      responseMsRef.current = null;
      setRevealed(false);
    });
  }

  /** Concluir, Pular ou Reabrir: mostra o evento como ficou no banco. */
  function finish(action: () => Promise<ReviewState | null>, reload: boolean) {
    void guarded(async () => {
      setXp(null);
      setReviewNotice(null);
      try {
        const result = await action();
        if (result === null) {
          onEventChange(null);
          return;
        }
        setXp(result.xp);
        onEventChange(result.event);
        if (result.review.event !== null) {
          setReviewNotice(reviewPlanText(result.review, Date.now() as EpochMs));
        } else if (
          result.event.status === 'completed' &&
          state.status === 'ready' &&
          state.details.topic !== null
        ) {
          setReviewNotice(ALL_MASTERED);
        }
        if (reload) setAttempt((n) => n + 1);
      } catch (error) {
        failed(error);
      }
    });
  }

  function failed(error: unknown) {
    if (isAppError(error, 'validation') && error.issues.some((i) => i.field === 'status')) {
      Alert.alert('Esta revisão já foi encerrada', 'Reabra a revisão para responder de novo.');
      setAttempt((n) => n + 1);
    } else {
      Alert.alert('Não foi possível salvar', 'Tente novamente.');
    }
  }

  if (state.status === 'loading') {
    return <ActivityIndicator color={colors.textMuted} style={styles.loading} />;
  }
  if (state.status === 'error') {
    return (
      <View style={styles.message}>
        <Text style={styles.muted}>Não foi possível carregar a revisão.</Text>
        <ActionButton label="Tentar de novo" onPress={() => setAttempt((n) => n + 1)} />
      </View>
    );
  }

  const { details, queue, tally } = state;
  const open =
    (event.status === 'scheduled' || event.status === 'in_progress') &&
    details.session.studiedAt === null;
  const current = queue[0];
  const remembered = rememberedText(tally);
  const { appearance } = moduleDefinition(event.moduleType);

  return (
    <View style={styles.panel}>
      <View style={[styles.header, { borderLeftColor: appearance.accent }]}>
        <Text style={styles.muted}>Revisão espaçada</Text>
        <Text style={styles.topic} accessibilityRole="header">
          {details.topic?.title ?? 'Tópico excluído'}
        </Text>
      </View>

      {open && current !== undefined ? (
        <>
          <Text style={styles.progress} accessibilityLiveRegion="polite">
            {progressText(state)}
          </Text>
          <View style={styles.card}>
            <Text style={styles.side}>Frente</Text>
            <Text style={styles.cardText}>{current.card.front}</Text>
            {revealed ? (
              <>
                <View style={styles.divider} />
                <Text style={styles.side}>Verso</Text>
                <Text style={styles.cardText}>{current.card.back}</Text>
              </>
            ) : null}
          </View>
          {revealed ? (
            <RatingButtons card={current.card} disabled={busy} onRate={(r) => rate(current, r)} />
          ) : (
            <ActionButton label="Mostrar resposta" primary onPress={reveal} />
          )}
        </>
      ) : (
        <View style={styles.summary}>
          <Text style={styles.summaryText}>
            {remembered !== null
              ? `${remembered}.`
              : details.topic === null
                ? 'O tópico desta revisão foi excluído.'
                : open
                  ? 'Nenhum card para revisar agora.'
                  : 'Nenhum card respondido.'}
          </Text>
          {open && remembered !== null ? (
            <Text style={styles.muted}>Conclua para marcar a próxima revisão.</Text>
          ) : null}
        </View>
      )}

      <XpFeedback change={xp} />
      {reviewNotice !== null ? (
        <Text style={styles.reviewNotice} accessibilityLiveRegion="polite">
          {reviewNotice}
        </Text>
      ) : null}

      {open ? (
        <View style={styles.actions}>
          <ActionButton
            label="Concluir"
            primary={current === undefined}
            grow
            disabled={busy}
            onPress={() => finish(() => service.conclude(event.id), false)}
          />
          <ActionButton
            label="Pular"
            grow
            disabled={busy}
            onPress={() => finish(() => service.skip(event.id), false)}
          />
        </View>
      ) : (
        <ActionButton
          label="Reabrir"
          disabled={busy}
          onPress={() => finish(() => service.reopen(event.id), true)}
        />
      )}
    </View>
  );
}

function RatingButtons({
  card,
  disabled,
  onRate,
}: {
  readonly card: Flashcard;
  readonly disabled: boolean;
  readonly onRate: (rating: ReviewRating) => void;
}) {
  const intervals = nextIntervals(card);
  return (
    <View style={styles.ratings}>
      {RATINGS.map(({ rating, label }) => {
        const days = intervals[rating];
        return (
          <Pressable
            key={rating}
            accessibilityRole="button"
            accessibilityLabel={`${label}, volta em ${days === 1 ? '1 dia' : `${days} dias`}`}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onRate(rating)}
            style={({ pressed }) => [styles.rating, (pressed || disabled) && styles.dimmed]}
          >
            <Text style={[styles.ratingLabel, rating === REVIEW_RATING.again && styles.again]}>
              {label}
            </Text>
            <Text style={styles.ratingDays}>{intervalText(days)}</Text>
          </Pressable>
        );
      })}
    </View>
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
    color: colors.textMuted,
  },
  header: {
    gap: spacing.xs,
    paddingLeft: spacing.md,
    borderLeftWidth: 3,
  },
  topic: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.text,
  },
  progress: {
    fontSize: 14,
    textAlign: 'center',
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  side: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  cardText: {
    fontSize: 18,
    lineHeight: 26,
    color: colors.text,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: spacing.sm,
    backgroundColor: colors.border,
  },
  ratings: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  rating: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 56,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  dimmed: {
    opacity: 0.6,
  },
  ratingLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  again: {
    color: colors.danger,
  },
  ratingDays: {
    fontSize: 12,
    color: colors.textMuted,
    fontVariant: ['tabular-nums'],
  },
  summary: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  summaryText: {
    fontSize: 18,
    fontWeight: '600',
    textAlign: 'center',
    color: colors.text,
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
});
