import type { ReactNode } from 'react';
import { createContext, use, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Alert, AppState, BackHandler, StyleSheet, View } from 'react-native';

import type { Authenticator, ToggleResult, UnlockResult } from '@/core/security/appLock';
import { confirmDisableAppLock, confirmEnableAppLock } from '@/core/security/appLock';
import { deviceAuthenticator } from '@/core/security/deviceAuthenticator';
import type { AppStateKind } from '@/core/security/relockTracker';
import { createRelockTracker, trackAuthentication } from '@/core/security/relockTracker';
import { useAppSetting } from '@/core/settings/useAppSetting';
import { systemClock } from '@/core/time/clock';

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
 * Sessão desta execução do app:
 * - locked: ainda não desbloqueou (início a frio). Nada abaixo do portão é montado.
 * - unlocked: app liberado.
 * - relocked: voltou do segundo plano após 1 min. A tela de bloqueio COBRE o app, que continua
 *   montado: ao desbloquear, a pessoa volta exatamente onde estava (ex.: formulário pela metade).
 */
type Session = 'locked' | 'unlocked' | 'relocked';

/**
 * Portão do app: com o bloqueio ligado, nada abaixo dele (rotas, links agendaquest://) aparece
 * antes do desbloqueio. Fica dentro do DatabaseProvider porque a configuração mora no banco cifrado.
 */
export function AppLockProvider({
  children,
  authenticator: innerAuthenticator = deviceAuthenticator,
}: AppLockProviderProps) {
  const setting = useAppSetting('security.appLock');
  const [session, setSession] = useState<Session>('locked');
  const [tracker] = useState(() => createRelockTracker(systemClock));
  // Todo pedido (desbloqueio, ligar, desligar) passa pelo tracker: a tela de PIN do sistema tira o
  // app da frente, e essas idas ao segundo plano não podem contar para o rebloqueio.
  const authenticator = useMemo(
    () => trackAuthentication(innerAuthenticator, tracker),
    [innerAuthenticator, tracker],
  );

  // Configuração ilegível → fecha (pede autenticação) em vez de abrir sem proteção.
  const enabled =
    setting.state.status === 'ready'
      ? setting.state.value
      : setting.state.status === 'error'
        ? true
        : null;

  const relocked = enabled === true && session === 'relocked';

  const onAppStateChange = useEffectEvent((state: AppStateKind) => {
    const shouldRelock = tracker.onAppStateChange(state);
    if (shouldRelock && enabled === true && session === 'unlocked') setSession('relocked');
  });

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => onAppStateChange(state));
    return () => subscription.remove();
  }, []);

  // Com o app coberto, "voltar" não pode navegar a pilha escondida por baixo.
  useEffect(() => {
    if (!relocked) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => subscription.remove();
  }, [relocked]);

  async function enable(): Promise<ToggleResult> {
    const result = await confirmEnableAppLock(authenticator);
    if (result.kind === 'confirmed') {
      // Acabou de autenticar: marca antes de gravar para a tela de bloqueio não piscar.
      setSession('unlocked');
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
    setSession('unlocked');
    if (result.kind === 'device_lock_removed') {
      // Melhor esforço: se a gravação falhar, o próximo início cai no mesmo caminho.
      setting.set(false).catch(() => undefined);
      Alert.alert(DEVICE_LOCK_REMOVED_TITLE, DEVICE_LOCK_REMOVED_MESSAGE);
    }
  }

  const api: AppLockApi = { enabled, enable, disable };

  let content: ReactNode;
  if (enabled === null) {
    content = <View style={styles.fill} />;
  } else if (enabled && session === 'locked') {
    content = <LockScreen authenticator={authenticator} onUnlock={handleUnlock} />;
  } else {
    // Mesma árvore com ou sem a cobertura, para o app não ser remontado ao rebloquear.
    content = (
      <>
        <View
          style={styles.fill}
          importantForAccessibility={relocked ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={relocked}
        >
          {children}
        </View>
        {relocked ? (
          <View style={styles.cover}>
            <LockScreen authenticator={authenticator} onUnlock={handleUnlock} />
          </View>
        ) : null}
      </>
    );
  }

  return <AppLockContext value={api}>{content}</AppLockContext>;
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: colors.background,
  },
  cover: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.background,
  },
});
