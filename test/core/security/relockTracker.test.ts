import type { AuthOutcome, Authenticator } from '@/core/security/appLock';
import {
  createRelockTracker,
  RELOCK_AFTER_MS,
  trackAuthentication,
} from '@/core/security/relockTracker';

import type { ManualClock } from '../../support/manualClock';
import { createManualClock } from '../../support/manualClock';

const SECOND = 1000;

let clock: ManualClock;

beforeEach(() => {
  clock = createManualClock();
});

describe('createRelockTracker', () => {
  it('é 1 minuto (decisão do usuário)', () => {
    expect(RELOCK_AFTER_MS).toBe(60 * SECOND);
  });

  it('volta rápido (menos de 1 min): não bloqueia', () => {
    const tracker = createRelockTracker(clock);
    tracker.onAppStateChange('background');
    clock.advance(59 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(false);
  });

  it('1 minuto ou mais em segundo plano: bloqueia', () => {
    const tracker = createRelockTracker(clock);
    tracker.onAppStateChange('background');
    clock.advance(60 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(true);
  });

  it('conta desde a PRIMEIRA ida ao segundo plano', () => {
    const tracker = createRelockTracker(clock);
    tracker.onAppStateChange('background');
    clock.advance(40 * SECOND);
    tracker.onAppStateChange('background'); // evento repetido
    clock.advance(30 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(true);
  });

  it('cada volta zera a contagem', () => {
    const tracker = createRelockTracker(clock);
    tracker.onAppStateChange('background');
    clock.advance(50 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(false);
    tracker.onAppStateChange('background');
    clock.advance(50 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(false);
  });

  it('relógio voltando para trás: bloqueia (falha fechada)', () => {
    const tracker = createRelockTracker(clock);
    tracker.onAppStateChange('background');
    clock.advance(-5 * 60 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(true);
  });

  it('"inactive" (iOS) não conta como segundo plano', () => {
    const tracker = createRelockTracker(clock);
    tracker.onAppStateChange('inactive');
    clock.advance(10 * 60 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(false);
  });

  it('"active" sem ter saído: nada acontece', () => {
    const tracker = createRelockTracker(clock);
    clock.advance(10 * 60 * SECOND);
    expect(tracker.onAppStateChange('active')).toBe(false);
  });

  describe('durante uma autenticação', () => {
    it('a tela de PIN do Android (outra Activity) não conta, mesmo demorando', () => {
      const tracker = createRelockTracker(clock);
      tracker.authenticationStarted();
      tracker.onAppStateChange('background');
      clock.advance(3 * 60 * SECOND); // digitou o PIN devagar
      expect(tracker.onAppStateChange('active')).toBe(false);
      tracker.authenticationFinished();
      expect(tracker.onAppStateChange('active')).toBe(false);
    });

    it('resultado chega antes do "active": também não bloqueia', () => {
      const tracker = createRelockTracker(clock);
      tracker.authenticationStarted();
      tracker.onAppStateChange('background');
      clock.advance(3 * 60 * SECOND);
      tracker.authenticationFinished(); // ainda em segundo plano
      clock.advance(SECOND);
      expect(tracker.onAppStateChange('active')).toBe(false);
    });

    it('Home com o pedido aberto: a contagem começa quando o pedido termina', () => {
      const tracker = createRelockTracker(clock);
      tracker.authenticationStarted();
      tracker.onAppStateChange('background');
      clock.advance(2 * SECOND);
      tracker.authenticationFinished(); // o sistema cancelou o pedido
      clock.advance(60 * 60 * SECOND);
      expect(tracker.onAppStateChange('active')).toBe(true);
    });

    it('marca anterior ao desbloqueio não vale depois dele', () => {
      const tracker = createRelockTracker(clock);
      tracker.onAppStateChange('background');
      clock.advance(5 * 60 * SECOND);
      tracker.authenticationStarted();
      tracker.authenticationFinished();
      expect(tracker.onAppStateChange('active')).toBe(false);
    });
  });
});

describe('trackAuthentication', () => {
  function innerReturning(outcome: AuthOutcome | Error): Authenticator {
    return {
      deviceSecurity: () => Promise.resolve('biometric'),
      authenticate: () =>
        outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome),
    };
  }

  it('repassa o resultado e marca início/fim', async () => {
    const tracker = createRelockTracker(clock);
    const started = jest.spyOn(tracker, 'authenticationStarted');
    const finished = jest.spyOn(tracker, 'authenticationFinished');
    const tracked = trackAuthentication(innerReturning({ ok: true }), tracker);

    await expect(tracked.authenticate('x')).resolves.toEqual({ ok: true });
    expect(started).toHaveBeenCalledTimes(1);
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it('marca o fim mesmo se o módulo nativo lançar', async () => {
    const tracker = createRelockTracker(clock);
    const finished = jest.spyOn(tracker, 'authenticationFinished');
    const tracked = trackAuthentication(innerReturning(new Error('boom')), tracker);

    await expect(tracked.authenticate('x')).rejects.toThrow('boom');
    expect(finished).toHaveBeenCalledTimes(1);
  });

  it('deviceSecurity passa direto', async () => {
    const tracked = trackAuthentication(innerReturning({ ok: true }), createRelockTracker(clock));
    await expect(tracked.deviceSecurity()).resolves.toBe('biometric');
  });
});
