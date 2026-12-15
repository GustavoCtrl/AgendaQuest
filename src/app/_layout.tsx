import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { DatabaseErrorScreen } from '@/components/DatabaseErrorScreen';
import { AvatarBakeProvider } from '@/components/gamification/AvatarBakeProvider';
import { AppLockProvider } from '@/components/security/AppLockProvider';
import { SeriesHooksProvider } from '@/core/agenda/SeriesHooksProvider';
import { DatabaseMaintenance } from '@/core/database/DatabaseMaintenance';
import { DatabaseProvider } from '@/core/database/DatabaseProvider';
import { deviceDatabaseSession } from '@/core/database/deviceDatabase';
import { XpBackfill } from '@/core/gamification/XpBackfill';
import { XpRewardsProvider } from '@/core/gamification/XpRewardsProvider';
import { seriesModuleHooks } from '@/modules/seriesHooks';
import { moduleXpRewards } from '@/modules/xpRewards';

/** Erro inesperado ao desenhar esta tela: mensagem amigável e "Tentar de novo". */
export { ScreenError as ErrorBoundary } from '@/components/ScreenError';

export default function RootLayout() {
  return (
    <>
      <DatabaseProvider
        session={deviceDatabaseSession}
        opening={<View style={styles.opening} />}
        renderFailure={(error, actions) => <DatabaseErrorScreen error={error} actions={actions} />}
      >
        {/* Manutenção silenciosa do banco: depois de abrir e ao ir para segundo plano. */}
        <DatabaseMaintenance />
        {/* XP de cada módulo ao concluir; o retroativo roda uma única vez. */}
        <XpRewardsProvider rewards={moduleXpRewards}>
          <XpBackfill />
          <AppLockProvider>
            {/* Os módulos entram nas séries de eventos (sessão de cada repetição de estudo...). */}
            <SeriesHooksProvider hooks={seriesModuleHooks}>
              {/* Avatar em PNG fora do Editor: assado aqui, atrás das telas. */}
              <AvatarBakeProvider>
                <Stack screenOptions={{ headerShown: false }}>
                  <Stack.Screen
                    name="event/new"
                    options={{ presentation: 'modal', headerShown: true, title: 'Novo evento' }}
                  />
                  <Stack.Screen
                    name="event/[id]"
                    options={{ headerShown: true, title: 'Modo Foco' }}
                  />
                  <Stack.Screen
                    name="avatar/edit"
                    options={{ presentation: 'modal', headerShown: true, title: 'Editar avatar' }}
                  />
                  <Stack.Screen
                    name="event/[id]/edit"
                    options={{ presentation: 'modal', headerShown: true, title: 'Editar evento' }}
                  />
                </Stack>
              </AvatarBakeProvider>
            </SeriesHooksProvider>
          </AppLockProvider>
        </XpRewardsProvider>
      </DatabaseProvider>
      <StatusBar style="dark" />
    </>
  );
}

const styles = StyleSheet.create({
  opening: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
});
