import { AulaResponseDTO, PagamentoResponseDTO } from '../../core/models/plano';
import { ehComplemento } from './cobranca-proporcional';

/**
 * O pagamento aceita "Corrigir" (issue #322, carlessopilatesapi#267): já `PAGO`
 * e de pacote. O em aberto se ajusta por "Ajustar sessões"; o complemento de
 * aula convertida a API recusa (`422`), porque o valor dele compõe a aula de
 * outro pagamento. O papel (`ADMIN`) quem confere é a tela.
 */
export function podeCorrigirPagamento(pagamento: Pick<PagamentoResponseDTO, 'status' | 'tipo'>): boolean {
  return pagamento.status === 'PAGO' && !ehComplemento(pagamento);
}

/**
 * Aulas que a redução para `aulasPacote` apaga: a API mantém as primeiras do
 * pagamento por data e remove as demais. A ordem de desempate (horário, id) é
 * só para a prévia ficar estável.
 */
export function aulasARemover(aulas: readonly AulaResponseDTO[], aulasPacote: number): AulaResponseDTO[] {
  const ordenadas = [...aulas].sort(
    (a, b) =>
      a.data.localeCompare(b.data) || (a.horario ?? '').localeCompare(b.horario ?? '') || a.id - b.id
  );
  return ordenadas.slice(Math.max(aulasPacote, 0));
}

/**
 * Por que a API recusaria (`409`) apagar a aula, ou `null` se ela pode sair:
 * realizada, de feriado, com sessão ou reservada com data passada. A reservada
 * futura sai. A convertida de reserva não vem marcada na aula: essa só a API
 * detecta, e o `409` dela aparece no diálogo.
 */
export function impedimentoDeRemocao(aula: AulaResponseDTO, hoje: string): string | null {
  if (aula.feriado) return 'aula de feriado';
  if (aula.reservada) return aula.data < hoje ? 'reservada com data passada' : null;
  if (aula.realizada) return 'já realizada';
  if (aula.sessaoId != null) return 'tem atendimento';
  return null;
}
