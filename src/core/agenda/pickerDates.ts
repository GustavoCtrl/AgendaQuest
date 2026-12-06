import type { EpochMs } from '../types/primitives';
import { toLocalDate } from '../types/primitives';

/**
 * Conversões para os diálogos do @expo/ui (Jetpack Compose), conferidas no código nativo (DatePickerView.kt):
 *
 * - DatePickerDialog trabalha com a MEIA-NOITE UTC do dia (padrão do DatePicker do Material 3).
 *   Passar um instante local qualquer abriria o dia errado perto da meia-noite (ex.: 22:00 em São Paulo
 *   já é o dia seguinte em UTC). Entrada: 'YYYY-MM-DD' (o JS lê como meia-noite UTC). Saída: ler com getUTC*.
 * - TimePickerDialog trabalha no fuso LOCAL: recebe um instante e devolve o mesmo dia com hora/minuto novos.
 */

/** `initialDate` do DatePickerDialog: o dia civil local de `instant`. */
export function toDatePickerInitial(instant: EpochMs): string {
  return toLocalDate(new Date(instant));
}

/** Dia escolhido no DatePickerDialog + hora local de `timeSource` → instante local. */
export function applyPickedDate(picked: Date, timeSource: EpochMs): EpochMs {
  const time = new Date(timeSource);
  return new Date(
    picked.getUTCFullYear(),
    picked.getUTCMonth(),
    picked.getUTCDate(),
    time.getHours(),
    time.getMinutes(),
  ).getTime();
}

/** `initialDate` do TimePickerDialog: o próprio instante. */
export function toTimePickerInitial(instant: EpochMs): string {
  return new Date(instant).toISOString();
}

/**
 * Hora/minuto escolhidos no TimePickerDialog + dia local de `dateSource` → instante local.
 * Usa só hora e minuto do resultado: o dia vem sempre do valor atual do campo, e segundos zeram.
 */
export function applyPickedTime(picked: Date, dateSource: EpochMs): EpochMs {
  const date = new Date(dateSource);
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    picked.getHours(),
    picked.getMinutes(),
  ).getTime();
}
