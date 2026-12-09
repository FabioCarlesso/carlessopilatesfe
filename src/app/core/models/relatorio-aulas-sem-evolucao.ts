/**
 * Aulas que já aconteceram e ainda precisam de evolução (carlessopilatesapi#293):
 * as realizadas sem evolução clínica e as que passaram sem ninguém marcar. Só `ADMIN`.
 */
export type SituacaoAulaSemEvolucao = 'NAO_MARCADA' | 'REALIZADA_SEM_EVOLUCAO';

export const SITUACAO_AULA_SEM_EVOLUCAO_LABEL: Record<SituacaoAulaSemEvolucao, string> = {
  NAO_MARCADA: 'Não marcada',
  REALIZADA_SEM_EVOLUCAO: 'Realizada sem evolução'
};

export interface RelatorioAulasSemEvolucaoFiltros {
  profissionalId?: number | null;
  /** Filtra só as linhas; os totais continuam os do período. */
  situacao?: SituacaoAulaSemEvolucao | null;
}

/** Totais do período ou de um profissional; o filtro de situação não os altera. */
export interface TotaisAulasSemEvolucao {
  totalConsideradas: number;
  comEvolucao: number;
  naoMarcadas: number;
  realizadasSemEvolucao: number;
  /** Inteiro, arredondado para baixo; nulo sem aulas. */
  percentualEmDia: number | null;
}

/** `profissionalId` nulo é o grupo "Sem profissional"; `quantidade` é o total de pendentes. */
export interface AulasSemEvolucaoPorProfissional extends TotaisAulasSemEvolucao {
  profissionalId: number | null;
  profissionalNome: string;
  quantidade: number;
}

export interface AulaSemEvolucao {
  aulaId: number;
  data: string;
  /** `HH:mm:ss`; nulo quando a aula nasceu sem horário. */
  horario: string | null;
  pacienteId: number;
  pacienteNome: string;
  profissionalId: number | null;
  profissionalNome: string | null;
  situacao: SituacaoAulaSemEvolucao;
  /** Dias corridos da aula até hoje; `0` é a aula de hoje. */
  diasAtraso: number;
}

export interface RelatorioAulasSemEvolucaoDTO {
  periodo: { inicio: string; fim: string };
  filtros: {
    profissionalId: number | null;
    profissionalNome: string | null;
    situacao: SituacaoAulaSemEvolucao | null;
  };
  resumo: TotaisAulasSemEvolucao & {
    /** Total de pendentes: não marcadas + realizadas sem evolução. */
    totalAulas: number;
    porProfissional: AulasSemEvolucaoPorProfissional[];
  };
  aulas: AulaSemEvolucao[];
  geradoEm: string;
}
