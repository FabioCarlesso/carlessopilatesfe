export type TipoPagamento = 'MENSAL' | 'TRIMESTRAL' | 'ANUAL';
export type FrequenciaSemanal = 'UMA_VEZ' | 'DUAS_VEZES' | 'TRES_VEZES';
export type DiaSemana = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';
export type StatusPagamento = 'PENDENTE' | 'PAGO' | 'VENCIDO';
export type FormaPagamento = 'PIX' | 'CARTAO_CREDITO' | 'CARTAO_DEBITO' | 'DINHEIRO' | 'TRANSFERENCIA';

export interface PlanoResponseDTO {
  id: number;
  pacienteId: number;
  tipo: TipoPagamento;
  valor: number;
  frequenciaSemanal: FrequenciaSemanal;
  dataInicio: string;
  diasSemana: DiaSemana[];
  ativo: boolean;
  /** `HH:mm:ss` das aulas em todos os `diasSemana`, ou `null` em plano sem horário. */
  horario: string | null;
}

export interface PlanoRequestDTO {
  pacienteId: number;
  tipo: TipoPagamento;
  valor: number;
  frequenciaSemanal: FrequenciaSemanal;
  dataInicio: string;
  diasSemana: DiaSemana[];
  /** Opcional: copiado para cada aula gerada pela cobrança. */
  horario?: string | null;
}

/** Tipo da cobrança (carlessopilatesapi#263). */
export type TipoCobranca = 'PACOTE' | 'COMPLEMENTO';

export interface PagamentoResponseDTO {
  id: number;
  pacienteId: number;
  pacienteNome: string;
  planoId: number;
  valor: number;
  status: StatusPagamento;
  dataPagamento: string | null;
  dataVencimento: string;
  periodoInicio: string;
  periodoFim: string;
  /**
   * Como o pagamento foi recebido, informado só na confirmação (`pagar`). `null`
   * em pagamento ainda não confirmado e nos confirmados antes da #215 da API.
   */
  formaPagamento?: FormaPagamento | null;
  /**
   * Tamanho do pacote da cobrança e quantas das aulas do pagamento já estão
   * realizadas, feriados inclusive (carlessopilatesapi#243). O pacote é o do
   * plano (4/8/12 aulas por mês × meses do tipo) ou menos, no mês com cobrança
   * proporcional (issue #320, carlessopilatesapi#262). Opcionais para tolerar a
   * API anterior.
   */
  aulasPacote?: number;
  aulasRealizadas?: number;
  /** `valor ÷ aulasPacote`, em 2 casas (carlessopilatesapi#262). Opcional para tolerar a API anterior. */
  valorPorAula?: number;
  /**
   * `PACOTE` (as cobranças de sempre) ou `COMPLEMENTO`, a diferença de uma aula
   * reservada convertida (carlessopilatesapi#263). Ausente na API anterior: pacote.
   */
  tipo?: TipoCobranca;
  /**
   * Período de ausência com reserva de horário (carlessopilatesapi#263): as
   * aulas dessas datas são reservadas e cobradas pelo percentual da reserva.
   * `null` sem reserva. A recepção lança e ajusta no formulário de cobrança e
   * no "Ajustar sessões" (issue #321).
   */
  reservaInicio?: string | null;
  reservaFim?: string | null;
  /** Datas do pacote que caem no período de ausência; `0` sem reserva. */
  aulasReservadas?: number;
  /** Percentual da reserva gravado na cobrança (ex.: `70`); `null` sem reserva. */
  percentualReserva?: number | null;
  /** Na cobrança `COMPLEMENTO`, a aula reservada que foi convertida. */
  aulaComplementoId?: number | null;
  /**
   * Aulas ainda não realizadas que ficaram sem profissional ao serem geradas —
   * horário lotado ou fora da disponibilidade do fisioterapeuta padrão
   * (issue #300, carlessopilatesapi#245). Maior que zero pede atribuição manual.
   */
  aulasSemProfissional?: number;
  /**
   * O pagamento tem correção registrada pelo `ADMIN` (issue #322,
   * carlessopilatesapi#267). Ausente na API anterior: não corrigido.
   */
  corrigido?: boolean;
}

/** Teto do `motivo` da correção, o mesmo da API. */
export const CORRECAO_MOTIVO_MAX = 500;

/**
 * Corpo de `PATCH /pagamentos/{id}/correcao` (carlessopilatesapi#267): corrige
 * um pagamento já `PAGO`. `aulasPacote` só reduz (de 1 até o pacote atual) e,
 * ausente, mantém o pacote e as aulas.
 */
export interface PagamentoCorrecaoRequestDTO {
  valor: number;
  aulasPacote?: number;
  motivo: string;
}

/** Uma correção do histórico (`GET /pagamentos/{id}/correcoes`), da mais recente para a mais antiga. */
export interface PagamentoCorrecaoDTO {
  id: number;
  pagamentoId: number;
  valorAnterior: number;
  valorNovo: number;
  aulasAnterior: number;
  aulasNovo: number;
  periodoFimAnterior: string;
  periodoFimNovo: string;
  aulasRemovidas: number;
  motivo: string;
  /** E-mail de quem corrigiu, gravado na hora. */
  registradoPor: string;
  /** `yyyy-MM-ddTHH:mm:ss` na hora do estúdio. */
  registradoEm: string;
}

export interface PagamentoRequestDTO {
  pacienteId: number;
  planoId: number;
  /** Ausente, a API usa o valor sugerido (proporcional e, com reserva, o percentual dela). */
  valor?: number;
  dataVencimento: string;
  periodoInicio: string;
  /**
   * Sessões desta cobrança, de 1 até o pacote do plano (issue #320,
   * carlessopilatesapi#262). Ausente, a API usa o pacote cheio do plano.
   */
  aulasPacote?: number;
  /**
   * Período de ausência (issue #321, carlessopilatesapi#263), inclusivo: as
   * datas do pacote dentro dele viram aulas reservadas. Os dois vão juntos.
   */
  reservaInicio?: string | null;
  reservaFim?: string | null;
}

/**
 * Corpo de `PATCH /pagamentos/{id}/pacote` (carlessopilatesapi#262): ajusta as
 * sessões de uma cobrança ainda não paga. `valor` ausente usa o proporcional.
 */
/**
 * Corpo do `PATCH /pagamentos/{id}/pacote`. É substituição completa
 * (carlessopilatesapi#263): sem `reservaInicio`/`reservaFim`, a cobrança fica sem
 * reserva — quem ajusta uma cobrança com reserva precisa reenviar as datas.
 */
export interface PagamentoPacoteRequestDTO {
  aulasPacote: number;
  valor?: number;
  reservaInicio?: string | null;
  reservaFim?: string | null;
}

/** Resposta do `PATCH /aulas/{id}/converter-reserva` (carlessopilatesapi#263). */
export interface ConversaoReservaResponseDTO {
  aula: AulaResponseDTO;
  complemento: PagamentoResponseDTO;
}

export interface AulaResponseDTO {
  id: number;
  pacienteId: number;
  pacienteNome: string;
  pagamentoId: number;
  data: string;
  /** `HH:mm:ss`, ou `null` em aula sem horário (anterior à #106 da API ou de plano sem horário). */
  horario: string | null;
  realizada: boolean;
  profissionalId?: number | null;
  profissionalNome?: string | null;
  /**
   * Aula que caiu num bloqueio de feriado de dia inteiro (issue #299,
   * carlessopilatesapi#244): vem com `realizada = true` e conta repasse, mas não
   * foi dada. Opcional para tolerar a API anterior — ausente equivale a `false`.
   */
  feriado?: boolean;
  /**
   * Aula do período de ausência, com o horário reservado (issue #321,
   * carlessopilatesapi#263): vem com `realizada = true` — ocupa a vaga, consome
   * o pacote e gera repasse —, mas não foi dada. Não aceita realizar, remarcar
   * nem atendimento; pode ser convertida em aula normal. Ausente equivale a `false`.
   */
  reservada?: boolean;
  /**
   * Sessão do atendimento vinculada à aula (issue #303, carlessopilatesapi#246);
   * `null` enquanto a aula não tem atendimento. Opcional para tolerar a API
   * anterior, que não a envia.
   */
  sessaoId?: number | null;
  /** Se a sessão do atendimento já tem evolução; `false` sem sessão. Opcional pelo mesmo motivo. */
  temEvolucao?: boolean;
  /**
   * Confirmação da aula pela recepção (issue #334, carlessopilatesapi#275):
   * `PENDENTE` em toda aula nova e nas anteriores à V60. Os campos desta
   * seção são opcionais para tolerar a API anterior — ausente vale `PENDENTE`.
   */
  statusConfirmacao?: StatusConfirmacao | null;
  /** Desfecho da ausência; preenchido só com `statusConfirmacao = NAO_VEM`. */
  desfechoAusencia?: DesfechoAusencia | null;
  confirmacaoObservacao?: string | null;
  /** E-mail de quem marcou a confirmação ou a ausência. */
  confirmacaoPor?: string | null;
  /** `yyyy-MM-ddTHH:mm:ss`, na hora do estúdio. */
  confirmacaoEm?: string | null;
  /** A aula é a reposição de uma ausência justificada, já remarcada. */
  reposicao?: boolean;
  /** Telefone do paciente, como cadastrado (com ou sem máscara), para o WhatsApp. */
  pacienteTelefone?: string | null;
  /** Posição da aula entre as aulas do mesmo pagamento (o "1" de "1/4"). */
  numeroNoPacote?: number | null;
  /** Quantas aulas o pagamento da aula tem (o "4" de "1/4"). */
  aulasPacote?: number | null;
  /**
   * Onde a aula acontece (issue #335, carlessopilatesapi#276). Opcional para
   * tolerar a API anterior à V61 — ausente vale `PRESENCIAL`.
   */
  modalidade?: ModalidadeAula | null;
  /** Observação curta da agenda ("09/12 apenas"); `null` sem observação. */
  observacao?: string | null;
  /**
   * Situação do pagamento da aula (issue #347, carlessopilatesapi#286); `null`
   * para quem não acessa cobranças. Ausente na API anterior.
   */
  statusPagamento?: StatusPagamento | null;
}

/** Modalidade da aula (carlessopilatesapi#276): só informa a agenda, não muda preço nem vaga. */
export type ModalidadeAula = 'PRESENCIAL' | 'ONLINE' | 'DOMICILIAR';

export const MODALIDADE_AULA_LABEL: Record<ModalidadeAula, string> = {
  PRESENCIAL: 'Presencial',
  ONLINE: 'Online',
  DOMICILIAR: 'Domiciliar'
};

/** Ordem do seletor do painel: a presencial, padrão, primeiro. */
export const MODALIDADES_AULA: readonly ModalidadeAula[] = ['PRESENCIAL', 'ONLINE', 'DOMICILIAR'];

/** Limite da observação da aula, o mesmo da API (`400` acima dele). */
export const AULA_OBSERVACAO_MAX = 200;

/**
 * Corpo do `PATCH /aulas/{id}/detalhes` (carlessopilatesapi#276). Substitui os
 * dois campos: `modalidade` é obrigatória, e a observação ausente ou em branco
 * apaga a atual.
 */
export interface AulaDetalhesRequestDTO {
  modalidade: ModalidadeAula;
  observacao: string | null;
}

/** Confirmação da aula (carlessopilatesapi#275): o verde e o riscado da planilha da recepção. */
export type StatusConfirmacao = 'PENDENTE' | 'CONFIRMADA' | 'NAO_VEM';

/**
 * Desfecho de quem avisou que não vem: `REALIZADA` (sem justificativa — cobra e
 * gera repasse) ou `REPOSICAO` (justificada — repõe depois, sem prazo).
 */
export type DesfechoAusencia = 'REALIZADA' | 'REPOSICAO';

export const STATUS_CONFIRMACAO_LABEL: Record<StatusConfirmacao, string> = {
  PENDENTE: 'Pendente',
  CONFIRMADA: 'Confirmada',
  NAO_VEM: 'Não vem'
};

export const DESFECHO_AUSENCIA_LABEL: Record<DesfechoAusencia, string> = {
  REALIZADA: 'Aula realizada',
  REPOSICAO: 'Direito a reposição'
};

/** Limite da observação da confirmação, o mesmo da API (`400` acima dele). */
export const CONFIRMACAO_OBSERVACAO_MAX = 200;

/**
 * Corpo do `PATCH /aulas/{id}/confirmacao`. `desfecho` é obrigatório com
 * `NAO_VEM` e proibido nos outros status (`400`).
 */
export interface ConfirmacaoAulaRequestDTO {
  status: StatusConfirmacao;
  desfecho?: DesfechoAusencia | null;
  observacao?: string | null;
}

export const DIAS_SEMANA_LABEL: Record<DiaSemana, string> = {
  MONDAY: 'Segunda',
  TUESDAY: 'Terça',
  WEDNESDAY: 'Quarta',
  THURSDAY: 'Quinta',
  FRIDAY: 'Sexta',
  SATURDAY: 'Sábado',
  SUNDAY: 'Domingo'
};

export const TIPO_LABEL: Record<TipoPagamento, string> = {
  MENSAL: 'Mensal',
  TRIMESTRAL: 'Trimestral',
  ANUAL: 'Anual'
};

export const FREQUENCIA_LABEL: Record<FrequenciaSemanal, string> = {
  UMA_VEZ: '1x por semana',
  DUAS_VEZES: '2x por semana',
  TRES_VEZES: '3x por semana'
};

export const FREQUENCIA_DIAS: Record<FrequenciaSemanal, number> = {
  UMA_VEZ: 1,
  DUAS_VEZES: 2,
  TRES_VEZES: 3
};

export const STATUS_PAGAMENTO_LABEL: Record<StatusPagamento, string> = {
  PENDENTE: 'Pendente',
  PAGO: 'Pago',
  VENCIDO: 'Vencido'
};

export const FORMA_PAGAMENTO_LABEL: Record<FormaPagamento, string> = {
  PIX: 'PIX',
  CARTAO_CREDITO: 'Cartão de crédito',
  CARTAO_DEBITO: 'Cartão de débito',
  DINHEIRO: 'Dinheiro',
  TRANSFERENCIA: 'Transferência'
};

/** Ordem das opções no select de confirmação do pagamento. */
export const FORMA_PAGAMENTO_OPCOES: readonly FormaPagamento[] = [
  'PIX',
  'CARTAO_CREDITO',
  'CARTAO_DEBITO',
  'DINHEIRO',
  'TRANSFERENCIA'
];
