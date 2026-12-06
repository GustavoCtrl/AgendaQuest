import type { AuthFailure } from '@/core/security/appLock';

/** Texto para cada falha de autenticação. null = não avisar (a pessoa só cancelou). */
export function authFailureMessage(reason: AuthFailure): string | null {
  switch (reason) {
    case 'cancelled':
      return null;
    case 'lockout':
      return 'Muitas tentativas. Aguarde um pouco e tente de novo.';
    case 'no_device_lock':
      return NO_DEVICE_LOCK_MESSAGE;
    case 'unavailable':
      return 'A autenticação não está disponível agora. Tente de novo.';
    case 'failed':
      return 'Não foi possível confirmar. Tente de novo.';
  }
}

export const NO_DEVICE_LOCK_MESSAGE =
  'Configure um bloqueio de tela (PIN, padrão ou senha) nas configurações do Android para usar este recurso.';

export const DEVICE_LOCK_REMOVED_TITLE = 'Bloqueio desativado';
export const DEVICE_LOCK_REMOVED_MESSAGE =
  'O aparelho não tem mais bloqueio de tela, então o bloqueio do AgendaQuest foi desligado. ' +
  'Para usar de novo, configure um PIN, padrão ou senha no Android e ative em Configurações.';
