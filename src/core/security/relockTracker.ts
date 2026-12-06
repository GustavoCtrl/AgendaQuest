import type { Clock } from '../time/clock';
import type { EpochMs } from '../types/primitives';
import type { Authenticator } from './appLock';

/** Decisão do usuário (2026-12-06): voltar a bloquear após 1 minuto em segundo plano. */
export const RELOCK_AFTER_MS = 60_000;

/** Estados do AppState do React Native ('unknown'/'extension' só aparecem em casos de borda). */
export type AppStateKind = 'active' | 'background' | 'inactive' | 'unknown' | 'extension';

/**
 * Decide quando o app volta a bloquear. Lógica pura (o provedor liga ao AppState).
 *
 * - Usa o relógio de parede (Date.now): ele continua andando com o aparelho dormindo, ao contrário
 *   do relógio monotônico do Android. Relógio que volta para trás → bloqueia (falha fechada).
 * - Idas ao segundo plano DURANTE uma autenticação não contam: no Android a tela de PIN do sistema
 *   é outra Activity e tira o app da frente; sem isto, digitar o PIN devagar rebloquearia o app
 *   logo após o desbloqueio.
 * - Se o app estava em segundo plano quando a autenticação terminou (ex.: Home com o pedido
 *   aberto; o sistema cancela), a contagem começa nesse momento.
 * - 'inactive' (iOS: central de controle, pedido do Face ID) não conta como segundo plano.
 */
export interface RelockTracker {
  /** Informa uma mudança do AppState. Retorna true quando o app deve bloquear de novo agora. */
  onAppStateChange(state: AppStateKind): boolean;
  authenticationStarted(): void;
  authenticationFinished(): void;
}

export function createRelockTracker(clock: Clock, relockAfterMs = RELOCK_AFTER_MS): RelockTracker {
  let current: AppStateKind = 'active';
  let backgroundedAt: EpochMs | null = null;
  let authenticating = false;

  function markBackground() {
    backgroundedAt ??= clock.now();
  }

  return {
    onAppStateChange(state) {
      current = state;
      if (state === 'background') {
        if (!authenticating) markBackground();
        return false;
      }
      if (state !== 'active' || backgroundedAt === null) return false;

      const elapsed = clock.now() - backgroundedAt;
      backgroundedAt = null;
      return elapsed >= relockAfterMs || elapsed < 0;
    },

    authenticationStarted() {
      authenticating = true;
    },

    authenticationFinished() {
      authenticating = false;
      // Qualquer marca anterior veio da própria tela de autenticação (ou de antes do desbloqueio).
      backgroundedAt = null;
      if (current === 'background') markBackground();
    },
  };
}

/** Envolve um Authenticator para avisar o tracker do início e do fim de cada pedido. */
export function trackAuthentication(inner: Authenticator, tracker: RelockTracker): Authenticator {
  return {
    deviceSecurity: () => inner.deviceSecurity(),
    async authenticate(promptMessage) {
      tracker.authenticationStarted();
      try {
        return await inner.authenticate(promptMessage);
      } finally {
        tracker.authenticationFinished();
      }
    },
  };
}
