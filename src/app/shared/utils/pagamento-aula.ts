import { AulaResponseDTO, StatusPagamento } from '../../core/models/plano';

/**
 * Selo de pagamento em aberto na aula (issue #347). Desde a carlessopilatesapi#284
 * a aula nasce com a cobrança, e a agenda tem aulas de quem ainda não pagou.
 */
export type PagamentoEmAberto = Exclude<StatusPagamento, 'PAGO'>;

export const PAGAMENTO_EM_ABERTO_LABEL: Record<PagamentoEmAberto, string> = {
  PENDENTE: 'Pagamento pendente',
  VENCIDO: 'Pagamento vencido'
};

/** Forma curta, para o chip da grade. */
export const PAGAMENTO_EM_ABERTO_CURTO: Record<PagamentoEmAberto, string> = {
  PENDENTE: 'Pgto. pendente',
  VENCIDO: 'Pgto. vencido'
};

export const PAGAMENTO_EM_ABERTO_CLASSE: Record<PagamentoEmAberto, string> = {
  PENDENTE: 'badge badge--warning badge-pagamento',
  VENCIDO: 'badge badge--danger badge-pagamento'
};

/** `null` na aula paga e com o campo nulo (sem permissão) ou ausente (API anterior à carlessopilatesapi#286). */
export function pagamentoEmAberto(aula: Pick<AulaResponseDTO, 'statusPagamento'>): PagamentoEmAberto | null {
  const status = aula.statusPagamento;
  return status === 'PENDENTE' || status === 'VENCIDO' ? status : null;
}
