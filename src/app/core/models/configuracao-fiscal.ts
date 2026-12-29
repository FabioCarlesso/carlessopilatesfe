/** Dados fiscais do estúdio (carlessopilatesapi#302): a sugestão inicial de cada nota. */
export interface ConfiguracaoFiscalDTO {
  cnpj: string | null;
  razaoSocial: string | null;
  inscricaoMunicipal: string | null;
  municipioNome: string | null;
  municipioUf: string | null;
  municipioCodigoIbge: string | null;
  opcaoSimplesNacional: string | null;
  regimeApuracaoSimplesNacional: string | null;
  regimeEspecialTributacao: string | null;
  codigoTributacaoNacional: string | null;
  codigoTributacaoMunicipal: string | null;
  codigoNbs: string | null;
  tributacaoIssqn: string | null;
  retencaoIssqn: string | null;
  cstPisCofins: string | null;
  retencaoPisCofins: string | null;
  informarIbsCbs: boolean;
  cstIbsCbs: string | null;
  classificacaoTributariaIbsCbs: string | null;
  indicadorOperacaoIbsCbs: string | null;
  indicadorDestinatario: string | null;
  aliquotaSimplesNacional: number | null;
  /** Descrição do serviço; a API troca `{competencia}` por MM/AAAA. */
  modeloDescricaoServico: string | null;
  /** Ausente só no primeiro cadastro. */
  version: number | null;
}
