import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/**
 * Tela inicial provisória: só garante que o app e o roteador sobem.
 * A Agenda (Tela 1) e a navegação por abas são construídas no Passo 5.
 */
export default function AgendaScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>AgendaQuest</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: '#1F2937',
  },
});
