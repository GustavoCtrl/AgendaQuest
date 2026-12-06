import { authenticateAsync, getEnrolledLevelAsync, SecurityLevel } from 'expo-local-authentication';

import type { Authenticator, DeviceSecurity } from './appLock';
import { authOutcomeFromError } from './appLock';

/**
 * Authenticator do aparelho (expo-local-authentication, SDK 58).
 *
 * Conferido no código nativo (LocalAuthenticationModule.kt): com disableDeviceFallback = false o
 * Android aceita BIOMETRIC_WEAK **ou** DEVICE_CREDENTIAL no mesmo pedido (digital/rosto ou o PIN,
 * padrão ou senha do aparelho). 'weak' inclui o desbloqueio facial 2D de muitos Androids; como é
 * uma trava de interface (não protege uma chave criptográfica), é adequado.
 */
export const deviceAuthenticator: Authenticator = {
  async deviceSecurity(): Promise<DeviceSecurity> {
    const level = await getEnrolledLevelAsync();
    if (level === SecurityLevel.NONE) return 'none';
    if (level === SecurityLevel.SECRET) return 'device_credential';
    return 'biometric';
  },

  async authenticate(promptMessage) {
    try {
      const result = await authenticateAsync({
        promptMessage,
        cancelLabel: 'Cancelar',
        disableDeviceFallback: false,
        biometricsSecurityLevel: 'weak',
        // Rosto reconhecido já basta, sem toque extra em "Confirmar".
        requireConfirmation: false,
      });
      return result.success ? { ok: true } : authOutcomeFromError(result.error);
    } catch {
      // Ex.: sem Activity em primeiro plano. Tratado como indisponível (a pessoa pode tentar de novo).
      return { ok: false, reason: 'unavailable' };
    }
  },
};
