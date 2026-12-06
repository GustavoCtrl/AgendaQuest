import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { DatabaseErrorScreen } from '@/components/DatabaseErrorScreen';
import { AppLockProvider } from '@/components/security/AppLockProvider';
import { DatabaseProvider } from '@/core/database/DatabaseProvider';
import { deviceDatabaseSession } from '@/core/database/deviceDatabase';

export default function RootLayout() {
  return (
    <>
      <DatabaseProvider
        session={deviceDatabaseSession}
        opening={<View style={styles.opening} />}
        renderFailure={(error, actions) => <DatabaseErrorScreen error={error} actions={actions} />}
      >
        <AppLockProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen
              name="event/new"
              options={{ presentation: 'modal', headerShown: true, title: 'Novo evento' }}
            />
            <Stack.Screen name="event/[id]" options={{ headerShown: true, title: 'Modo Foco' }} />
            <Stack.Screen
              name="event/[id]/edit"
              options={{ presentation: 'modal', headerShown: true, title: 'Editar evento' }}
            />
          </Stack>
        </AppLockProvider>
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
