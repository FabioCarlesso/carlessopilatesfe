import { BloqueioAgendaResponseDTO } from '../../core/models/bloqueio-agenda';
import { bloqueiosDaAgenda, bloqueiosDoHorario, cobreDia, ehDiaInteiro, ehDoEstudio } from './bloqueio-agenda';
import { normalizarHora } from './hora';
import { CalendarioDia, CalendarioEvento, paraData } from './calendario';
import { SEM_HORARIO } from './agenda-impressao';

/**
 * Visão "Recepção" da agenda (issue #332): a grade horário × dia da planilha da
 * recepção, com uma sub-linha e uma cor por fisio em cada horário e a turma de
 * cada célula. Tudo aqui é puro — a grade sai dos mesmos `CalendarioDia` da
 * visão semanal, já recortados pelos filtros, então as duas leituras não podem
 * divergir.
 */

/** Tons de uma cor num tema: fundo do chip, texto sobre ele e o destaque (borda/faixa). */
export interface TonsCor {
  fundo: string;
  texto: string;
  destaque: string;
}

export interface CorProfissional {
  /**
   * Código gravado na API (`profissionais.cor`, carlessopilatesapi#278): o
   * `destaque` do tema claro, em maiúsculas como a API devolve. Escolher a cor no
   * cadastro (#337) grava este código, e a agenda o traduz de volta pela paleta.
   */
  codigo: string;
  /** Nome da cor, para a legenda acessível ("Claudia, cor rosa"). */
  nome: string;
  claro: TonsCor;
  escuro: TonsCor;
}

/**
 * Paleta fixa de cores vivas. Cada cor tem os dois temas porque o tema escuro
 * não é um filtro sobre o claro: um fundo pastel sobre `--bg-elev` escuro
 * ofuscaria a grade e o texto escuro sumiria. Garantias, conferidas no spec:
 *
 * - `texto` sobre `fundo`: ≥ 4,5:1 (WCAG 1.4.3, texto do chip);
 * - `destaque` sobre `--bg-elev` e sobre `fundo`: ≥ 3:1 (WCAG 1.4.11, a faixa
 *   que identifica o fisio é um componente gráfico).
 *
 * A ordem começa por rosa e azul, as cores que a equipe já usa na planilha
 * (Claudia e Camila). É também a paleta **restrita** do cadastro (#337): só
 * estas cores podem ser escolhidas, porque uma cor livre não garante o
 * contraste nos dois temas.
 */
export const PALETA_PROFISSIONAIS: readonly CorProfissional[] = [
  {
    codigo: '#BE185D',
    nome: 'rosa',
    claro: { fundo: '#fce7f3', texto: '#831843', destaque: '#be185d' },
    escuro: { fundo: '#4a1630', texto: '#fbcfe8', destaque: '#f472b6' }
  },
  {
    codigo: '#1D4ED8',
    nome: 'azul',
    claro: { fundo: '#dbeafe', texto: '#1e3a8a', destaque: '#1d4ed8' },
    escuro: { fundo: '#172b4d', texto: '#bfdbfe', destaque: '#60a5fa' }
  },
  {
    codigo: '#15803D',
    nome: 'verde',
    claro: { fundo: '#dcfce7', texto: '#14532d', destaque: '#15803d' },
    escuro: { fundo: '#13311f', texto: '#bbf7d0', destaque: '#4ade80' }
  },
  {
    codigo: '#B45309',
    nome: 'âmbar',
    claro: { fundo: '#fef3c7', texto: '#78350f', destaque: '#b45309' },
    escuro: { fundo: '#3a2a0c', texto: '#fde68a', destaque: '#fbbf24' }
  },
  {
    codigo: '#6D28D9',
    nome: 'roxo',
    claro: { fundo: '#ede9fe', texto: '#4c1d95', destaque: '#6d28d9' },
    escuro: { fundo: '#2e1d52', texto: '#ddd6fe', destaque: '#a78bfa' }
  },
  {
    codigo: '#0F766E',
    nome: 'turquesa',
    claro: { fundo: '#ccfbf1', texto: '#134e4a', destaque: '#0f766e' },
    escuro: { fundo: '#0f3533', texto: '#99f6e4', destaque: '#2dd4bf' }
  },
  {
    codigo: '#C2410C',
    nome: 'laranja',
    claro: { fundo: '#ffedd5', texto: '#7c2d12', destaque: '#c2410c' },
    escuro: { fundo: '#3d1f0d', texto: '#fed7aa', destaque: '#fb923c' }
  },
  {
    codigo: '#4338CA',
    nome: 'índigo',
    claro: { fundo: '#e0e7ff', texto: '#312e81', destaque: '#4338ca' },
    escuro: { fundo: '#22265a', texto: '#c7d2fe', destaque: '#818cf8' }
  }
];

/** Cinza da sub-linha "Sem profissional": a aula sem fisio não pode parecer de alguém. */
export const COR_SEM_PROFISSIONAL: CorProfissional = {
  codigo: '#64748B',
  nome: 'cinza',
  claro: { fundo: '#eef0f2', texto: '#2f3b45', destaque: '#64748b' },
  escuro: { fundo: '#222d3a', texto: '#d5dbe1', destaque: '#94a3b8' }
};

export const ROTULO_SEM_PROFISSIONAL = 'Sem profissional';

function luminancia(hex: string): number {
  const canais = [1, 3, 5]
    .map(inicio => parseInt(hex.slice(inicio, inicio + 2), 16) / 255)
    .map(valor => (valor <= 0.03928 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4));
  return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2];
}

/** Razão de contraste WCAG entre duas cores `#rrggbb` (1 a 21). */
export function razaoDeContraste(a: string, b: string): number {
  const [clara, escura] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (clara + 0.05) / (escura + 0.05);
}

/**
 * Cor da paleta pelo código gravado na API, sem diferenciar maiúsculas. Um
 * código fora da paleta (gravado direto na API) devolve `null`: a agenda o
 * trata como "sem cor" em vez de pintar o chip sem garantia de contraste.
 */
export function corDaPaleta(codigo: string | null | undefined): CorProfissional | null {
  if (!codigo) return null;
  const normalizado = codigo.trim().toUpperCase();
  return PALETA_PROFISSIONAIS.find(cor => cor.codigo === normalizado) ?? null;
}

/**
 * Cor de cada profissional: a escolhida no cadastro (#337), quando é da paleta;
 * senão a automática, pela ordem do id. A automática é estável entre semanas e
 * filtros — filtrar a Camila não pode pintá-la de rosa só porque a Claudia
 * sumiu da tela. Por isso o mapa sai de **todos** os profissionais carregados
 * (ativos e inativos), e não dos que aparecem no período.
 *
 * A automática pula as cores já escolhidas por alguém, para o fisio sem cor
 * não repetir a de quem escolheu. Esgotada a paleta, as cores se repetem; o
 * nome na sub-linha continua desfazendo a ambiguidade.
 */
export function mapaDeCores(
  profissionais: readonly { id: number; cor?: string | null }[]
): Map<number, CorProfissional> {
  const porId = new Map<number, CorProfissional | null>();
  for (const profissional of profissionais) {
    if (!porId.get(profissional.id)) porId.set(profissional.id, corDaPaleta(profissional.cor));
  }
  const escolhidas = new Set([...porId.values()].filter((cor): cor is CorProfissional => cor !== null));
  const livres = PALETA_PROFISSIONAIS.filter(cor => !escolhidas.has(cor));
  const automaticas = livres.length > 0 ? livres : PALETA_PROFISSIONAIS;

  const mapa = new Map<number, CorProfissional>();
  const semCor = [...porId.keys()].filter(id => porId.get(id) === null).sort((a, b) => a - b);
  semCor.forEach((id, indice) => mapa.set(id, automaticas[indice % automaticas.length]));
  for (const [id, cor] of porId) if (cor !== null) mapa.set(id, cor);
  return mapa;
}

/**
 * Cor de um profissional. O id que não está no mapa (a lista de profissionais
 * não carregou) cai numa cor derivada do próprio id, para continuar estável.
 */
export function corDoProfissional(id: number | null, mapa: Map<number, CorProfissional>): CorProfissional {
  if (id === null) return COR_SEM_PROFISSIONAL;
  return mapa.get(id) ?? PALETA_PROFISSIONAIS[Math.abs(id) % PALETA_PROFISSIONAIS.length];
}

export interface CelulaRecepcao {
  dia: string;
  /** Aulas e sessões do horário e do fisio, em ordem de paciente. */
  eventos: CalendarioEvento[];
  /** Alunos distintos das **aulas** da célula, como no relatório de ocupação. */
  ocupacao: number;
  /** `null` quando a capacidade não é conhecida (sem acesso ao relatório de ocupação). */
  capacidade: number | null;
  /** `null` sem capacidade; nunca negativo; `0` com a célula bloqueada. */
  vagas: number | null;
  /**
   * Bloqueios que cobrem o horário naquele dia: os do estúdio e os **deste**
   * fisio (issue #333) — o bloqueio da Camila não fecha a linha da Claudia.
   */
  bloqueios: BloqueioAgendaResponseDTO[];
  /**
   * Horário bloqueado: não oferece vaga, como o `bloqueada` do relatório de
   * ocupação (carlessopilatesapi#274).
   */
  bloqueada: boolean;
}

export interface SubLinhaRecepcao {
  profissionalId: number | null;
  profissional: string;
  cor: CorProfissional;
  /** Uma célula por coluna, na ordem das colunas. */
  celulas: CelulaRecepcao[];
}

export interface LinhaRecepcao {
  /** `HH:mm`, ou {@link SEM_HORARIO}. */
  horario: string;
  subLinhas: SubLinhaRecepcao[];
}

export interface ItemLegendaRecepcao {
  profissionalId: number | null;
  profissional: string;
  cor: CorProfissional;
}

export interface GradeRecepcao {
  /** Segunda a sábado; o domingo só entra quando tem evento. */
  colunas: CalendarioDia[];
  linhas: LinhaRecepcao[];
  /** Fisios que aparecem na grade, na mesma ordem das sub-linhas. */
  legenda: ItemLegendaRecepcao[];
}

const DOMINGO = 0;

/**
 * Colunas da semana: segunda a sábado, como a planilha. O estúdio não abre no
 * domingo, e uma coluna sempre vazia só roubaria largura das outras seis — mas
 * o domingo com evento aparece, para nada marcado nele ficar escondido.
 */
export function colunasDaRecepcao(dias: readonly CalendarioDia[]): CalendarioDia[] {
  const doPeriodo = dias.filter(dia => dia.doPeriodo);
  const semDomingo = doPeriodo.filter(dia => paraData(dia.dia).getDay() !== DOMINGO || dia.eventos.length > 0);
  // O domingo abre a semana da agenda (domingo a sábado); na recepção ele vai
  // para o fim, depois do sábado, como numa semana de trabalho.
  return [
    ...semDomingo.filter(dia => paraData(dia.dia).getDay() !== DOMINGO),
    ...semDomingo.filter(dia => paraData(dia.dia).getDay() === DOMINGO)
  ];
}

function compararHorarios(a: string, b: string): number {
  if (a === b) return 0;
  if (a === SEM_HORARIO) return 1;
  if (b === SEM_HORARIO) return -1;
  return a < b ? -1 : 1;
}

/**
 * Alunos distintos das aulas: a sessão avulsa não ocupa vaga do horário na API,
 * e a aula "Não vem" (issue #334) libera a vaga — também não conta na
 * capacidade nem no relatório de ocupação da API.
 */
export function ocupacaoDasAulas(eventos: readonly CalendarioEvento[]): number {
  return new Set(
    eventos
      .filter(evento => evento.origem === 'AULA' && evento.confirmacao !== 'NAO_VEM')
      .map(evento => evento.pacienteId)
  ).size;
}

function bloqueiosDaCelula(
  bloqueios: readonly BloqueioAgendaResponseDTO[],
  dia: string,
  horario: string
): BloqueioAgendaResponseDTO[] {
  if (horario === SEM_HORARIO) {
    return bloqueios.filter(bloqueio => cobreDia(bloqueio, dia) && ehDiaInteiro(bloqueio));
  }
  return bloqueiosDoHorario([...bloqueios], `${dia}T${horario}`);
}

function compararPaciente(a: CalendarioEvento, b: CalendarioEvento): number {
  return (a.paciente ?? '').localeCompare(b.paciente ?? '', 'pt-BR') || a.chave.localeCompare(b.chave);
}

/**
 * Monta a grade horário × dia com uma sub-linha por fisio em cada horário.
 *
 * - Linhas: só os horários com algum evento na semana (o "Sem horário" por
 *   último), como na folha impressa — horário vazio a semana toda não ajuda.
 * - Sub-linhas: os fisios com evento naquele horário em algum dia, pela ordem
 *   do id (a mesma das cores); a aula sem fisio vai para "Sem profissional",
 *   por último.
 * - Célula: os eventos do dia, horário e fisio, a ocupação das aulas e as vagas
 *   contra a capacidade, e os bloqueios que cobrem o horário — os do estúdio e
 *   os do próprio fisio. A célula bloqueada não oferece vaga.
 * - O bloqueio de fisio com faixa de horário cria a linha e a sub-linha do
 *   horário em que começa (issue #333): sem isso, "Claudia bloqueou as terças
 *   18h" não apareceria numa semana sem aula às 18h.
 *
 * `bloqueios` são **ocorrências** (um item por dia, `ocorrenciaComoBloqueio`):
 * a expansão da recorrência é da API.
 */
export function montarGradeRecepcao(
  dias: readonly CalendarioDia[],
  bloqueios: readonly BloqueioAgendaResponseDTO[],
  profissionais: readonly { id: number; nome: string; cor?: string | null }[],
  capacidade: number | null
): GradeRecepcao {
  const colunas = colunasDaRecepcao(dias);
  const cores = mapaDeCores(profissionais);
  const nomes = new Map(profissionais.map(p => [p.id, p.nome]));

  // horário -> fisio -> dia -> eventos
  const indice = new Map<string, Map<number | null, Map<string, CalendarioEvento[]>>>();
  for (const coluna of colunas) {
    for (const evento of coluna.eventos) {
      const horario = evento.horario ?? SEM_HORARIO;
      const porFisio = indice.get(horario) ?? new Map<number | null, Map<string, CalendarioEvento[]>>();
      indice.set(horario, porFisio);
      const porDia = porFisio.get(evento.profissionalId) ?? new Map<string, CalendarioEvento[]>();
      porFisio.set(evento.profissionalId, porDia);
      porDia.set(coluna.dia, [...(porDia.get(coluna.dia) ?? []), evento]);
      // O nome vem do evento quando o fisio não está na lista carregada.
      if (evento.profissionalId !== null && !nomes.has(evento.profissionalId) && evento.profissional) {
        nomes.set(evento.profissionalId, evento.profissional);
      }
    }
  }

  // Sub-linha do fisio no horário em que o bloqueio dele começa, mesmo sem aula.
  const diasDasColunas = new Set(colunas.map(coluna => coluna.dia));
  for (const bloqueio of bloqueios) {
    const profissionalId = bloqueio.profissionalId ?? null;
    const horario = normalizarHora(bloqueio.horaInicio);
    if (profissionalId === null || horario === null || !diasDasColunas.has(bloqueio.dataInicio)) continue;
    const porFisio = indice.get(horario) ?? new Map<number | null, Map<string, CalendarioEvento[]>>();
    indice.set(horario, porFisio);
    if (!porFisio.has(profissionalId)) porFisio.set(profissionalId, new Map<string, CalendarioEvento[]>());
    if (!nomes.has(profissionalId) && bloqueio.profissionalNome) nomes.set(profissionalId, bloqueio.profissionalNome);
  }

  const ordemFisio = (a: number | null, b: number | null) => {
    if (a === b) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    return a - b;
  };
  const nomeDe = (id: number | null) => (id === null ? ROTULO_SEM_PROFISSIONAL : nomes.get(id) ?? `Profissional ${id}`);

  const linhas: LinhaRecepcao[] = [...indice.keys()].sort(compararHorarios).map(horario => {
    const porFisio = indice.get(horario) as Map<number | null, Map<string, CalendarioEvento[]>>;
    const subLinhas = [...porFisio.keys()].sort(ordemFisio).map(profissionalId => {
      const porDia = porFisio.get(profissionalId) as Map<string, CalendarioEvento[]>;
      const celulas = colunas.map(coluna => {
        const eventos = [...(porDia.get(coluna.dia) ?? [])].sort(compararPaciente);
        const ocupacao = ocupacaoDasAulas(eventos);
        const daCelula = bloqueiosDaCelula(bloqueiosDaAgenda(bloqueios, profissionalId), coluna.dia, horario);
        const bloqueada = daCelula.length > 0;
        return {
          dia: coluna.dia,
          eventos,
          ocupacao,
          capacidade,
          vagas: capacidade === null ? null : bloqueada ? 0 : Math.max(capacidade - ocupacao, 0),
          bloqueios: daCelula,
          bloqueada
        };
      });
      return { profissionalId, profissional: nomeDe(profissionalId), cor: corDoProfissional(profissionalId, cores), celulas };
    });
    return { horario, subLinhas };
  });

  const presentes = new Set<number | null>();
  for (const linha of linhas) for (const sub of linha.subLinhas) presentes.add(sub.profissionalId);
  const legenda = [...presentes].sort(ordemFisio).map(profissionalId => ({
    profissionalId,
    profissional: nomeDe(profissionalId),
    cor: corDoProfissional(profissionalId, cores)
  }));

  return { colunas, linhas, legenda };
}

/**
 * Horários de um dia só, para o celular: as linhas e sub-linhas com evento ou
 * com bloqueio do próprio fisio nele (o do estúdio já aparece no topo do dia).
 */
export interface HorarioDoDia {
  horario: string;
  turmas: { subLinha: SubLinhaRecepcao; celula: CelulaRecepcao }[];
}

export function horariosDoDia(grade: GradeRecepcao, dia: string): HorarioDoDia[] {
  const coluna = grade.colunas.findIndex(c => c.dia === dia);
  if (coluna < 0) return [];
  return grade.linhas
    .map(linha => ({
      horario: linha.horario,
      turmas: linha.subLinhas
        .map(subLinha => ({ subLinha, celula: subLinha.celulas[coluna] }))
        .filter(turma => turma.celula.eventos.length > 0 || turma.celula.bloqueios.some(b => !ehDoEstudio(b)))
    }))
    .filter(horario => horario.turmas.length > 0);
}

/**
 * Dia que o celular abre: hoje, se estiver na semana; senão o primeiro dia com
 * evento; senão a segunda-feira.
 */
export function diaInicialDaRecepcao(colunas: readonly CalendarioDia[], hoje: string): string | null {
  if (colunas.length === 0) return null;
  return (
    colunas.find(c => c.dia === hoje)?.dia ??
    colunas.find(c => c.eventos.length > 0)?.dia ??
    colunas[0].dia
  );
}

/**
 * "2/3 · 1 vaga", "3/3 · lotado" ou só "2 alunos" sem capacidade conhecida. A
 * célula bloqueada mostra só a turma: o "Bloqueado" ao lado já diz que não há
 * vaga, e "lotado" mentiria sobre o motivo.
 */
export function rotuloOcupacao(celula: CelulaRecepcao): string {
  // A célula só com aula "Não vem" (issue #334) mostra "0/3 · 3 vagas": a vaga
  // liberada é justamente o que a recepção procura para encaixe.
  if (celula.ocupacao === 0 && !celula.eventos.some(evento => evento.origem === 'AULA')) return '';
  if (celula.capacidade === null || celula.vagas === null) {
    return celula.ocupacao === 1 ? '1 aluno' : `${celula.ocupacao} alunos`;
  }
  const base = `${celula.ocupacao}/${celula.capacidade}`;
  if (celula.bloqueada) return base;
  if (celula.vagas === 0) return `${base} · lotado`;
  return `${base} · ${celula.vagas} ${celula.vagas === 1 ? 'vaga' : 'vagas'}`;
}

/** Nomes da turma juntos, como na planilha ("Marcinha · Jane"). */
export function rotuloTurma(celula: CelulaRecepcao): string {
  return celula.eventos.map(evento => evento.paciente ?? evento.titulo).join(' · ');
}

/**
 * Nome curto de cada profissional, para a coluna estreita da Recepção (issue
 * #350): o primeiro nome; com o último sobrenome quando o primeiro se repete; e
 * o nome inteiro quando nem isso distingue. "Sem profissional" não é um nome.
 */
export function nomesCurtosDosProfissionais(
  itens: readonly Pick<ItemLegendaRecepcao, 'profissionalId' | 'profissional'>[]
): Map<number | null, string> {
  const partes = (nome: string) => nome.trim().split(/\s+/);
  const primeiro = (nome: string) => partes(nome)[0];
  const comSobrenome = (nome: string) => {
    const todas = partes(nome);
    return todas.length > 1 ? `${todas[0]} ${todas[todas.length - 1]}` : todas[0];
  };
  const iguais = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }) === 0;
  const pessoas = itens.filter(item => item.profissionalId !== null).map(item => item.profissional);
  const unico = (nome: string, encurtar: (nome: string) => string) =>
    pessoas.filter(outro => iguais(encurtar(outro), encurtar(nome))).length <= 1;

  return new Map(itens.map(({ profissionalId, profissional }) => {
    if (profissionalId === null) return [profissionalId, profissional];
    const encurtar = [primeiro, comSobrenome].find(forma => unico(profissional, forma));
    return [profissionalId, encurtar ? encurtar(profissional) : profissional.trim()];
  }));
}
