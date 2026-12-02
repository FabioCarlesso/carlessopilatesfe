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
 * Datas de um pacote de `sessoes` aulas que começa em `inicio` (`yyyy-MM-dd`): as próximas ocorrências dos dias do
 * plano a partir do início, inclusive — as mesmas que a API gera (#243). Vazio em plano sem dias.
 */
export function datasDoPacote(
  plano: Pick<PlanoResponseDTO, 'diasSemana'>,
  inicio: string,
  sessoes: number
): string[] {
  const dias = new Set((plano.diasSemana ?? []).map(dia => INDICE_DIA[dia]));
  if (dias.size === 0 || !(sessoes > 0)) return [];
  const datas: string[] = [];
  let data = inicio;
  // Uma volta completa de semanas por sessão basta: o limite só evita laço infinito com entrada inesperada.
  for (let passos = 0; passos < sessoes * 7 + 7 && datas.length < sessoes; passos++) {
    if (dias.has(paraData(data).getDay())) datas.push(data);
    data = somarDias(data, 1);
  }
  return datas.length === sessoes ? datas : [];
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
  const datas = datasDoPacote(plano, inicio, sessoes);
  return datas.length > 0 ? datas[datas.length - 1] : null;
}

/**
 * Percentual da reserva usado só para **estimar** o valor numa cobrança que ainda não tem reserva gravada: a API não
 * expõe a configuração (`app.cobranca.percentual-reserva`, 70 por padrão). Por isso, com reserva e sem valor editado,
 * a tela não manda `valor` e deixa a API calcular com o percentual verdadeiro. Numa cobrança que já tem reserva, vale
 * o `percentualReserva` dela.
 */
export const PERCENTUAL_RESERVA_ESTIMADO = 70;

/**
 * Quantas datas do pacote caem no período de ausência (`reservaInicio` a `reservaFim`, inclusivos): as aulas que
 * nascem reservadas (carlessopilatesapi#263). `0` com o período incompleto ou invertido.
 */
export function contarReservadas(
  plano: Pick<PlanoResponseDTO, 'diasSemana'>,
  inicio: string,
  sessoes: number,
  reservaInicio: string | null | undefined,
  reservaFim: string | null | undefined
): number {
  if (!reservaInicio || !reservaFim || reservaFim < reservaInicio) return 0;
  return datasDoPacote(plano, inicio, sessoes).filter(data => data >= reservaInicio && data <= reservaFim).length;
}

/** Percentual em centésimos inteiros (70 → 7000; 66,67 → 6667), para as contas ficarem em inteiros. */
function emCentesimos(percentual: number): number {
  return Math.round(percentual * 100);
}

/**
 * Valor sugerido com reserva (issue #321), a fórmula da API: `valor do plano × (normais × 100 + reservadas ×
 * percentual) ÷ (pacote × 100)`, em 2 casas, meio para cima — multiplicando antes de dividir. R$ 400, 8 aulas, 5
 * normais e 3 reservadas a 70%: R$ 355,00. Sem reservadas, é o {@link valorProporcional}.
 */
export function valorSugerido(
  valorDoPlano: number,
  pacote: number,
  normais: number,
  reservadas: number,
  percentual: number
): number {
  if (!(pacote > 0) || normais < 0 || reservadas < 0 || normais + reservadas <= 0) return 0;
  const pesos = normais * 10_000 + reservadas * emCentesimos(percentual);
  return dividirMeioParaCima(emCentavos(valorDoPlano) * pesos, pacote * 10_000) / 100;
}

/** Valor de uma aula reservada do plano: `valor ÷ pacote × percentual`, na mesma conta da API (R$ 400/8 a 70%: R$ 35). */
export function valorDaReservada(valorDoPlano: number, pacote: number, percentual: number): number {
  return valorSugerido(valorDoPlano, pacote, 0, 1, percentual);
}

/**
 * Estimativa do complemento ao converter uma aula reservada (issue #321): a diferença para a aula cheia,
 * `valor × (100 − percentual) ÷ (normais × 100 + reservadas × percentual)`, a partir do valor da cobrança (R$ 355 com
 * 5 + 3 a 70%: R$ 15,00). É só estimativa: a API calcula sobre o valor de cada aula gerada, e a tela deixa o valor
 * para ela quando a recepção não informa outro. `null` sem os dados da reserva.
 */
export function complementoEstimado(
  pagamento: Pick<PagamentoResponseDTO, 'valor' | 'aulasPacote' | 'aulasReservadas' | 'percentualReserva'>
): number | null {
  const { valor, aulasPacote, aulasReservadas, percentualReserva } = pagamento;
  if (typeof percentualReserva !== 'number' || percentualReserva <= 0 || percentualReserva >= 100) return null;
  if (!aulasPacote || !aulasReservadas || aulasReservadas <= 0) return null;
  const normais = aulasPacote - aulasReservadas;
  const p = emCentesimos(percentualReserva);
  const denominador = normais * 10_000 + aulasReservadas * p;
  if (denominador <= 0) return null;
  return dividirMeioParaCima(emCentavos(valor) * (10_000 - p), denominador) / 100;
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
 * já existem) e de pacote — o complemento não tem pacote (a API responde 422).
 * A cobrança com reserva também se ajusta: o diálogo reenvia as datas de
 * ausência (issue #321), porque o `PATCH /pagamentos/{id}/pacote` substitui tudo
 * e, sem elas, apagaria a reserva.
 */
export function podeAjustarSessoes(pagamento: Pick<PagamentoResponseDTO, 'status' | 'tipo'>): boolean {
  const emAberto = pagamento.status === 'PENDENTE' || pagamento.status === 'VENCIDO';
  return emAberto && !ehComplemento(pagamento);
}

/**
 * A cobrança aceita "Excluir" (issue #330, carlessopilatesapi#272): ainda não
 * paga e de pacote. Pagamento pago não sai (a API responde `409`; para mudá-lo
 * há a correção) e o complemento de aula convertida também não (`422`), porque o
 * valor dele já compõe a aula de outro pagamento.
 */
export function podeExcluirPagamento(pagamento: Pick<PagamentoResponseDTO, 'status' | 'tipo'>): boolean {
  const emAberto = pagamento.status === 'PENDENTE' || pagamento.status === 'VENCIDO';
  return emAberto && !ehComplemento(pagamento);
}
