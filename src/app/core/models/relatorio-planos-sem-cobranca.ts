import { DiaSemana, FrequenciaSemanal, TipoPagamento } from './plano';

/**
 * Planos ativos sem cobrança vigente (carlessopilatesapi#292), para `ADMIN`,
 * `RECEPCAO` e `FINANCEIRO`.
 */
export type SituacaoCobrancaPlano = 'SEM_COBRANCA' | 'ENCERRADO' | 'A_ENCERRAR';

export const SITUACAO_COBRANCA_PLANO_LABEL: Record<SituacaoCobrancaPlano, string> = {
  SEM_COBRANCA: 'Sem cobrança',
  ENCERRADO: 'Período encerrado',
  A_ENCERRAR: 'A encerrar'
};

export interface PlanoSemCobranca {
  paciente: { id: number; nome: string; telefone: string | null };
  plano: {
    id: number;
    tipo: TipoPagamento;
    frequenciaSemanal: FrequenciaSemanal;
    diasSemana: DiaSemana[];
    /** `HH:mm:ss`, ou nulo em plano sem horário. */
    horario: string | null;
    valor: number;
  };
  situacao: SituacaoCobrancaPlano;
  /** Da última cobrança do paciente, como os três seguintes; nulos sem cobrança. */
  periodoFim: string | null;
  /** Negativo com o período encerrado. */
  diasRestantes: number | null;
  aulasRealizadas: number | null;
  aulasPacote: number | null;
  periodoInicioSugerido: string;
}

export interface RelatorioPlanosSemCobrancaDTO {
  /** Antecedência aplicada. */
  dias: number;
  totais: {
    total: number;
    semCobranca: number;
    encerrados: number;
    aEncerrar: number;
    /** Soma dos planos sem cobrança e encerrados; os a encerrar não entram. */
    valorNaoLancado: number;
  };
  planos: PlanoSemCobranca[];
  geradoEm: string;
}
