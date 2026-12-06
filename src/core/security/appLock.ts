import type { LocalAuthenticationError } from 'expo-local-authentication';

/**
 * Bloqueio opcional do app (spec 6: "biometria ou PIN do sistema operacional").
 *
 * É uma trava de INTERFACE, separada da chave do banco (decisão do Passo 3): a chave do SQLCipher
 * continua no SecureStore sem exigir autenticação, então trocar a digital ou o PIN do aparelho
 * nunca deixa os dados ilegíveis. O app não tem PIN próprio: usa o do aparelho.
 *
 * Este arquivo é lógica pura (testável no Jest); o acesso ao módulo nativo fica no Authenticator.
 */

/** O que o aparelho oferece para autenticar. */
export type DeviceSecurity =
  /** Sem bloqueio de tela: não há como confirmar quem é o dono. */
  | 'none'
  /** Só PIN, padrão ou senha do aparelho. */
  | 'device_credential'
  /** Biometria cadastrada (e, por definição, também um bloqueio de tela). */
  | 'biometric';

export type AuthFailure =
  /** A pessoa fechou o pedido (ou o sistema o fechou): não é erro, não merece aviso. */
  | 'cancelled'
  /** Tentativas demais; o sistema bloqueou por um tempo. */
  | 'lockout'
  /** O aparelho não tem (mais) bloqueio de tela. */
  | 'no_device_lock'
  /** Biometria indisponível agora (hardware ocupado, erro do sistema...). */
  | 'unavailable'
  | 'failed';

export type AuthOutcome =
  { readonly ok: true } | { readonly ok: false; readonly reason: AuthFailure };

/** Fronteira com o módulo nativo (expo-local-authentication em deviceAuthenticator.ts). */
export interface Authenticator {
  deviceSecurity(): Promise<DeviceSecurity>;
  /** Mostra o pedido do sistema: biometria ou, como alternativa, o PIN/padrão do aparelho. */
  authenticate(promptMessage: string): Promise<AuthOutcome>;
}

/**
 * Cada erro do expo-local-authentication → motivo para a tela. Record sobre o tipo da biblioteca:
 * um código novo numa atualização vira erro de compilação aqui.
 */
const ERROR_REASONS: Readonly<Record<LocalAuthenticationError, AuthFailure>> = {
  user_cancel: 'cancelled',
  system_cancel: 'cancelled',
  app_cancel: 'cancelled', // inclui "já há um pedido aberto" (chamada concorrente no Android)
  user_fallback: 'cancelled', // iOS: tocou em "Usar senha" com o fallback desligado (não usamos)
  timeout: 'cancelled',
  lockout: 'lockout',
  not_enrolled: 'no_device_lock', // Android devolve isto quando KeyguardManager.isDeviceSecure = false
  passcode_not_set: 'no_device_lock',
  not_available: 'unavailable',
  no_space: 'unavailable',
  unable_to_process: 'unavailable',
  invalid_context: 'unavailable',
  authentication_failed: 'failed',
  unknown: 'failed',
};

export function authOutcomeFromError(error: string): AuthOutcome {
  const reason = Object.prototype.hasOwnProperty.call(ERROR_REASONS, error)
    ? ERROR_REASONS[error as LocalAuthenticationError]
    : 'failed';
  return { ok: false, reason };
}

export const UNLOCK_PROMPT = 'Desbloquear o AgendaQuest';
export const ENABLE_PROMPT = 'Confirme para ativar o bloqueio';
export const DISABLE_PROMPT = 'Confirme para desativar o bloqueio';

export type UnlockResult =
  | { readonly kind: 'unlocked' }
  /**
   * O aparelho perdeu o bloqueio de tela. Decisão do usuário (2026-12-06): deixar entrar,
   * desligar o bloqueio do app e avisar. Não abre brecha: só quem sabe o PIN atual remove o
   * bloqueio de tela; e evita trancar o dono fora dos próprios dados.
   */
  | { readonly kind: 'device_lock_removed' }
  | { readonly kind: 'failed'; readonly reason: Exclude<AuthFailure, 'no_device_lock'> };

export async function unlockApp(authenticator: Authenticator): Promise<UnlockResult> {
  if ((await authenticator.deviceSecurity()) === 'none') return { kind: 'device_lock_removed' };
  const outcome = await authenticator.authenticate(UNLOCK_PROMPT);
  if (outcome.ok) return { kind: 'unlocked' };
  // Removido entre a checagem e o pedido: mesmo tratamento.
  if (outcome.reason === 'no_device_lock') return { kind: 'device_lock_removed' };
  return { kind: 'failed', reason: outcome.reason };
}

export type ToggleResult =
  | { readonly kind: 'confirmed' }
  | { readonly kind: 'no_device_lock' }
  | { readonly kind: 'failed'; readonly reason: Exclude<AuthFailure, 'no_device_lock'> };

/** Ligar exige um bloqueio de tela e uma autenticação bem-sucedida (prova que dá para desbloquear). */
export async function confirmEnableAppLock(authenticator: Authenticator): Promise<ToggleResult> {
  if ((await authenticator.deviceSecurity()) === 'none') return { kind: 'no_device_lock' };
  return toggleResult(await authenticator.authenticate(ENABLE_PROMPT));
}

/**
 * Desligar também exige autenticação: quem pegar o app aberto não desliga a trava.
 * Sem bloqueio de tela não há o que pedir (mesma lógica de device_lock_removed): libera.
 */
export async function confirmDisableAppLock(authenticator: Authenticator): Promise<ToggleResult> {
  if ((await authenticator.deviceSecurity()) === 'none') return { kind: 'confirmed' };
  const outcome = await authenticator.authenticate(DISABLE_PROMPT);
  if (!outcome.ok && outcome.reason === 'no_device_lock') return { kind: 'confirmed' };
  return toggleResult(outcome);
}

function toggleResult(outcome: AuthOutcome): ToggleResult {
  if (outcome.ok) return { kind: 'confirmed' };
  if (outcome.reason === 'no_device_lock') return { kind: 'no_device_lock' };
  return { kind: 'failed', reason: outcome.reason };
}
