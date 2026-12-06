/**
 * Armazenamento de segredos do sistema (Android Keystore / iOS Keychain).
 * Interface para que a lógica de abertura do banco seja testável sem código nativo.
 */
export interface SecretStore {
  get(name: string): Promise<string | null>;
  set(name: string, value: string): Promise<void>;
}
