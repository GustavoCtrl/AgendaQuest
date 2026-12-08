import { DatePickerDialog, Host, TimePickerDialog } from '@expo/ui/jetpack-compose';
import { useState } from 'react';

import { formatDayTitle, formatTime } from '@/core/agenda/format';
import {
  applyPickedDate,
  applyPickedTime,
  toDatePickerInitial,
  toTimePickerInitial,
} from '@/core/agenda/pickerDates';

import { DateTimeFieldLayout } from './DateTimeFieldLayout';
import type { DateTimeFieldProps } from './DateTimeField.types';
import { PICKER_COLOR_OVERRIDES, PICKER_COLOR_SCHEME } from './pickerTheme';

/**
 * Data e hora com os diálogos nativos do Material 3 (@expo/ui). Padrão da documentação: o diálogo
 * é montado dentro de um <Host> só enquanto está aberto, e quem chama o fecha nos callbacks.
 * O <Host> recebe o tema claro do app (pickerTheme.ts) para não herdar o modo escuro do aparelho.
 */
export function DateTimeField({ label, value, onChange, error, dateOnly }: DateTimeFieldProps) {
  const [open, setOpen] = useState<'date' | 'time' | null>(null);
  const close = () => setOpen(null);

  return (
    <>
      <DateTimeFieldLayout
        label={label}
        dateText={formatDayTitle(value)}
        timeText={dateOnly ? undefined : formatTime(value)}
        error={error}
        onPressDate={() => setOpen('date')}
        onPressTime={() => setOpen('time')}
      />
      {open === 'date' ? (
        <Host colorScheme={PICKER_COLOR_SCHEME} colorOverrides={PICKER_COLOR_OVERRIDES}>
          <DatePickerDialog
            initialDate={toDatePickerInitial(value)}
            confirmButtonLabel="OK"
            dismissButtonLabel="Cancelar"
            onDateSelected={(picked) => {
              close();
              onChange(applyPickedDate(picked, value));
            }}
            onDismissRequest={close}
          />
        </Host>
      ) : null}
      {open === 'time' ? (
        <Host colorScheme={PICKER_COLOR_SCHEME} colorOverrides={PICKER_COLOR_OVERRIDES}>
          <TimePickerDialog
            initialDate={toTimePickerInitial(value)}
            is24Hour
            confirmButtonLabel="OK"
            dismissButtonLabel="Cancelar"
            onDateSelected={(picked) => {
              close();
              onChange(applyPickedTime(picked, value));
            }}
            onDismissRequest={close}
          />
        </Host>
      ) : null}
    </>
  );
}
