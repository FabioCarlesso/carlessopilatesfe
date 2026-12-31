import { ConfiguracaoFiscalDTO } from '../../core/models/configuracao-fiscal';
import { NotaFiscalDadosDTO, NotaFiscalEmissaoDTO, SituacaoNotaFiscal } from '../../core/models/nota-fiscal';
import { exibirValorGravado } from './mascara';

export type TipoCampoFiscal =
  | 'texto'
  | 'textoLongo'
  | 'codigo'
  | 'cpfCnpj'
  | 'telefone'
  | 'cep'
  | 'data'
  | 'valor'
  | 'percentual'
  | 'opcoes'
  | 'simNao';

export interface OpcaoFiscal {
  valor: string;
  rotulo: string;
}

/** Descreve um campo da nota ou da configuração fiscal; a tela é montada a partir destas listas. */
export interface CampoFiscal<K extends string = string> {
  nome: K;
  rotulo: string;
  tipo: TipoCampoFiscal;
  /** Tamanho aceito pela API, sem contar a pontuação de documentos e códigos. */
  max?: number;
  opcoes?: readonly OpcaoFiscal[];
  dica?: string;
  /** Ocupa a linha inteira. */
  largo?: boolean;
  /** Só na configuração: a nota aceita rascunho incompleto, e quem aponta o que falta é a API. */
  obrigatorio?: boolean;
  /** Só na configuração: conferido sobre o valor que vai para a API. */
  padrao?: RegExp;
  mensagem?: string;
}

export interface GrupoFiscal<K extends string = string> {
  titulo: string;
  campos: readonly CampoFiscal<K>[];
}

export type ValorFiscal = string | number | boolean | null;

const OPCAO_SIMPLES: readonly OpcaoFiscal[] = [
  { valor: '1', rotulo: 'Não optante' },
  { valor: '2', rotulo: 'Optante - Microempreendedor Individual (MEI)' },
  { valor: '3', rotulo: 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)' }
];

const REGIME_APURACAO: readonly OpcaoFiscal[] = [
  { valor: '1', rotulo: 'Tributos federais e ISSQN pelo Simples Nacional' },
  { valor: '2', rotulo: 'Tributos federais pelo Simples Nacional e ISSQN por fora' },
  { valor: '3', rotulo: 'Tributos federais e ISSQN por fora do Simples Nacional' }
];

const REGIME_ESPECIAL: readonly OpcaoFiscal[] = [
  { valor: '0', rotulo: 'Nenhum' },
  { valor: '1', rotulo: 'Ato cooperado (cooperativa)' },
  { valor: '2', rotulo: 'Estimativa' },
  { valor: '3', rotulo: 'Microempresa municipal' },
  { valor: '4', rotulo: 'Notário ou registrador' },
  { valor: '5', rotulo: 'Profissional autônomo' },
  { valor: '6', rotulo: 'Sociedade de profissionais' },
  { valor: '9', rotulo: 'Outros' }
];

const TRIBUTACAO_ISSQN: readonly OpcaoFiscal[] = [
  { valor: '1', rotulo: 'Operação tributável' },
  { valor: '2', rotulo: 'Imunidade' },
  { valor: '3', rotulo: 'Exportação de serviço' },
  { valor: '4', rotulo: 'Não incidência' }
];

const RETENCAO_ISSQN: readonly OpcaoFiscal[] = [
  { valor: '1', rotulo: 'Não retido' },
  { valor: '2', rotulo: 'Retido pelo tomador' },
  { valor: '3', rotulo: 'Retido pelo intermediário' }
];

const INDICADOR_DESTINATARIO: readonly OpcaoFiscal[] = [
  { valor: '0', rotulo: 'O próprio tomador' },
  { valor: '1', rotulo: 'Outra pessoa' }
];

const DICA_IBGE = '7 dígitos.';

type CampoTributacao = keyof NotaFiscalDadosDTO & keyof ConfiguracaoFiscalDTO;

const CODIGOS_SERVICO: readonly CampoFiscal<CampoTributacao>[] = [
  {
    nome: 'codigoTributacaoNacional', rotulo: 'Código de tributação nacional', tipo: 'codigo', max: 6,
    dica: '6 dígitos.', obrigatorio: true, padrao: /^\d{6}$/, mensagem: 'deve ter 6 dígitos'
  },
  {
    nome: 'codigoTributacaoMunicipal', rotulo: 'Código de tributação municipal', tipo: 'codigo', max: 3,
    dica: '3 dígitos. Não se aplica ao MEI.', padrao: /^\d{3}$/, mensagem: 'deve ter 3 dígitos'
  },
  {
    nome: 'codigoNbs', rotulo: 'Código NBS', tipo: 'codigo', max: 9,
    dica: '9 dígitos.', padrao: /^\d{9}$/, mensagem: 'deve ter 9 dígitos'
  }
];

const REGIMES: readonly CampoFiscal<CampoTributacao>[] = [
  {
    nome: 'opcaoSimplesNacional', rotulo: 'Opção pelo Simples Nacional', tipo: 'opcoes', opcoes: OPCAO_SIMPLES,
    largo: true, obrigatorio: true
  },
  {
    nome: 'regimeApuracaoSimplesNacional', rotulo: 'Regime de apuração no Simples', tipo: 'opcoes',
    opcoes: REGIME_APURACAO, largo: true, dica: 'Só para ME/EPP.'
  },
  {
    nome: 'regimeEspecialTributacao', rotulo: 'Regime especial de tributação', tipo: 'opcoes',
    opcoes: REGIME_ESPECIAL, largo: true, obrigatorio: true
  }
];

const TRIBUTOS: readonly CampoFiscal<CampoTributacao>[] = [
  { nome: 'tributacaoIssqn', rotulo: 'Tributação do ISSQN', tipo: 'opcoes', opcoes: TRIBUTACAO_ISSQN, obrigatorio: true },
  { nome: 'retencaoIssqn', rotulo: 'Retenção do ISSQN', tipo: 'opcoes', opcoes: RETENCAO_ISSQN, obrigatorio: true },
  {
    nome: 'aliquotaSimplesNacional', rotulo: 'Total de tributos do Simples (%)', tipo: 'percentual',
    dica: 'Só para ME/EPP.', padrao: /^\d{1,2}(\.\d{1,2})?$/, mensagem: 'deve ser de 0 a 99,99, com até 2 casas decimais'
  },
  {
    nome: 'cstPisCofins', rotulo: 'CST do PIS/COFINS', tipo: 'codigo', max: 2,
    dica: '2 dígitos.', padrao: /^\d{2}$/, mensagem: 'deve ter 2 dígitos'
  },
  {
    nome: 'retencaoPisCofins', rotulo: 'Retenção do PIS/COFINS', tipo: 'codigo', max: 1,
    dica: 'Código de 0 a 9.', padrao: /^\d$/, mensagem: 'deve ter 1 dígito'
  },
  { nome: 'informarIbsCbs', rotulo: 'Informar IBS/CBS', tipo: 'simNao', obrigatorio: true },
  {
    nome: 'cstIbsCbs', rotulo: 'CST do IBS/CBS', tipo: 'codigo', max: 3,
    dica: '3 dígitos. Obrigatório ao informar IBS/CBS.', padrao: /^\d{3}$/, mensagem: 'deve ter 3 dígitos'
  },
  {
    nome: 'classificacaoTributariaIbsCbs', rotulo: 'Classificação tributária do IBS/CBS', tipo: 'codigo', max: 6,
    dica: '6 dígitos. Obrigatória ao informar IBS/CBS.', padrao: /^\d{6}$/, mensagem: 'deve ter 6 dígitos'
  },
  {
    nome: 'indicadorOperacaoIbsCbs', rotulo: 'Indicador da operação (IBS/CBS)', tipo: 'codigo', max: 6,
    dica: '6 dígitos.', padrao: /^\d{6}$/, mensagem: 'deve ter 6 dígitos'
  },
  {
    nome: 'indicadorDestinatario', rotulo: 'Destinatário do serviço (IBS/CBS)', tipo: 'opcoes',
    opcoes: INDICADOR_DESTINATARIO
  }
];

/** Na ordem do emissor nacional: pessoas, serviço e valores. */
export const GRUPOS_NOTA: readonly GrupoFiscal<keyof NotaFiscalDadosDTO>[] = [
  {
    titulo: 'Pessoas: prestador',
    campos: [
      { nome: 'dataCompetencia', rotulo: 'Data de competência', tipo: 'data', dica: 'Não pode ser posterior à emissão.' },
      { nome: 'prestadorCnpj', rotulo: 'CNPJ do prestador', tipo: 'cpfCnpj', max: 14 },
      { nome: 'prestadorInscricaoMunicipal', rotulo: 'Inscrição municipal', tipo: 'texto', max: 15 },
      { nome: 'prestadorRazaoSocial', rotulo: 'Razão social', tipo: 'texto', max: 300, largo: true },
      ...REGIMES
    ]
  },
  {
    titulo: 'Pessoas: tomador',
    campos: [
      {
        nome: 'tomadorCpfCnpj', rotulo: 'CPF/CNPJ do tomador', tipo: 'cpfCnpj', max: 14,
        dica: 'Sem ele, deixe os demais dados do tomador em branco.'
      },
      { nome: 'tomadorNome', rotulo: 'Nome na nota', tipo: 'texto', max: 300 },
      { nome: 'tomadorEmail', rotulo: 'E-mail do tomador', tipo: 'texto', max: 255 },
      { nome: 'tomadorTelefone', rotulo: 'Telefone do tomador', tipo: 'telefone', max: 20 },
      { nome: 'tomadorCep', rotulo: 'CEP do tomador', tipo: 'cep', max: 8 },
      { nome: 'tomadorLogradouro', rotulo: 'Logradouro', tipo: 'texto', max: 255 },
      { nome: 'tomadorNumero', rotulo: 'Número do endereço', tipo: 'texto', max: 60 },
      { nome: 'tomadorComplemento', rotulo: 'Complemento', tipo: 'texto', max: 156 },
      { nome: 'tomadorBairro', rotulo: 'Bairro', tipo: 'texto', max: 255 },
      { nome: 'tomadorMunicipioNome', rotulo: 'Município do tomador', tipo: 'texto', max: 150 },
      { nome: 'tomadorMunicipioUf', rotulo: 'UF do tomador', tipo: 'texto', max: 2 },
      {
        nome: 'tomadorMunicipioCodigoIbge', rotulo: 'Código IBGE do município do tomador', tipo: 'codigo', max: 7,
        dica: DICA_IBGE
      }
    ]
  },
  {
    titulo: 'Serviço',
    campos: [
      { nome: 'municipioPrestacaoNome', rotulo: 'Município da prestação', tipo: 'texto', max: 150 },
      { nome: 'municipioPrestacaoUf', rotulo: 'UF da prestação', tipo: 'texto', max: 2 },
      {
        nome: 'municipioPrestacaoCodigoIbge', rotulo: 'Código IBGE do município da prestação', tipo: 'codigo', max: 7,
        dica: DICA_IBGE
      },
      ...CODIGOS_SERVICO,
      { nome: 'descricaoServico', rotulo: 'Descrição do serviço', tipo: 'textoLongo', max: 2000, largo: true }
    ]
  },
  {
    titulo: 'Valores',
    campos: [{ nome: 'valor', rotulo: 'Valor do serviço (R$)', tipo: 'valor' }, ...TRIBUTOS]
  }
];

export const CAMPOS_EMISSAO: readonly CampoFiscal<keyof NotaFiscalEmissaoDTO>[] = [
  { nome: 'numeroNota', rotulo: 'Número da nota', tipo: 'texto', max: 60 },
  { nome: 'dataEmissao', rotulo: 'Data de emissão', tipo: 'data' },
  {
    nome: 'linkArquivo', rotulo: 'Link do arquivo', tipo: 'texto', max: 2048, largo: true,
    dica: 'Opcional. Endereço do arquivo da nota, começando com http:// ou https://.'
  },
  { nome: 'observacoes', rotulo: 'Observações', tipo: 'textoLongo', largo: true, dica: 'Opcional.' }
];

export const GRUPOS_CONFIGURACAO: readonly GrupoFiscal<keyof ConfiguracaoFiscalDTO>[] = [
  {
    titulo: 'Prestador',
    campos: [
      { nome: 'cnpj', rotulo: 'CNPJ', tipo: 'cpfCnpj', max: 14, obrigatorio: true },
      { nome: 'inscricaoMunicipal', rotulo: 'Inscrição municipal', tipo: 'texto', max: 15 },
      { nome: 'razaoSocial', rotulo: 'Razão social', tipo: 'texto', max: 300, largo: true, obrigatorio: true },
      ...REGIMES
    ]
  },
  {
    titulo: 'Serviço',
    campos: [
      { nome: 'municipioNome', rotulo: 'Município', tipo: 'texto', max: 150, obrigatorio: true },
      {
        nome: 'municipioUf', rotulo: 'UF', tipo: 'texto', max: 2, obrigatorio: true,
        padrao: /^[a-z]{2}$/i, mensagem: 'deve ser a sigla de uma UF'
      },
      {
        nome: 'municipioCodigoIbge', rotulo: 'Código IBGE do município', tipo: 'codigo', max: 7, dica: DICA_IBGE,
        obrigatorio: true, padrao: /^\d{7}$/, mensagem: 'deve ter 7 dígitos'
      },
      ...CODIGOS_SERVICO,
      {
        nome: 'modeloDescricaoServico', rotulo: 'Modelo da descrição do serviço', tipo: 'textoLongo', max: 2000,
        largo: true, obrigatorio: true, padrao: /\{competencia\}/, mensagem: 'deve conter o marcador {competencia}',
        dica: 'O marcador {competencia} é trocado pelo mês da nota, como 04/2026.'
      }
    ]
  },
  { titulo: 'Tributação', campos: TRIBUTOS }
];

export const SITUACAO_NOTA_LABEL: Readonly<Record<SituacaoNotaFiscal, string>> = {
  PENDENTE: 'Pendente',
  RASCUNHO: 'Rascunho',
  EMITIDA: 'Emitida'
};

export const SITUACAO_NOTA_CLASSE: Readonly<Record<SituacaoNotaFiscal, string>> = {
  PENDENTE: 'badge--warning',
  RASCUNHO: 'badge--info',
  EMITIDA: 'badge--success'
};

function vazio(valor: unknown): boolean {
  return valor === null || valor === undefined || (typeof valor === 'string' && valor.trim() === '');
}

/** Valor da API como o campo do formulário o mostra: documentos com máscara e texto ausente em branco. */
export function paraFormulario(campo: CampoFiscal, valor: ValorFiscal | undefined): ValorFiscal {
  switch (campo.tipo) {
    case 'cpfCnpj':
    case 'telefone':
    case 'cep':
      return exibirValorGravado(campo.tipo, valor as string | null);
    case 'valor':
    case 'percentual':
    case 'opcoes':
    case 'simNao':
      return valor ?? null;
    default:
      return valor ?? '';
  }
}

/** Valor do formulário no formato da API: sem espaços nas pontas nem pontuação de máscara, e nulo quando em branco. */
export function paraApi(campo: CampoFiscal, valor: ValorFiscal | undefined): ValorFiscal {
  if (valor === undefined || vazio(valor)) return null;
  switch (campo.tipo) {
    case 'cpfCnpj':
    case 'telefone':
    case 'cep':
    case 'codigo':
      return String(valor).replace(/[+()./\-\s]/g, '').toUpperCase() || null;
    case 'valor':
    case 'percentual':
      return Number(valor);
    default:
      return typeof valor === 'string' ? valor.trim() : valor;
  }
}

/** Monta o objeto da API a partir dos valores do formulário. */
export function grupoParaApi(
  campos: readonly CampoFiscal[],
  valores: Record<string, ValorFiscal>
): Record<string, ValorFiscal> {
  return Object.fromEntries(campos.map(campo => [campo.nome, paraApi(campo, valores[campo.nome])]));
}

/** Monta os valores do formulário a partir do objeto da API. */
export function grupoParaFormulario(campos: readonly CampoFiscal[], origem: object | null): Record<string, ValorFiscal> {
  const valores = (origem ?? {}) as Record<string, ValorFiscal>;
  return Object.fromEntries(campos.map(campo => [campo.nome, paraFormulario(campo, valores[campo.nome])]));
}

/**
 * Texto levado para a área de transferência: documentos e códigos só com os
 * caracteres, sem pontuação; data em `dd/mm/aaaa`; valor com vírgula e sem `R$`;
 * em listas, o nome da opção, porque o portal não mostra o código.
 */
export function paraCopiar(campo: CampoFiscal, valor: ValorFiscal | undefined): string {
  const limpo = paraApi(campo, valor);
  if (limpo === null) return '';
  switch (campo.tipo) {
    case 'data':
      return String(limpo).split('-').reverse().join('/');
    case 'valor':
    case 'percentual':
      return Number(limpo).toFixed(2).replace('.', ',');
    case 'opcoes':
      return campo.opcoes?.find(opcao => opcao.valor === limpo)?.rotulo ?? String(limpo);
    case 'simNao':
      return limpo ? 'Sim' : 'Não';
    default:
      return String(limpo);
  }
}

/** Texto do modo leitura; em branco vira travessão. */
export function paraLeitura(campo: CampoFiscal, valor: ValorFiscal | undefined): string {
  if (valor === undefined || vazio(valor)) return '—';
  switch (campo.tipo) {
    case 'valor':
      return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    case 'data':
    case 'percentual':
    case 'opcoes':
    case 'simNao':
      return paraCopiar(campo, valor);
    default:
      return String(paraFormulario(campo, valor));
  }
}
