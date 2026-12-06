import { authFailureMessage, NO_DEVICE_LOCK_MESSAGE } from '@/components/security/appLockMessages';

describe('authFailureMessage', () => {
  it('cancelar não gera aviso', () => {
    expect(authFailureMessage('cancelled')).toBeNull();
  });

  it.each(['lockout', 'unavailable', 'failed'] as const)('"%s" tem texto próprio', (reason) => {
    expect(authFailureMessage(reason)).toEqual(expect.any(String));
  });

  it('sem bloqueio de tela explica como resolver', () => {
    expect(authFailureMessage('no_device_lock')).toBe(NO_DEVICE_LOCK_MESSAGE);
    expect(NO_DEVICE_LOCK_MESSAGE).toMatch(/PIN, padrão ou senha/);
  });

  it('mensagens diferentes para falhas diferentes', () => {
    const texts = (['lockout', 'unavailable', 'failed'] as const).map(authFailureMessage);
    expect(new Set(texts).size).toBe(3);
  });
});
