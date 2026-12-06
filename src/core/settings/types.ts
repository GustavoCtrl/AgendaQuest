/**
 * Preferências NÃO sensíveis, persistidas em `app_settings` (um JSON por chave) e incluídas no backup.
 * Segredos (chave do banco, API keys BYOK) ficam só no SecureStore (Keystore/Keychain), nunca aqui.
 */
export interface AppSettings {
  readonly 'onboarding.completed': boolean;
  /** 0 = domingo, 1 = segunda. Também define o início das semanas nos rollups. */
  readonly 'agenda.weekStartsOn': 0 | 1;
  readonly 'health.sleepGoalHours': number;
  /** null = meta proteica não configurada (check-in usa só "meta atingida"). */
  readonly 'health.proteinGoalG': number | null;
  /**
   * Bloqueio do app com biometria ou PIN do APARELHO (não há PIN próprio do app). Só uma trava de
   * interface: não muda a chave do banco. Ligar/desligar exige autenticação (core/security/appLock).
   */
  readonly 'security.appLock': boolean;
}

export type AppSettingKey = keyof AppSettings;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  'onboarding.completed': false,
  'agenda.weekStartsOn': 0,
  'health.sleepGoalHours': 8,
  'health.proteinGoalG': null,
  'security.appLock': false,
};
