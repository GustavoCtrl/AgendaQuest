import type { LocalAuthenticationError } from 'expo-local-authentication';

import type { AuthOutcome, Authenticator, DeviceSecurity } from '@/core/security/appLock';
import {
  authOutcomeFromError,
  confirmDisableAppLock,
  confirmEnableAppLock,
  DISABLE_PROMPT,
  ENABLE_PROMPT,
  UNLOCK_PROMPT,
  unlockApp,
} from '@/core/security/appLock';

/** Aparelho falso: nível de segurança fixo e respostas programadas para cada pedido. */
function fakeAuthenticator(security: DeviceSecurity, ...outcomes: AuthOutcome[]) {
  const prompts: string[] = [];
  const authenticator: Authenticator = {
    deviceSecurity: () => Promise.resolve(security),
    authenticate: (prompt) => {
      prompts.push(prompt);
      const next = outcomes.shift();
      if (next === undefined) throw new Error('unexpected authenticate call');
      return Promise.resolve(next);
    },
  };
  return { authenticator, prompts };
}

const OK: AuthOutcome = { ok: true };
const fail = (reason: Exclude<AuthOutcome, { ok: true }>['reason']): AuthOutcome => ({
  ok: false,
  reason,
});

describe('authOutcomeFromError', () => {
  it.each<[LocalAuthenticationError, string]>([
    ['user_cancel', 'cancelled'],
    ['system_cancel', 'cancelled'],
    ['app_cancel', 'cancelled'],
    ['user_fallback', 'cancelled'],
    ['timeout', 'cancelled'],
    ['lockout', 'lockout'],
    ['not_enrolled', 'no_device_lock'],
    ['passcode_not_set', 'no_device_lock'],
    ['not_available', 'unavailable'],
    ['no_space', 'unavailable'],
    ['unable_to_process', 'unavailable'],
    ['invalid_context', 'unavailable'],
    ['authentication_failed', 'failed'],
    ['unknown', 'failed'],
  ])('%s → %s', (error, reason) => {
    expect(authOutcomeFromError(error)).toEqual({ ok: false, reason });
  });

  it('código desconhecido (versão futura da biblioteca) vira falha genérica', () => {
    expect(authOutcomeFromError('brand_new_error')).toEqual({ ok: false, reason: 'failed' });
    expect(authOutcomeFromError('toString')).toEqual({ ok: false, reason: 'failed' });
  });
});

describe('unlockApp', () => {
  it('desbloqueia com autenticação bem-sucedida', async () => {
    const { authenticator, prompts } = fakeAuthenticator('biometric', OK);
    expect(await unlockApp(authenticator)).toEqual({ kind: 'unlocked' });
    expect(prompts).toEqual([UNLOCK_PROMPT]);
  });

  it('só com PIN do aparelho (sem biometria) também pede autenticação', async () => {
    const { authenticator, prompts } = fakeAuthenticator('device_credential', OK);
    expect(await unlockApp(authenticator)).toEqual({ kind: 'unlocked' });
    expect(prompts).toHaveLength(1);
  });

  it('aparelho sem bloqueio de tela: libera sem pedir nada (decisão 2)', async () => {
    const { authenticator, prompts } = fakeAuthenticator('none');
    expect(await unlockApp(authenticator)).toEqual({ kind: 'device_lock_removed' });
    expect(prompts).toEqual([]);
  });

  it('bloqueio de tela removido durante o pedido: mesmo tratamento', async () => {
    const { authenticator } = fakeAuthenticator('biometric', fail('no_device_lock'));
    expect(await unlockApp(authenticator)).toEqual({ kind: 'device_lock_removed' });
  });

  it.each(['cancelled', 'lockout', 'unavailable', 'failed'] as const)(
    'falha "%s" mantém bloqueado',
    async (reason) => {
      const { authenticator } = fakeAuthenticator('biometric', fail(reason));
      expect(await unlockApp(authenticator)).toEqual({ kind: 'failed', reason });
    },
  );
});

describe('confirmEnableAppLock', () => {
  it('exige autenticação antes de ligar', async () => {
    const { authenticator, prompts } = fakeAuthenticator('biometric', OK);
    expect(await confirmEnableAppLock(authenticator)).toEqual({ kind: 'confirmed' });
    expect(prompts).toEqual([ENABLE_PROMPT]);
  });

  it('sem bloqueio de tela não liga (nem pede autenticação)', async () => {
    const { authenticator, prompts } = fakeAuthenticator('none');
    expect(await confirmEnableAppLock(authenticator)).toEqual({ kind: 'no_device_lock' });
    expect(prompts).toEqual([]);
  });

  it('cancelar não liga', async () => {
    const { authenticator } = fakeAuthenticator('biometric', fail('cancelled'));
    expect(await confirmEnableAppLock(authenticator)).toEqual({
      kind: 'failed',
      reason: 'cancelled',
    });
  });

  it('bloqueio removido durante o pedido não liga', async () => {
    const { authenticator } = fakeAuthenticator('biometric', fail('no_device_lock'));
    expect(await confirmEnableAppLock(authenticator)).toEqual({ kind: 'no_device_lock' });
  });
});

describe('confirmDisableAppLock', () => {
  it('exige autenticação antes de desligar', async () => {
    const { authenticator, prompts } = fakeAuthenticator('device_credential', OK);
    expect(await confirmDisableAppLock(authenticator)).toEqual({ kind: 'confirmed' });
    expect(prompts).toEqual([DISABLE_PROMPT]);
  });

  it('falha ou cancelamento mantém ligado', async () => {
    const { authenticator } = fakeAuthenticator('biometric', fail('lockout'));
    expect(await confirmDisableAppLock(authenticator)).toEqual({
      kind: 'failed',
      reason: 'lockout',
    });
  });

  it('sem bloqueio de tela não há o que pedir: libera', async () => {
    const { authenticator, prompts } = fakeAuthenticator('none');
    expect(await confirmDisableAppLock(authenticator)).toEqual({ kind: 'confirmed' });
    expect(prompts).toEqual([]);
  });
});
