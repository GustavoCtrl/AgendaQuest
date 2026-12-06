import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';

import { DatabaseErrorScreen } from '@/components/DatabaseErrorScreen';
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
        <Stack screenOptions={{ headerShown: false }} />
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
