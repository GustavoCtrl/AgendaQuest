import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { DatabaseRecoveryActions } from '@/core/database/DatabaseProvider';
import type { DatabaseOpenError, DatabaseOpenErrorCode } from '@/core/database/openAppDatabase';
import { canStartFresh } from '@/core/database/openAppDatabase';

const MESSAGES: Record<DatabaseOpenErrorCode, { readonly title: string; readonly body: string }> = {
  ENCRYPTION_UNAVAILABLE: {
    title: 'Criptografia indisponível',
    body: 'Este build não inclui o SQLCipher, então o app não grava seus dados sem proteção. Use um development build: o Expo Go não é suportado.',
  },
  KEY_MISSING: {
    title: 'Dados de outra instalação',
    body: 'Existe um banco de dados de uma instalação anterior, mas a chave que o protege não está neste aparelho (por exemplo, depois de restaurar um backup do sistema). Ele não pode ser aberto aqui.',
  },
  DATABASE_UNREADABLE: {
    title: 'Banco de dados ilegível',
    body: 'O banco de dados não abre com a chave guardada neste aparelho.',
  },
  SECRET_STORE_FAILED: {
    title: 'Armazenamento seguro indisponível',
    body: 'Não foi possível acessar a chave no armazenamento seguro do sistema. Desbloqueie o aparelho e tente novamente.',
  },
  MIGRATION_FAILED: {
    title: 'Falha ao preparar os dados',
    body: 'Não foi possível preparar o banco de dados para esta versão do app. Nenhum dado foi apagado.',
  },
  UNEXPECTED: {
    title: 'Erro ao abrir os dados',
    body: 'Ocorreu um erro inesperado ao abrir o banco de dados.',
  },
};

interface DatabaseErrorScreenProps {
  readonly error: DatabaseOpenError;
  readonly actions: DatabaseRecoveryActions;
}

export function DatabaseErrorScreen({ error, actions }: DatabaseErrorScreenProps) {
  const message = MESSAGES[error.code];

  function confirmStartFresh() {
    Alert.alert(
      'Começar com um banco novo?',
      'O arquivo atual não é apagado: ele fica guardado à parte neste aparelho. O app abre com um banco vazio.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Começar do zero', style: 'destructive', onPress: actions.startFresh },
      ],
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <Text style={styles.title}>{message.title}</Text>
        <Text style={styles.body}>{message.body}</Text>
        <Text style={styles.detail} selectable>
          {error.code}: {error.message}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" style={styles.button} onPress={actions.retry}>
          <Text style={styles.buttonText}>Tentar novamente</Text>
        </Pressable>
        {canStartFresh(error) ? (
          <Pressable
            accessibilityRole="button"
            style={[styles.button, styles.secondaryButton]}
            onPress={confirmStartFresh}
          >
            <Text style={[styles.buttonText, styles.secondaryButtonText]}>
              Começar com um banco novo
            </Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    padding: 24,
    backgroundColor: '#FFFFFF',
  },
  content: {
    gap: 12,
    marginTop: 48,
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    color: '#1F2937',
  },
  body: {
    fontSize: 16,
    lineHeight: 23,
    color: '#374151',
  },
  detail: {
    fontSize: 12,
    color: '#6B7280',
    fontFamily: 'monospace',
  },
  actions: {
    gap: 12,
  },
  button: {
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: '#1F2937',
  },
  buttonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  secondaryButton: {
    backgroundColor: '#F3F4F6',
  },
  secondaryButtonText: {
    color: '#B91C1C',
  },
});
