import * as SecureStore from 'expo-secure-store';

import type { SecretStore } from './secretStore';

/**
 * - WHEN_UNLOCKED_THIS_DEVICE_ONLY (iOS): legível só com o aparelho desbloqueado e nunca levado para
 *   outro aparelho pelo backup do sistema. Dados mudam de aparelho apenas pelo backup criptografado
 *   do próprio app (Fase 3). No Android, o Keystore já é preso ao aparelho.
 * - Sem requireAuthentication: segundo a documentação do expo-secure-store, itens presos à biometria
 *   ficam ilegíveis quando uma digital é adicionada, e o banco se tornaria irrecuperável.
 *   O bloqueio por biometria, se adotado, será uma tela do app, não uma condição da chave.
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const expoSecretStore: SecretStore = {
  get: (name) => SecureStore.getItemAsync(name, OPTIONS),
  set: (name, value) => SecureStore.setItemAsync(name, value, OPTIONS),
};
