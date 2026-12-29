/** `PENDENTE`: nada foi salvo, e os dados são a proposta da API. */
export type SituacaoNotaFiscal = 'PENDENTE' | 'RASCUNHO' | 'EMITIDA';

/**
 * Dados da nota de um pagamento (carlessopilatesapi#303). A API grava documentos,
 * telefone e CEP sem máscara e trata texto em branco como nulo.
 */
export interface NotaFiscalDadosDTO {
  dataCompetencia: string | null;
  prestadorCnpj: string | null;
  prestadorRazaoSocial: string | null;
  prestadorInscricaoMunicipal: string | null;
  opcaoSimplesNacional: string | null;
  regimeApuracaoSimplesNacional: string | null;
  regimeEspecialTributacao: string | null;
  tomadorCpfCnpj: string | null;
  tomadorNome: string | null;
  tomadorEmail: string | null;
  tomadorTelefone: string | null;
  tomadorCep: string | null;
  tomadorLogradouro: string | null;
  tomadorNumero: string | null;
  tomadorComplemento: string | null;
  tomadorBairro: string | null;
  tomadorMunicipioNome: string | null;
  tomadorMunicipioUf: string | null;
  tomadorMunicipioCodigoIbge: string | null;
  municipioPrestacaoNome: string | null;
  municipioPrestacaoUf: string | null;
  municipioPrestacaoCodigoIbge: string | null;
  codigoTributacaoNacional: string | null;
  codigoTributacaoMunicipal: string | null;
  codigoNbs: string | null;
  descricaoServico: string | null;
  valor: number | null;
  tributacaoIssqn: string | null;
  retencaoIssqn: string | null;
  cstPisCofins: string | null;
  retencaoPisCofins: string | null;
  informarIbsCbs: boolean | null;
  cstIbsCbs: string | null;
  classificacaoTributariaIbsCbs: string | null;
  indicadorOperacaoIbsCbs: string | null;
  indicadorDestinatario: string | null;
  aliquotaSimplesNacional: number | null;
}

/** `campo` é o caminho no JSON (`dados.valor`); nulo quando o aviso é da nota inteira. */
export interface NotaFiscalPendenciaDTO {
  campo: string | null;
  mensagem: string;
}

export interface NotaFiscalPagamentoResponseDTO {
  pagamentoId: number;
  pacienteId: number;
  pacienteNome: string;
  dataPagamento: string;
  valorPagamento: number;
  situacao: SituacaoNotaFiscal;
  dados: NotaFiscalDadosDTO;
  numeroNota: string | null;
  dataEmissao: string | null;
  linkArquivo: string | null;
  observacoes: string | null;
  /** O que impede marcar como emitida. */
  pendencias: NotaFiscalPendenciaDTO[];
  /** O que merece conferência, sem impedir. */
  avisos: NotaFiscalPendenciaDTO[];
  /** Nula enquanto a nota não foi salva. */
  version: number | null;
}

export interface NotaFiscalPagamentoResumoDTO {
  pagamentoId: number;
  pacienteId: number;
  pacienteNome: string;
  /** Nulo quando a nota sai sem identificar o tomador. */
  tomadorNome: string | null;
  dataPagamento: string;
  valorPagamento: number;
  valorNota: number | null;
  situacao: SituacaoNotaFiscal;
  numeroNota: string | null;
  dataEmissao: string | null;
  pendencias: NotaFiscalPendenciaDTO[];
  avisos: NotaFiscalPendenciaDTO[];
}

export interface NotaFiscalRascunhoRequestDTO {
  dados: NotaFiscalDadosDTO;
  version: number | null;
}

/** O que ainda se corrige numa nota emitida. */
export interface NotaFiscalEmissaoDTO {
  numeroNota: string | null;
  dataEmissao: string | null;
  linkArquivo: string | null;
  observacoes: string | null;
}

export type NotaFiscalEmissaoUpdateDTO = NotaFiscalEmissaoDTO & { version: number | null };

export type NotaFiscalEmitirRequestDTO = NotaFiscalEmissaoUpdateDTO & { dados: NotaFiscalDadosDTO };
