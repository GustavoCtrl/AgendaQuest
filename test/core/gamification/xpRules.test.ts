import { disciplineAward, workoutRecordAward, XP_AMOUNTS } from '@/core/gamification/xpRules';

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();

it('Disciplina: +5 concluindo no mesmo dia (local) em que estava marcado, +2 depois', () => {
  expect(disciplineAward(at(8, 7), at(8, 23, 59)).amount).toBe(XP_AMOUNTS.eventOnTime);
  expect(disciplineAward(at(8, 7), at(8, 6)).amount).toBe(XP_AMOUNTS.eventOnTime); // antes do início
  expect(disciplineAward(at(8, 22), at(9, 0, 1)).amount).toBe(XP_AMOUNTS.eventLate);
  expect(disciplineAward(at(8, 7), at(8, 7))).toEqual({
    attribute: 'discipline',
    amount: 5,
    sourceType: 'event_completed',
  });
});

it('Recordes do treino: +5 por exercício, no máximo +15', () => {
  expect(workoutRecordAward(0)).toBeNull();
  expect(workoutRecordAward(1)).toEqual({
    attribute: 'strength',
    amount: 5,
    sourceType: 'workout_overload',
  });
  expect(workoutRecordAward(3)?.amount).toBe(15);
  expect(workoutRecordAward(6)?.amount).toBe(15);
});
