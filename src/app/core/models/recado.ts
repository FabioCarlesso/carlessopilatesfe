/**
 * Recados da equipe (issue #336, carlessopilatesapi#277): o bloco de recados da
 * planilha da recepção ("GABI RETORNA 09/12"). Toda a equipe lê, cria, edita e
 * resolve; só o autor (`criadoPor`) ou o `ADMIN` exclui.
 */
export type SituacaoRecado = 'ABERTO' | 'RESOLVIDO' | 'TODOS';

/** Limite do texto, o mesmo da API (`400` acima dele). */
export const RECADO_TEXTO_MAX = 500;

/**
 * Corpo do `POST /recados` e do `PUT /recados/{id}`. O `PUT` substitui os quatro
 * campos: o ausente é apagado.
 */
export interface RecadoRequestDTO {
  texto: string;
  /** Destinatário; `null` = recado geral. */
  profissionalId: number | null;
  pacienteId: number | null;
  /** `yyyy-MM-dd`: a partir de quando o recado aparece no dia; `null` = sempre. */
  dataLembrete: string | null;
}

export interface RecadoResponseDTO {
  id: number;
  texto: string;
  profissionalId: number | null;
  profissionalNome: string | null;
  pacienteId: number | null;
  pacienteNome: string | null;
  dataLembrete: string | null;
  resolvido: boolean;
  /** E-mail de quem resolveu; `null` enquanto aberto. */
  resolvidoPor: string | null;
  resolvidoEm: string | null;
  /** E-mail do autor, o único que exclui além do `ADMIN`. */
  criadoPor: string | null;
  dataCriacao: string | null;
  alteradoPor?: string | null;
  dataAtualizacao?: string | null;
}

export interface RecadoFiltro {
  situacao?: SituacaoRecado;
  /** `yyyy-MM-dd`: os sem lembrete e os com lembrete até essa data. */
  data?: string | null;
  pacienteId?: number | null;
}
