import type { ReactNode } from 'react';
import { createContext, use, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import type { Authenticator, ToggleResult, UnlockResult } from '@/core/security/appLock';
import { confirmDisableAppLock, confirmEnableAppLock } from '@/core/security/appLock';
import { deviceAuthenticator } from '@/core/security/deviceAuthenticator';
import { useAppSetting } from '@/core/settings/useAppSetting';

import { colors } from '../theme';
import { DEVICE_LOCK_REMOVED_MESSAGE, DEVICE_LOCK_REMOVED_TITLE } from './appLockMessages';
import { LockScreen } from './LockScreen';

export interface AppLockApi {
  /** null enquanto a configuração carrega. */
  readonly enabled: boolean | null;
  /** Autentica e, se der certo, liga o bloqueio. */
  enable(): Promise<ToggleResult>;
  /** Autentica e, se der certo, desliga o bloqueio. */
  disable(): Promise<ToggleResult>;
}

const AppLockContext = createContext<AppLockApi | null>(null);

export function useAppLock(): AppLockApi {
  const api = use(AppLockContext);
  if (api === null) throw new Error('useAppLock must be used inside <AppLockProvider>.');
  return api;
}

interface AppLockProviderProps {
  readonly children: ReactNode;
  /** Trocável para testes; no app é o do aparelho. */
  readonly authenticator?: Authenticator;
}

/**
 * Portão do app: com o bloqueio ligado, nada abaixo dele (rotas, links agendaquest://) é montado
 * antes do desbloqueio. Fica dentro do DatabaseProvider porque a configuração mora no banco cifrado.
 * Parte (a): bloqueia ao abrir o app. Parte (b) acrescenta o rebloqueio após 1 min em segundo plano.
 */
export function AppLockProvider({
  children,
  authenticator = deviceAuthenticator,
}: AppLockProviderProps) {
  const setting = useAppSetting('security.appLock');
  /** Desbloqueado nesta execução do app. */
  const [unlocked, setUnlocked] = useState(false);

  // Configuração ilegível → fecha (pede autenticação) em vez de abrir sem proteção.
  const enabled =
    setting.state.status === 'ready'
      ? setting.state.value
      : setting.state.status === 'error'
        ? true
        : null;

  async function enable(): Promise<ToggleResult> {
    const result = await confirmEnableAppLock(authenticator);
    if (result.kind === 'confirmed') {
      // Acabou de autenticar: marca antes de gravar para a tela de bloqueio não piscar.
      setUnlocked(true);
      await setting.set(true);
    }
    return result;
  }

  async function disable(): Promise<ToggleResult> {
    const result = await confirmDisableAppLock(authenticator);
    if (result.kind === 'confirmed') await setting.set(false);
    return result;
  }

  function handleUnlock(
    result: Extract<UnlockResult, { kind: 'unlocked' | 'device_lock_removed' }>,
  ) {
    setUnlocked(true);
    if (result.kind === 'device_lock_removed') {
      // Melhor esforço: se a gravação falhar, o próximo início cai no mesmo caminho.
      setting.set(false).catch(() => undefined);
      Alert.alert(DEVICE_LOCK_REMOVED_TITLE, DEVICE_LOCK_REMOVED_MESSAGE);
    }
  }

  const api: AppLockApi = { enabled, enable, disable };

  let content: ReactNode;
  if (enabled === null) {
    content = <View style={styles.blank} />;
  } else if (enabled && !unlocked) {
    content = <LockScreen authenticator={authenticator} onUnlock={handleUnlock} />;
  } else {
    content = children;
  }

  return <AppLockContext value={api}>{content}</AppLockContext>;
}

const styles = StyleSheet.create({
  blank: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
