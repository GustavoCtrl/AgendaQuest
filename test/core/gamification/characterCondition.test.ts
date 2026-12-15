import { addDays } from '@/core/agenda/calendar';
import type { CharacterCondition } from '@/core/gamification/characterCondition';
import {
  characterCondition,
  conditionText,
  rhythmFocus,
  rhythmWindow,
} from '@/core/gamification/characterCondition';
import {
  readCharacterCondition,
  readCompletions,
  readXpEarned,
} from '@/core/gamification/characterRepository';

import type { RepositoryHarness } from '../../support/repositoryHarness';
import { createRepositoryHarness } from '../../support/repositoryHarness';

/** Terça, 15/12/2026, 12:20. */
const NOW = new Date(2026, 11, 15, 12, 20).getTime();
const HOUR = 60 * 60 * 1000;
/** Um instante `days` dias civis antes de hoje, às `hour` horas. */
const ago = (days: number, hour = 9) => addDays(NOW, -days) + hour * HOUR;
const conditionOf = (...completions: number[]) => characterCondition({ completions, now: NOW });

describe('estado do personagem', () => {
  it('quem nunca concluiu nada está Tranquilo', () => {
    expect(conditionOf()).toEqual({ id: 'calm' });
  });

  it('até 3 dias parado segue Tranquilo; 4 a 13, Largado; 14 ou mais, Enferrujado', () => {
    for (const days of [0, 1, 3]) expect(conditionOf(ago(days))).toEqual({ id: 'calm' });
    expect(conditionOf(ago(4))).toEqual({ id: 'slack', idleDays: 4 });
    expect(conditionOf(ago(13))).toEqual({ id: 'slack', idleDays: 13 });
    expect(conditionOf(ago(14))).toEqual({ id: 'rusty', idleDays: 14 });
    expect(conditionOf(ago(400))).toEqual({ id: 'rusty', idleDays: 400 });
  });

  it('conta dias civis, não períodos de 24 h', () => {
    // 23:50 de 4 dias atrás: menos de 4 x 24 h, mas são 4 dias no calendário.
    expect(conditionOf(ago(4, 23.8))).toEqual({ id: 'slack', idleDays: 4 });
    // 00:10 de 3 dias atrás: mais de 3 x 24 h, e ainda são 3 dias.
    expect(conditionOf(ago(3, 0.2))).toEqual({ id: 'calm' });
  });

  it('concluir qualquer coisa hoje tira do Enferrujado na hora', () => {
    expect(conditionOf(ago(30))).toMatchObject({ id: 'rusty' });
    expect(conditionOf(ago(30), NOW)).toEqual({ id: 'calm' });
  });

  it('Em ritmo: 4 dias diferentes dos últimos 7, contando hoje', () => {
    expect(conditionOf(ago(0), ago(2), ago(4))).toEqual({ id: 'calm' });
    expect(conditionOf(ago(0), ago(2), ago(4), ago(6))).toMatchObject({
      id: 'rhythm',
      activeDays: 4,
    });
    // O 7º dia para trás já saiu da semana.
    expect(conditionOf(ago(0), ago(2), ago(4), ago(7))).toEqual({ id: 'calm' });
    // Vários no mesmo dia valem um dia só.
    expect(conditionOf(ago(0, 8), ago(0, 9), ago(0, 10), ago(1))).toEqual({ id: 'calm' });
    expect(conditionOf(...[0, 1, 2, 3, 4, 5, 6].map((days) => ago(days)))).toMatchObject({
      activeDays: 7,
    });
  });

  it('com 3 dias parado ainda pode estar em ritmo; no 4º vira Largado', () => {
    const week = [3, 4, 5, 6].map((days) => ago(days));
    expect(conditionOf(...week)).toMatchObject({ id: 'rhythm', activeDays: 4 });
    expect(
      characterCondition({ completions: week, now: addDays(NOW, 1) + 12 * HOUR }),
    ).toMatchObject({ id: 'slack', idleDays: 4 });
  });

  it('o descanso vence tudo', () => {
    expect(characterCondition({ completions: [ago(40)], now: NOW, resting: true })).toEqual({
      id: 'resting',
    });
  });

  it('a janela do ritmo são os 7 dias civis que terminam hoje', () => {
    expect(rhythmWindow(NOW)).toEqual({
      start: new Date(2026, 11, 9).getTime(),
      end: new Date(2026, 11, 16).getTime(),
    });
  });
});

describe('foco do ritmo', () => {
  const focus = (strength: number, intellect: number) =>
    rhythmFocus({ strength, intellect, discipline: 500 });

  it('os dois a partir de 30% cada um; senão, o maior', () => {
    expect(focus(70, 30)).toBe('both');
    expect(focus(71, 29)).toBe('training');
    expect(focus(29, 71)).toBe('study');
    expect(focus(20, 0)).toBe('training');
    expect(focus(0, 15)).toBe('study');
  });

  it('só compromissos gerais: sem foco', () => {
    expect(focus(0, 0)).toBeNull();
  });
});

describe('texto do estado', () => {
  const text = (condition: CharacterCondition) => {
    const { label, detail } = conditionText(condition);
    // \u00A0: espaço que não quebra a linha.
    return (detail === null ? label : `${label} · ${detail}`).replaceAll('\u00A0', ' ');
  };

  it('diz o estado e o porquê', () => {
    expect(text({ id: 'rhythm', activeDays: 5, focus: 'both' })).toBe(
      'Em ritmo · Treino + Estudo · 5 de 7 dias',
    );
    expect(text({ id: 'rhythm', activeDays: 4, focus: null })).toBe('Em ritmo · 4 de 7 dias');
    expect(text({ id: 'slack', idleDays: 5 })).toBe(
      'Largado · 5 dias parado. Conclua um evento para voltar.',
    );
    expect(text({ id: 'rusty', idleDays: 16 })).toBe(
      'Enferrujado · 16 dias parado. Conclua um evento para voltar.',
    );
    expect(text({ id: 'calm' })).toBe('Tranquilo');
    expect(text({ id: 'resting' })).toBe('Descansando');
  });
});

describe('leitura no banco', () => {
  let harness: RepositoryHarness;
  beforeEach(async () => {
    harness = await createRepositoryHarness();
  });
  afterEach(() => harness.close());

  let nextId = 0;
  async function addEvent(
    status: 'completed' | 'skipped' | 'scheduled',
    at: number,
    { deleted = false, startAt = at }: { deleted?: boolean; startAt?: number } = {},
  ) {
    nextId += 1;
    await harness.handle.db.run(
      `INSERT INTO events (id, module_type, kind, title, start_at, end_at, status, completed_at,
         created_at, updated_at, deleted_at)
       VALUES (?, 'general', 'generic', 'x', ?, ?, ?, ?, 0, 0, ?)`,
      [
        `e${nextId}`,
        startAt,
        startAt + HOUR,
        status,
        status === 'completed' ? at : null,
        deleted ? at : null,
      ],
    );
  }
  async function addXp(attribute: string, amount: number, at: number) {
    nextId += 1;
    await harness.handle.db.run(
      `INSERT INTO xp_ledger (id, attribute, amount, source_type, source_id, earned_at)
       VALUES (?, ?, ?, 'event_completed', ?, ?)`,
      [`x${nextId}`, attribute, amount, `s${nextId}`, at],
    );
  }
  const condition = () => readCharacterCondition(harness.deps.db, NOW);

  it('banco novo: Tranquilo', async () => {
    expect(await condition()).toEqual({ id: 'calm' });
  });

  it('devolve as conclusões da semana e só a última antes dela', async () => {
    for (const days of [40, 20, 9, 6, 2]) await addEvent('completed', ago(days));
    const found = await readCompletions(harness.deps.db, rhythmWindow(NOW));
    expect([...found].sort((a, b) => a - b)).toEqual([ago(9), ago(6), ago(2)]);
  });

  it('pulado, agendado e excluído não contam como atividade', async () => {
    await addEvent('completed', ago(16));
    await addEvent('skipped', ago(1));
    await addEvent('scheduled', ago(0));
    await addEvent('completed', ago(0), { deleted: true });
    expect(await condition()).toEqual({ id: 'rusty', idleDays: 16 });
  });

  it('vale o dia em que concluiu, não o dia marcado', async () => {
    await addEvent('completed', NOW, { startAt: ago(20) });
    expect(await condition()).toEqual({ id: 'calm' });
  });

  it('ignora conclusão no futuro (relógio do aparelho adiantado e depois corrigido)', async () => {
    await addEvent('completed', ago(5));
    await addEvent('completed', addDays(NOW, 3));
    expect(await condition()).toEqual({ id: 'slack', idleDays: 5 });
  });

  it('em ritmo, o foco vem do XP dos mesmos 7 dias', async () => {
    for (const days of [0, 1, 3, 5]) await addEvent('completed', ago(days));
    await addXp('strength', 40, ago(1));
    await addXp('discipline', 50, ago(1));
    await addXp('intellect', 900, ago(7)); // fora da semana
    expect(await readXpEarned(harness.deps.db, rhythmWindow(NOW))).toEqual({
      strength: 40,
      intellect: 0,
      discipline: 50,
    });
    expect(await condition()).toEqual({ id: 'rhythm', activeDays: 4, focus: 'training' });

    await addXp('intellect', 30, ago(0));
    expect(await condition()).toEqual({ id: 'rhythm', activeDays: 4, focus: 'both' });
  });

  it('fora do ritmo, não lê o XP', async () => {
    await addEvent('completed', ago(2));
    const before = harness.recorder.queries.length;
    await condition();
    const queries = harness.recorder.queries.slice(before);
    expect(queries).toHaveLength(1);
    expect(queries[0]?.sql).not.toContain('xp_ledger');
  });
});
