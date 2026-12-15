import type { EpochMs } from '../types/primitives';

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
  /**
   * Estado interno, não preferência: última manutenção silenciosa do banco (espaçar as execuções
   * em 6 h e mostrar no diagnóstico). null = nunca rodou.
   */
  readonly 'maintenance.lastRun': MaintenanceReport | null;
  /**
   * Estado interno: quando o XP retroativo dos eventos concluídos antes do Passo 11 foi dado
   * (uma única vez). null = ainda não.
   */
  readonly 'xp.backfilledAt': EpochMs | null;
  /**
   * Altura em cm (100–250), para o IMC do "Refletir minhas medidas" do avatar (Passo 14c). Pedida
   * no Editor do Avatar. null = não informada.
   */
  readonly 'profile.heightCm': number | null;
}

/** Resultado de uma manutenção silenciosa do banco (core/database/maintenance). */
export interface MaintenanceReport {
  readonly at: EpochMs;
  readonly durationMs: number;
  /** Páginas livres devolvidas ao sistema (encolhe o arquivo). */
  readonly freedPages: number;
  /** Páginas livres que ficaram para as próximas (incremental_vacuum libera até 256 por vez). */
  readonly freePagesLeft: number;
  /** Tamanho do banco depois da manutenção. */
  readonly sizeBytes: number;
}

export type AppSettingKey = keyof AppSettings;

/** Faixa aceita para a altura (cm). */
export const MIN_HEIGHT_CM = 100;
export const MAX_HEIGHT_CM = 250;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  'onboarding.completed': false,
  'agenda.weekStartsOn': 0,
  'health.sleepGoalHours': 8,
  'health.proteinGoalG': null,
  'security.appLock': false,
  'maintenance.lastRun': null,
  'xp.backfilledAt': null,
  'profile.heightCm': null,
};
