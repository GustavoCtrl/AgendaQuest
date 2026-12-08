import type { EpochMs } from '@/core/types/primitives';

export interface DateTimeFieldProps {
  readonly label: string;
  readonly value: EpochMs;
  readonly onChange: (value: EpochMs) => void;
  /** Mensagem de erro exibida embaixo do campo. */
  readonly error?: string;
  /** Só o dia, sem o botão de hora (ex.: último dia de uma repetição). A hora do valor não muda. */
  readonly dateOnly?: boolean;
}
