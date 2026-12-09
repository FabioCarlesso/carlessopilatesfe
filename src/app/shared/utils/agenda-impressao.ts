import { CalendarioDia, CalendarioEvento, paraData } from './calendario';

/**
 * Montagem da agenda impressa (issue #291): a mesma coleção que a tela mostra,
 * reorganizada para papel. Na tela a semana é uma grade **dia × evento** (cada
 * célula empilha o dia inteiro); no papel ela vira **horário × dia**, que é o
 * "mapa de horários" que a recepção deixa na parede. Fica aqui, sem DOM, para
 * ter cobertura própria.
 */

/** Rótulo da linha das aulas e sessões sem horário definido. */
export const SEM_HORARIO = 'Sem horário';

export interface LinhaImpressao {
  /** `HH:mm`, ou {@link SEM_HORARIO}. */
  horario: string;
  /** Uma posição por dia da semana, na ordem das colunas; vazia no dia sem evento. */
  celulas: CalendarioEvento[][];
}

/**
 * Ordena por horário, com o "sem horário" por último — no papel ele não tem
 * lugar na sequência do dia —, e depois pelo nome do paciente, para que a
 * mesma faixa saia sempre na mesma ordem.
 */
export function compararParaImpressao(a: CalendarioEvento, b: CalendarioEvento): number {
  if (a.horario !== b.horario) {
    if (a.horario === null) return 1;
    if (b.horario === null) return -1;
    return a.horario < b.horario ? -1 : 1;
  }
  return (a.paciente ?? '').localeCompare(b.paciente ?? '', 'pt-BR');
}

/**
 * Grade da semana: uma linha por horário que tem ao menos um evento em algum
 * dia, uma coluna por dia. Horário sem nenhum evento na semana não vira linha,
 * para a folha não se encher de faixas vazias.
 */
export function montarLinhasDaSemana(dias: CalendarioDia[]): LinhaImpressao[] {
  const horarios = new Set<string>();
  for (const dia of dias) {
    for (const evento of dia.eventos) horarios.add(evento.horario ?? SEM_HORARIO);
  }

  const ordenados = [...horarios].sort((a, b) => {
    if (a === SEM_HORARIO) return 1;
    if (b === SEM_HORARIO) return -1;
    return a < b ? -1 : a > b ? 1 : 0;
  });

  return ordenados.map(horario => ({
    horario,
    celulas: dias.map(dia =>
      dia.eventos
        .filter(evento => (evento.horario ?? SEM_HORARIO) === horario)
        .sort(compararParaImpressao)
    )
  }));
}

/** Lista do dia em ordem de horário, para a folha em retrato. */
export function ordenarEventosDoDia(dia: CalendarioDia): CalendarioEvento[] {
  return [...dia.eventos].sort(compararParaImpressao);
}

/** "25/11/2026 às 14:05", no relógio local de quem imprime. */
export function formatarGeradoEm(agora: Date = new Date()): string {
  const dois = (valor: number) => String(valor).padStart(2, '0');
  return `${dois(agora.getDate())}/${dois(agora.getMonth() + 1)}/${agora.getFullYear()} às ` +
    `${dois(agora.getHours())}:${dois(agora.getMinutes())}`;
}

/**
 * Regra `@page` da vista: a semana sai em A4 paisagem e o dia em A4 retrato.
 * Vai num `<style>` injetado no `head`, e não no SCSS, porque `@page` não aceita
 * seletor: a orientação só pode mudar trocando a própria regra.
 *
 * A margem da página é zero de propósito (issue #358): a do `@page` some quando
 * a pessoa escolhe Margens "Nenhuma" no Chrome, e o conteúdo saía colado na
 * borda. A margem passa a ser desenhada pela própria folha (`.impressao-folha`),
 * que vale em qualquer opção do diálogo. Com margem zero o Chrome também deixa
 * de imprimir a URL e a data no rodapé.
 */
export function regraDePagina(visao: 'semanal' | 'diaria'): string {
  const orientacao = visao === 'semanal' ? 'landscape' : 'portrait';
  return `@page { size: A4 ${orientacao}; margin: 0; }`;
}

const DOMINGO = 0;

/**
 * Colunas da semana impressa (issue #358): segunda a sábado, como a Recepção, e
 * o domingo, no fim, só quando tem evento **ou bloqueio** — diferente de
 * `colunasDaRecepcao`, que só olha os eventos. Uma coluna sempre vazia roubaria
 * largura das outras seis e empurraria a semana para a segunda página.
 */
export function colunasDaImpressao(
  dias: readonly CalendarioDia[],
  temBloqueio: (dia: CalendarioDia) => boolean
): CalendarioDia[] {
  const doPeriodo = dias.filter(dia => dia.doPeriodo);
  const ehDomingo = (dia: CalendarioDia) => paraData(dia.dia).getDay() === DOMINGO;
  const domingos = doPeriodo.filter(dia => ehDomingo(dia) && (dia.eventos.length > 0 || temBloqueio(dia)));
  return [...doPeriodo.filter(dia => !ehDomingo(dia)), ...domingos];
}

const PARTICULAS = new Set(['de', 'da', 'das', 'do', 'dos', 'e']);

/**
 * "MARIA DA SILVA" vira "Maria da Silva" na folha (issue #358): o nome todo em
 * maiúsculas, como alguns vieram do seufisio, ocupa mais largura e se lê pior.
 * Nome com alguma minúscula fica como está — quem cadastrou escolheu a grafia.
 */
export function nomeParaFolha(nome: string | null | undefined): string {
  const limpo = (nome ?? '').trim().replace(/\s+/g, ' ');
  const temLetra = /\p{L}/u.test(limpo);
  if (!temLetra || limpo !== limpo.toLocaleUpperCase('pt-BR')) return limpo;
  return limpo
    .toLocaleLowerCase('pt-BR')
    .split(' ')
    .map((palavra, indice) =>
      indice > 0 && PARTICULAS.has(palavra)
        ? palavra
        : palavra.replace(/(^|[-'’])(\p{L})/gu, (_, sep: string, letra: string) => sep + letra.toLocaleUpperCase('pt-BR'))
    )
    .join(' ');
}

/** Sigla da aula sem profissional, na célula e na legenda. */
export const SIGLA_SEM_PROFISSIONAL = 'S/P';

/**
 * Sigla de cada profissional da folha (issue #358), no lugar do nome que gastava
 * até duas linhas por aluno. A cor identifica a fisio no papel colorido; a sigla
 * garante a leitura em preto e branco, então não pode se repetir na folha.
 *
 * Começa pelas iniciais do primeiro e do último nome ("CC") e, só para quem
 * colide, alonga um dos dois nomes de cada vez ("ClC" e "CaC"; "ALi" e "ALo"),
 * do jeito mais curto que desfaz a colisão. Nomes idênticos não se distinguem
 * pelas letras e ganham um número ("FL" e "FL2"). Partículas ("de", "da") não
 * contam como último nome. A aula sem profissional fica com
 * {@link SIGLA_SEM_PROFISSIONAL}.
 */
export function siglasDosProfissionais(
  itens: readonly { profissionalId: number | null; profissional: string }[]
): Map<number | null, string> {
  const minuscula = (texto: string) => texto.toLocaleLowerCase('pt-BR');
  const pedaco = (letras: string[], tamanho: number) =>
    letras[0].toLocaleUpperCase('pt-BR') + minuscula(letras.slice(1, tamanho).join(''));
  const candidatas = (nome: string): string[] => {
    const partes = nomeParaFolha(nome).split(' ').filter(p => p && !PARTICULAS.has(minuscula(p)));
    if (partes.length === 0) return ['?'];
    const primeiro = [...partes[0]];
    const ultimo = partes.length > 1 ? [...partes[partes.length - 1]] : [];
    const lista: string[] = [];
    // Pares (letras do primeiro, letras do último) em ordem de tamanho total.
    const maximo = primeiro.length + ultimo.length;
    for (let total = 2; total <= maximo; total++) {
      for (let i = total - (ultimo.length ? 1 : 0); i >= 1; i--) {
        const j = total - i;
        if (i > primeiro.length || j > ultimo.length || (ultimo.length > 0 && j < 1)) continue;
        lista.push(pedaco(primeiro, i) + (j > 0 ? pedaco(ultimo, j) : ''));
      }
    }
    // O nome de uma letra só ("A") não gera par: fica com a própria inicial.
    return lista.length > 0 ? lista : [pedaco(primeiro, 1)];
  };

  // Uma entrada por nome distinto: nomes iguais não se separam alongando letras.
  const idsPorNome = new Map<string, number[]>();
  const pessoas = [...new Map(
    itens.filter(item => item.profissionalId !== null).map(item => [item.profissionalId as number, item.profissional])
  )].sort(([a], [b]) => a - b);
  for (const [id, nome] of pessoas) {
    const chave = minuscula(nomeParaFolha(nome));
    idsPorNome.set(chave, [...(idsPorNome.get(chave) ?? []), id]);
  }
  const nomes = [...idsPorNome.keys()];
  const opcoes = new Map(nomes.map(nome => [nome, candidatas(nome)]));
  const nivel = new Map(nomes.map(nome => [nome, 0]));
  const siglaDe = (nome: string) => {
    const lista = opcoes.get(nome) as string[];
    return lista[Math.min(nivel.get(nome) as number, lista.length - 1)];
  };

  // Sobe de nível só quem colide, até ninguém colidir ou não haver mais opção.
  for (;;) {
    const porSigla = new Map<string, string[]>();
    for (const nome of nomes) {
      const chave = minuscula(siglaDe(nome));
      porSigla.set(chave, [...(porSigla.get(chave) ?? []), nome]);
    }
    const colidindo = [...porSigla.values()].filter(grupo => grupo.length > 1).flat()
      .filter(nome => (nivel.get(nome) as number) < (opcoes.get(nome) as string[]).length - 1);
    if (colidindo.length === 0) break;
    for (const nome of colidindo) nivel.set(nome, (nivel.get(nome) as number) + 1);
  }

  const resultado = new Map<number | null, string>();
  const usadas = new Map<string, number>();
  for (const [id, nome] of pessoas) {
    const base = siglaDe(minuscula(nomeParaFolha(nome)));
    const chave = minuscula(base);
    const vezes = (usadas.get(chave) ?? 0) + 1;
    usadas.set(chave, vezes);
    resultado.set(id, vezes === 1 ? base : `${base}${vezes}`);
  }
  if (itens.some(item => item.profissionalId === null)) resultado.set(null, SIGLA_SEM_PROFISSIONAL);
  return resultado;
}

const PREFIXO_ARQUIVO = 'Agenda Carlesso Pilates';

/**
 * Título do documento durante a impressão, que o Chrome sugere como nome do
 * PDF (issue #358): "Agenda Carlesso Pilates - 06 a 12-12-2026" na semana do
 * mesmo mês; as duas datas completas na virada de mês ou de ano
 * ("29-11-2026 a 05-12-2026"); a data do dia na visão diária; e o profissional
 * filtrado no fim. Hífen, e não barra, porque `/` não pode estar em nome de
 * arquivo.
 */
export function nomeDoArquivoDaImpressao(
  inicio: string,
  fim: string,
  profissional: string | null = null
): string {
  const [anoI, mesI, diaI] = inicio.slice(0, 10).split('-');
  const [anoF, mesF, diaF] = fim.slice(0, 10).split('-');
  const completa = (ano: string, mes: string, dia: string) => `${dia}-${mes}-${ano}`;
  let periodo: string;
  if (inicio.slice(0, 10) === fim.slice(0, 10)) {
    periodo = completa(anoI, mesI, diaI);
  } else if (anoI === anoF && mesI === mesF) {
    periodo = `${diaI} a ${completa(anoF, mesF, diaF)}`;
  } else {
    periodo = `${completa(anoI, mesI, diaI)} a ${completa(anoF, mesF, diaF)}`;
  }
  const quem = profissional ? nomeParaFolha(profissional.replace(/[\\/:*?"<>|]/g, ' ')) : '';
  return quem ? `${PREFIXO_ARQUIVO} - ${periodo} - ${quem}` : `${PREFIXO_ARQUIVO} - ${periodo}`;
}
