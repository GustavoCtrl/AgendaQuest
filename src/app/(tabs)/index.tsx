import { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDatabase } from '@/core/database/DatabaseProvider';

interface DatabaseDiagnostics {
  readonly cipherVersion: string;
  readonly schemaVersion: number;
}

/**
 * Tela inicial provisória: confirma que o app sobe com o banco cifrado e migrado.
 * A Agenda (Tela 1) e a navegação por abas são construídas no Passo 5.
 */
export default function AgendaScreen() {
  const db = useDatabase();
  const [diagnostics, setDiagnostics] = useState<DatabaseDiagnostics | null>(null);

  useEffect(() => {
    if (!__DEV__) return;
    let active = true;
    Promise.all([
      db.getFirst<{ cipher_version: string }>('PRAGMA cipher_version;'),
      db.getFirst<{ version: number }>('SELECT max(version) AS version FROM schema_migrations'),
    ]).then(
      ([cipher, schema]) => {
        if (active) {
          setDiagnostics({
            cipherVersion: cipher?.cipher_version ?? '?',
            schemaVersion: schema?.version ?? 0,
          });
        }
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [db]);

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>AgendaQuest</Text>
      {diagnostics ? (
        <Text style={styles.diagnostics}>
          SQLCipher {diagnostics.cipherVersion} · schema v{diagnostics.schemaVersion}
        </Text>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1F2937',
  },
  diagnostics: {
    fontSize: 12,
    color: '#6B7280',
  },
});
