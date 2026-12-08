import { Alert } from 'react-native';

import type { SeriesScope } from '@/core/agenda/eventSeries';

/**
 * O que perguntar ao salvar ou excluir uma repetição:
 * - 'save': só título/notas/horários mudaram → "Só este" ou "Este e os próximos";
 * - 'change-rule': a regra mudou → só faz sentido a partir deste ("Este e os próximos");
 * - 'stop': escolheu "Não repete" → este fica avulso e os próximos saem;
 * - 'delete': excluir só este ou este e os próximos.
 */
export type SeriesScopeQuestion = 'save' | 'change-rule' | 'stop' | 'delete';

/** Nos próximos, o que já tem registro não muda nem sai (regra da série). */
const KEEPS_RECORDS = 'Os próximos que já foram concluídos ou têm registros ficam como estão.';

interface Choice {
  readonly text: string;
  readonly scope: SeriesScope;
  readonly destructive?: boolean;
}

function dialog(question: SeriesScopeQuestion, title: string) {
  switch (question) {
    case 'save':
      return {
        heading: 'Salvar evento repetido',
        message: `Aplicar as mudanças só a este ou também aos próximos? ${KEEPS_RECORDS}`,
        choices: [
          { text: 'Só este', scope: 'this' },
          { text: 'Este e os próximos', scope: 'following' },
        ] satisfies Choice[],
      };
    case 'change-rule':
      return {
        heading: 'Alterar a repetição?',
        message: `A nova regra vale a partir deste evento; os anteriores ficam como estão. ${KEEPS_RECORDS}`,
        choices: [{ text: 'Salvar', scope: 'following' }] satisfies Choice[],
      };
    case 'stop':
      return {
        heading: 'Parar de repetir?',
        message: `Este evento fica avulso e os próximos saem da agenda; os anteriores ficam. ${KEEPS_RECORDS}`,
        choices: [
          { text: 'Parar de repetir', scope: 'following', destructive: true },
        ] satisfies Choice[],
      };
    case 'delete':
      return {
        heading: 'Excluir evento repetido',
        message: `"${title}" se repete. Excluir só este ou também os próximos? ${KEEPS_RECORDS}`,
        choices: [
          { text: 'Só este', scope: 'this', destructive: true },
          { text: 'Este e os próximos', scope: 'following', destructive: true },
        ] satisfies Choice[],
      };
  }
}

/** Pergunta o escopo. null = cancelou (botão ou toque fora do diálogo). */
export function askSeriesScope(
  question: SeriesScopeQuestion,
  title: string,
): Promise<SeriesScope | null> {
  const { heading, message, choices } = dialog(question, title);
  return new Promise((resolve) => {
    Alert.alert(
      heading,
      message,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(null) },
        ...choices.map((choice: Choice) => ({
          text: choice.text,
          style: choice.destructive === true ? ('destructive' as const) : ('default' as const),
          onPress: () => resolve(choice.scope),
        })),
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}
