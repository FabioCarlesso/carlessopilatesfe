import { ConfiguracaoFiscalDTO } from '../app/core/models/configuracao-fiscal';
import { NotaFiscalDadosDTO, NotaFiscalPagamentoResponseDTO } from '../app/core/models/nota-fiscal';

/** Dados fictícios: nenhum é do estúdio nem de paciente. */
export const DADOS_NOTA: NotaFiscalDadosDTO = {
  dataCompetencia: '2026-04-01', prestadorCnpj: '11222333000181', prestadorRazaoSocial: 'Estúdio Exemplo Ltda',
  prestadorInscricaoMunicipal: null, opcaoSimplesNacional: '3', regimeApuracaoSimplesNacional: '1',
  regimeEspecialTributacao: '0', tomadorCpfCnpj: '52998224725', tomadorNome: 'Ana Exemplo', tomadorEmail: null,
  tomadorTelefone: '11999990000', tomadorCep: '01001000', tomadorLogradouro: 'Rua A', tomadorNumero: '10',
  tomadorComplemento: null, tomadorBairro: 'Centro', tomadorMunicipioNome: 'São Paulo', tomadorMunicipioUf: 'SP',
  tomadorMunicipioCodigoIbge: '3550308', municipioPrestacaoNome: 'São Paulo', municipioPrestacaoUf: 'SP',
  municipioPrestacaoCodigoIbge: '3550308', codigoTributacaoNacional: '000001', codigoTributacaoMunicipal: null,
  codigoNbs: null, descricaoServico: 'Serviço de exemplo', valor: 200, tributacaoIssqn: '1', retencaoIssqn: '1',
  cstPisCofins: null, retencaoPisCofins: null, informarIbsCbs: false, cstIbsCbs: null,
  classificacaoTributariaIbsCbs: null, indicadorOperacaoIbsCbs: null, indicadorDestinatario: null,
  aliquotaSimplesNacional: 6.5
};

export function notaFiscal(parcial: Partial<NotaFiscalPagamentoResponseDTO> = {}): NotaFiscalPagamentoResponseDTO {
  return {
    pagamentoId: 7, pacienteId: 3, pacienteNome: 'Ana Exemplo', dataPagamento: '2026-04-10', valorPagamento: 200,
    situacao: 'PENDENTE', dados: DADOS_NOTA, numeroNota: null, dataEmissao: null, linkArquivo: null,
    observacoes: null, pendencias: [], avisos: [], version: null, ...parcial
  };
}

export const CONFIGURACAO_FISCAL: ConfiguracaoFiscalDTO = {
  cnpj: '11222333000181', razaoSocial: 'Estúdio Exemplo Ltda', inscricaoMunicipal: null, municipioNome: 'São Paulo',
  municipioUf: 'SP', municipioCodigoIbge: '3550308', opcaoSimplesNacional: '3', regimeApuracaoSimplesNacional: '1',
  regimeEspecialTributacao: '0', codigoTributacaoNacional: '000001', codigoTributacaoMunicipal: null, codigoNbs: null,
  tributacaoIssqn: '1', retencaoIssqn: '1', cstPisCofins: null, retencaoPisCofins: null, informarIbsCbs: false,
  cstIbsCbs: null, classificacaoTributariaIbsCbs: null, indicadorOperacaoIbsCbs: null, indicadorDestinatario: null,
  aliquotaSimplesNacional: 6.5, modeloDescricaoServico: 'Serviço {competencia}', version: 2
};
