import { DiaSemana, FrequenciaSemanal, PagamentoResponseDTO, PlanoResponseDTO } from '../../core/models/plano';
import { paraData, somarDias } from './calendario';
import { MESES_POR_TIPO } from './renovacao-plano';

/**
 * Cobrança proporcional (issue #320, carlessopilatesapi#262): a cobrança de um
 * mês pode ter menos sessões que o pacote do plano — o paciente que faz 8 e vai
 * viajar, fazendo 5. Tudo aqui é função pura e espelha a conta da API, para a
 * sugestão da tela bater com o que a API calcularia sem `valor`.
 */

/** Aulas por mês de cada frequência, como o `FrequenciaSemanal.getAulasPorMes()` da API. */
export const AULAS_POR_MES: Record<FrequenciaSemanal, number> = {
  UMA_VEZ: 4,
  DUAS_VEZES: 8,
  TRES_VEZES: 12
};

/** `Date.getDay()` de cada dia da semana do plano. */
const INDICE_DIA: Record<DiaSemana, number> = {
  SUNDAY: 0,
  MONDAY: 1,
  TUESDAY: 2,
  WEDNESDAY: 3,
  THURSDAY: 4,
  FRIDAY: 5,
  SATURDAY: 6
};

/** Pacote cheio do plano: aulas por mês da frequência × meses do tipo (4, 8 ou 12 no mensal). */
export function tamanhoDoPacote(plano: Pick<PlanoResponseDTO, 'frequenciaSemanal' | 'tipo'>): number {
  return AULAS_POR_MES[plano.frequenciaSemanal] * MESES_POR_TIPO[plano.tipo];
}

/** Valor em centavos inteiros, para as contas não acumularem o erro do ponto flutuante. */
function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

/** `numerador ÷ denominador` arredondado meio para cima, como o `RoundingMode.HALF_UP` (valores positivos). */
function dividirMeioParaCima(numerador: number, denominador: number): number {
  return Math.floor((2 * numerador + denominador) / (2 * denominador));
}

/**
 * Valor sugerido para `sessoes` de um pacote de `pacote` aulas: `valor × sessões ÷ pacote`, em 2 casas, meio para
 * cima. Multiplica antes de dividir, como a API: R$ 200 × 5 ÷ 12 = R$ 83,33, e não 5 × R$ 16,67 = R$ 83,35.
 */
export function valorProporcional(valorDoPlano: number, sessoes: number, pacote: number): number {
  if (!(pacote > 0) || !(sessoes > 0)) return 0;
  return dividirMeioParaCima(emCentavos(valorDoPlano) * sessoes, pacote) / 100;
}

/** `valor ÷ sessões`, em 2 casas, meio para cima — o `valorPorAula` que a API devolve. `null` sem sessões. */
export function valorPorSessao(valor: number | null | undefined, sessoes: number | null | undefined): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || !sessoes || sessoes <= 0) return null;
  return dividirMeioParaCima(emCentavos(valor), sessoes) / 100;
}

/** Verdadeiro para um inteiro de 1 até o pacote do plano: a faixa que a API aceita em `aulasPacote`. */
export function sessoesValidas(sessoes: unknown, pacote: number): sessoes is number {
  return typeof sessoes === 'number' && Number.isInteger(sessoes) && sessoes >= 1 && sessoes <= pacote;
}

/**
 * Última aula de um pacote de `sessoes` aulas que começa em `inicio` (`yyyy-MM-dd`): a `sessoes`-ésima ocorrência dos
 * dias do plano a partir do início, inclusive. É o `periodoFim` que a API grava (#243). `null` em plano sem dias.
 */
export function fimDoPacote(
  plano: Pick<PlanoResponseDTO, 'diasSemana'>,
  inicio: string,
  sessoes: number
): string | null {
  const dias = new Set((plano.diasSemana ?? []).map(dia => INDICE_DIA[dia]));
  if (dias.size === 0 || !(sessoes > 0)) return null;
  let data = inicio;
  let contadas = 0;
  // Uma volta completa de semanas por sessão basta: o limite só evita laço infinito com entrada inesperada.
  for (let passos = 0; passos < sessoes * 7 + 7; passos++) {
    if (dias.has(paraData(data).getDay())) {
      contadas++;
      if (contadas === sessoes) return data;
    }
    data = somarDias(data, 1);
  }
  return null;
}

/** Cobrança complementar de uma aula reservada convertida (carlessopilatesapi#263): não tem pacote de aulas. */
export function ehComplemento(pagamento: Pick<PagamentoResponseDTO, 'tipo'>): boolean {
  return pagamento.tipo === 'COMPLEMENTO';
}

/** Cobrança com período de ausência e aulas reservadas (carlessopilatesapi#263). */
export function temReserva(pagamento: Pick<PagamentoResponseDTO, 'reservaInicio'>): boolean {
  return !!pagamento.reservaInicio;
}

/**
 * A cobrança aceita "Ajustar sessões": ainda não paga (depois de paga, as aulas
 * já existem), de pacote e sem reserva. O complemento não tem pacote (a API
 * responde 422), e na cobrança com reserva o ajuste daqui mandaria o pacote sem
 * as datas de ausência — o `PATCH /pagamentos/{id}/pacote` substitui tudo e
 * apagaria a reserva em silêncio. Essa cobrança é ajustada pela tela da reserva
 * (issue #321).
 */
export function podeAjustarSessoes(
  pagamento: Pick<PagamentoResponseDTO, 'status' | 'tipo' | 'reservaInicio'>
): boolean {
  const emAberto = pagamento.status === 'PENDENTE' || pagamento.status === 'VENCIDO';
  return emAberto && !ehComplemento(pagamento) && !temReserva(pagamento);
}
