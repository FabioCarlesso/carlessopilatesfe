import { Page } from './paciente';

export type TipoContrato = 'CLT' | 'PJ' | 'AUTONOMO';

export interface ProfissionalResponseDTO {
  id: number;
  nome: string;
  email: string;
  cpf: string;
  telefone: string | null;
  /** Registro no conselho profissional (ex.: `350544-F`). Texto livre: o formato varia por conselho. */
  numeroRegistro: string | null;
  tipoContrato: TipoContrato;
  percentualPagamentoAula: number;
  dataInicio: string;
  ativo: boolean;
  /**
   * Cor do profissional na agenda (#337, carlessopilatesapi#278): `#RRGGBB` em
   * maiúsculas, ou `null` para a cor automática. O FE só grava cores da paleta
   * (`PALETA_PROFISSIONAIS`). Opcional porque respostas anteriores à V63 não a têm.
   */
  cor?: string | null;
  /** Versão do registro para o locking otimista: devolva-a no próximo update. */
  version: number;
}

export interface ProfissionalRequestDTO {
  nome: string;
  email: string;
  cpf: string;
  telefone?: string;
  numeroRegistro?: string;
  tipoContrato: TipoContrato;
  percentualPagamentoAula: number;
  dataInicio: string;
  /** `#RRGGBB` da paleta; omitida, o profissional fica com a cor automática. */
  cor?: string;
}

export interface ProfissionalUpdateDTO {
  nome?: string;
  email?: string;
  telefone?: string;
  numeroRegistro?: string;
  tipoContrato?: TipoContrato;
  percentualPagamentoAula?: number;
  dataInicio?: string;
  /** Omitida mantém a cor atual; a string vazia apaga (volta à automática). */
  cor?: string;
  /** Versão recebida no GET (locking otimista da API); divergente da atual responde `409 concurrent-modification`. */
  version?: number | null;
}

export interface ProfissionalPagamentoAulaDTO {
  aulaId: number;
  data: string;
  pacienteId: number;
  pacienteNome: string;
  pagamentoId: number;
  valorPagamento: number;
  quantidadeAulasPagamento: number;
  valorBaseAula: number;
  percentualPagamentoAula: number;
  valorProfissional: number;
}

export interface ProfissionalResumoDTO {
  id: number;
  nome: string;
  cpf: string;
  numeroRegistro: string | null;
  tipoContrato: TipoContrato;
  percentualPagamentoAula: number;
}

export interface ProfissionalPagamentoPeriodoDTO {
  inicio: string;
  fim: string;
}

export interface ProfissionalPagamentoResumoFinanceiroDTO {
  totalAulas: number;
  quantidadePagamentos: number;
  totalPagamentosBruto: number;
  totalProfissional: number;
}

export interface ProfissionalPagamentoResumoDTO {
  pagamentoId: number;
  valorPagamento: number;
  quantidadeAulasPagamento: number;
  quantidadeAulasNoPeriodo: number;
  valorBaseAula: number;
  totalProfissional: number;
}

export interface ProfissionalPagamentoRelatorioDTO {
  profissional: ProfissionalResumoDTO;
  periodo: ProfissionalPagamentoPeriodoDTO;
  resumo: ProfissionalPagamentoResumoFinanceiroDTO;
  pagamentos: ProfissionalPagamentoResumoDTO[];
  aulas: ProfissionalPagamentoAulaDTO[];
  geradoEm: string;
}

export type ProfissionalPage = Page<ProfissionalResponseDTO>;

export const TIPO_CONTRATO_LABEL: Record<TipoContrato, string> = {
  CLT: 'CLT',
  PJ: 'PJ',
  AUTONOMO: 'Autônomo'
};
