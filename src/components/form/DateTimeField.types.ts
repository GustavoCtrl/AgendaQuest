import type { EpochMs } from '@/core/types/primitives';

export interface DateTimeFieldProps {
  readonly label: string;
  readonly value: EpochMs;
  readonly onChange: (value: EpochMs) => void;
  /** Mensagem de erro exibida embaixo do campo. */
  readonly error?: string;
}
