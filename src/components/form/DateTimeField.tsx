import { formatDayTitle, formatTime } from '@/core/agenda/format';

import { DateTimeFieldLayout } from './DateTimeFieldLayout';
import type { DateTimeFieldProps } from './DateTimeField.types';

/**
 * Versão de reserva (iOS/web). O app é Android-first: a versão com seletores nativos está em
 * DateTimeField.android.tsx. No iOS ela ganhará o DatePicker do @expo/ui/swift-ui.
 */
export function DateTimeField({ label, value, error }: DateTimeFieldProps) {
  return (
    <DateTimeFieldLayout
      label={label}
      dateText={formatDayTitle(value)}
      timeText={formatTime(value)}
      error={error}
    />
  );
}
