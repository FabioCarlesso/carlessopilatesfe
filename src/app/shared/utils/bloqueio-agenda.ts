import {
  BloqueioAgendaOcorrenciaDTO,
  BloqueioAgendaResponseDTO,
  DIA_SEMANA_LABEL,
  DIAS_SEMANA_API,
  DiaSemana,
  TIPO_BLOQUEIO_LABEL,
  TipoBloqueio
} from '../../core/models/bloqueio-agenda';
import { UserRole } from '../../core/models/auth';
import { paraData } from './calendario';
import { minutosDoDia, normalizarHora } from './hora';

/**
 * Leitura dos bloqueios de agenda (issue #135), compartilhada pela tela
 * administrativa, pela agenda do estúdio e pelo formulário de sessão.
 *
 * Tudo aqui trabalha sobre as strings do contrato (`yyyy-MM-dd` e `HH:mm`) e
 * nunca sobre `Date`: o dia circula como string justamente para não passar por
 * um construtor de `Date` a partir de ISO, que o interpretaria como UTC e
 * mostraria o dia anterior no fuso do estúdio — mesma decisão de
 * `shared/utils/calendario.ts`. A normalização das horas do contrato vive em
 * `shared/utils/hora.ts`, compartilhada com a lista de espera (issue #137).
 */

/**
 * O bloqueio vale para o dia inteiro quando não tem faixa de horário. O flag
 * `diaInteiro` vem calculado da API, mas as horas são a fonte de verdade: um
 * bloqueio com faixa e `diaInteiro` verdadeiro (ou o contrário) esconderia o
 * horário da tela sem que ninguém percebesse.
 */
export function ehDiaInteiro(bloqueio: BloqueioAgendaResponseDTO): boolean {
  return normalizarHora(bloqueio.horaInicio) === null || normalizarHora(bloqueio.horaFim) === null;
}

/** Tipo do bloqueio; ausente (API anterior à #244 ou bloqueio antigo) vale `OUTRO`. */
export function tipoDoBloqueio(bloqueio: BloqueioAgendaResponseDTO): TipoBloqueio {
  return bloqueio.tipo ?? 'OUTRO';
}

/** "Feriado" ou "Outro". */
export function rotuloTipoBloqueio(bloqueio: BloqueioAgendaResponseDTO): string {
  return TIPO_BLOQUEIO_LABEL[tipoDoBloqueio(bloqueio)] ?? tipoDoBloqueio(bloqueio);
}

/** Bloqueio do estúdio inteiro: sem profissional (ou de antes da carlessopilatesapi#274). */
export function ehDoEstudio(bloqueio: Pick<BloqueioAgendaResponseDTO, 'profissionalId'>): boolean {
  return (bloqueio.profissionalId ?? null) === null;
}

/** Recorrente quando tem dias da semana; o flag da API é só um atalho. */
export function ehRecorrente(bloqueio: Pick<BloqueioAgendaResponseDTO, 'diasSemana' | 'recorrente'>): boolean {
  return (bloqueio.diasSemana?.length ?? 0) > 0 || bloqueio.recorrente === true;
}

/** `java.time.DayOfWeek` do dia `yyyy-MM-dd`, lido na data local (nunca em UTC). */
export function diaSemanaDe(dia: string): DiaSemana {
  // `getDay()` começa no domingo; a API, na segunda.
  return DIAS_SEMANA_API[(paraData(dia).getDay() + 6) % 7];
}

/**
 * O bloqueio vale no dia: dentro do período e, se recorrente, num dos dias da
 * semana listados. `dataFim` é inclusiva e, nula, deixa o período aberto à
 * direita (recorrente sem fim, carlessopilatesapi#274) — compará-la como string
 * daria `false` em silêncio e sumiria com o bloqueio da tela. A comparação é
 * lexicográfica, que para `yyyy-MM-dd` é a mesma coisa que a cronológica.
 *
 * As telas da agenda desenham as **ocorrências** que a API já expandiu
 * (`ocorrenciaComoBloqueio`); esta regra cobre quem ainda lê o bloqueio
 * inteiro, como o formulário de sessão e a tela de administração.
 */
export function cobreDia(bloqueio: BloqueioAgendaResponseDTO, dia: string): boolean {
  if (dia < bloqueio.dataInicio) return false;
  if (bloqueio.dataFim !== null && bloqueio.dataFim !== undefined && dia > bloqueio.dataFim) return false;
  const dias = bloqueio.diasSemana ?? [];
  return dias.length === 0 || dias.includes(diaSemanaDe(dia));
}

/**
 * Ocorrência da API no formato do bloqueio, cobrindo só o próprio dia: assim
 * as funções de leitura (`bloqueiosDoHorario`, `descreverBloqueio`) servem às
 * duas coisas. O `id` é o do bloqueio, para abrir a edição. `diasSemana` fica
 * vazio de propósito — o dia já é o expandido —, e `recorrente` diz de onde ele
 * veio.
 */
export function ocorrenciaComoBloqueio(ocorrencia: BloqueioAgendaOcorrenciaDTO): BloqueioAgendaResponseDTO {
  return {
    id: ocorrencia.bloqueioId,
    dataInicio: ocorrencia.data,
    dataFim: ocorrencia.data,
    horaInicio: ocorrencia.horaInicio,
    horaFim: ocorrencia.horaFim,
    diaInteiro: ocorrencia.diaInteiro,
    motivo: ocorrencia.motivo,
    tipo: ocorrencia.tipo,
    profissionalId: ocorrencia.profissionalId,
    profissionalNome: ocorrencia.profissionalNome,
    diasSemana: [],
    recorrente: ocorrencia.recorrente,
    dataCriacao: '',
    dataAtualizacao: null
  };
}

/** Os bloqueios que valem para a agenda do profissional: os do estúdio e os dele. */
export function bloqueiosDaAgenda<T extends Pick<BloqueioAgendaResponseDTO, 'profissionalId'>>(
  bloqueios: readonly T[],
  profissionalId: number | null
): T[] {
  return bloqueios.filter(
    bloqueio => ehDoEstudio(bloqueio) || (profissionalId !== null && bloqueio.profissionalId === profissionalId)
  );
}

/**
 * Quem pode criar, alterar ou excluir o bloqueio (carlessopilatesapi#274):
 * `ADMIN` qualquer um; `RECEPCAO` o de qualquer profissional, nunca o do
 * estúdio; `PROFISSIONAL` só o da própria agenda. A tela esconde o que a API
 * recusaria com `403`.
 *
 * @param profissionalId profissional do bloqueio; `null` = estúdio
 */
export function podeAlterarBloqueio(
  papeis: readonly UserRole[],
  profissionalVinculadoId: number | null,
  profissionalId: number | null
): boolean {
  if (papeis.includes('ADMIN')) return true;
  if (profissionalId === null) return false;
  if (papeis.includes('RECEPCAO')) return true;
  return papeis.includes('PROFISSIONAL') && profissionalVinculadoId !== null && profissionalVinculadoId === profissionalId;
}

/** Bloqueios que cobrem o dia, na ordem em que a API os devolveu. */
export function bloqueiosDoDia(
  bloqueios: BloqueioAgendaResponseDTO[],
  dia: string
): BloqueioAgendaResponseDTO[] {
  return bloqueios.filter(bloqueio => cobreDia(bloqueio, dia));
}

/**
 * Índice `dia -> bloqueios` para os dias informados. A agenda monta o índice uma
 * vez por carga em vez de filtrar a lista inteira em cada célula da grade, que
 * com `OnPush` seria refeito a cada ciclo de detecção de mudanças.
 *
 * Dias sem bloqueio ficam **fora** do mapa: quem consulta usa `?? []`, e a
 * ausência da chave é o próprio "não há bloqueio".
 */
export function agruparBloqueiosPorDia(
  bloqueios: BloqueioAgendaResponseDTO[],
  dias: string[]
): Map<string, BloqueioAgendaResponseDTO[]> {
  const porDia = new Map<string, BloqueioAgendaResponseDTO[]>();
  for (const dia of dias) {
    const doDia = bloqueiosDoDia(bloqueios, dia);
    if (doDia.length > 0) porDia.set(dia, doDia);
  }
  return porDia;
}

/**
 * Bloqueios que alcançam um agendamento que começa em `dataHora`
 * (`yyyy-MM-ddTHH:mm`) e dura `duracaoMinutos`.
 *
 * Bloqueio de dia inteiro alcança qualquer horário daquele dia. Com faixa, o
 * critério é **sobreposição de intervalos**: uma sessão das 07:00 às 09:00
 * invade um bloqueio das 08:00 às 12:00 mesmo começando antes dele. Duração
 * ausente ou zero vira um minuto, de modo que o instante inicial dentro da
 * faixa continue avisando.
 *
 * A comparação é feita **no dia de início**: uma sessão que atravessasse a
 * meia-noite não é conferida contra o bloqueio do dia seguinte — a duração
 * máxima aceita pelo formulário é de 8 horas e o estúdio não atende de
 * madrugada, então o caso não existe na prática.
 */
export function bloqueiosDoHorario(
  bloqueios: BloqueioAgendaResponseDTO[],
  dataHora: string | null | undefined,
  duracaoMinutos?: number | null
): BloqueioAgendaResponseDTO[] {
  if (!dataHora) return [];
  const [dia, hora] = dataHora.split('T');
  const inicio = minutosDoDia(hora);
  if (inicio === null) return [];

  const duracao = Number(duracaoMinutos);
  const fim = inicio + (Number.isFinite(duracao) && duracao > 0 ? duracao : 1);

  return bloqueiosDoDia(bloqueios, dia).filter(bloqueio => {
    // `ehDiaInteiro` já devolveu `true` para qualquer bloqueio cuja hora não
    // normalize, então daqui para baixo as duas são números — sem fallback, que
    // seria ramo morto anunciando um meio-aberto que não existe.
    if (ehDiaInteiro(bloqueio)) return true;
    const faixaInicio = minutosDoDia(bloqueio.horaInicio) as number;
    const faixaFim = minutosDoDia(bloqueio.horaFim) as number;
    return inicio < faixaFim && fim > faixaInicio;
  });
}

/** "Dia inteiro" ou "Das 08:00 às 12:00". */
export function formatarFaixaHoraria(bloqueio: BloqueioAgendaResponseDTO): string {
  if (ehDiaInteiro(bloqueio)) return 'Dia inteiro';
  return `Das ${normalizarHora(bloqueio.horaInicio)} às ${normalizarHora(bloqueio.horaFim)}`;
}

/** `dd/MM/yyyy` a partir de `yyyy-MM-dd`, sem passar por `Date`. */
function formatarDiaCurto(dia: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : dia;
}

/**
 * "25/12/2026" para um dia só; "24/12/2026 a 26/12/2026" para um período; "a
 * partir de 07/12/2026" para o recorrente sem fim.
 */
export function formatarPeriodo(bloqueio: BloqueioAgendaResponseDTO): string {
  const inicio = formatarDiaCurto(bloqueio.dataInicio);
  if (bloqueio.dataFim === null || bloqueio.dataFim === undefined) return `a partir de ${inicio}`;
  if (bloqueio.dataInicio === bloqueio.dataFim) return inicio;
  return `${inicio} a ${formatarDiaCurto(bloqueio.dataFim)}`;
}

/** "terça", "terça e quinta", "segunda, quarta e sexta". */
export function listarDiasSemana(dias: readonly DiaSemana[]): string {
  const nomes = DIAS_SEMANA_API.filter(dia => dias.includes(dia)).map(dia => DIA_SEMANA_LABEL[dia]);
  if (nomes.length <= 1) return nomes.join('');
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

/**
 * Quando o bloqueio vale, numa frase: "Toda terça e quinta, 18:00–19:00, a
 * partir de 07/12/2026" ou "Toda terça, dia inteiro, de 07/12/2026 a
 * 31/03/2027". O avulso cai no período de sempre, com a faixa.
 */
export function descreverQuando(bloqueio: BloqueioAgendaResponseDTO): string {
  const faixa = ehDiaInteiro(bloqueio)
    ? 'dia inteiro'
    : `${normalizarHora(bloqueio.horaInicio)}–${normalizarHora(bloqueio.horaFim)}`;
  const dias = bloqueio.diasSemana ?? [];
  if (dias.length === 0) return `${formatarPeriodo(bloqueio)}, ${faixa}`;
  const periodo = bloqueio.dataFim === null || bloqueio.dataFim === undefined
    ? `a partir de ${formatarDiaCurto(bloqueio.dataInicio)}, sem data final`
    : `de ${formatarDiaCurto(bloqueio.dataInicio)} a ${formatarDiaCurto(bloqueio.dataFim)}`;
  // "Todo sábado", "Toda terça": concorda com o primeiro dia da lista.
  const primeiro = DIAS_SEMANA_API.find(dia => dias.includes(dia));
  const prefixo = primeiro === 'SATURDAY' || primeiro === 'SUNDAY' ? 'Todo' : 'Toda';
  return `${prefixo} ${listarDiasSemana(dias)}, ${faixa}, ${periodo}`;
}

/**
 * Motivo para exibir: o bloqueio de profissional pode não ter um, e então a
 * tela diz só "Bloqueado".
 */
export function motivoDoBloqueio(bloqueio: Pick<BloqueioAgendaResponseDTO, 'motivo'>): string {
  const motivo = bloqueio.motivo?.trim();
  return motivo ? motivo : 'Bloqueado';
}

/** Rótulo curto da marca na grade: o motivo, ou o fisio no bloqueio dele. */
export function rotuloCurtoBloqueio(bloqueio: BloqueioAgendaResponseDTO): string {
  if (ehDoEstudio(bloqueio)) return motivoDoBloqueio(bloqueio);
  const nome = bloqueio.profissionalNome ?? 'Profissional';
  return bloqueio.motivo?.trim() ? `${nome}: ${bloqueio.motivo.trim()}` : `${nome}: bloqueado`;
}

/**
 * Frase completa do bloqueio: "Natal — 25/12/2026, dia inteiro". É o que a
 * agenda usa no `title` do marcador e o formulário de sessão no aviso, para que
 * as duas telas não descrevam o mesmo bloqueio de formas diferentes. O feriado
 * ganha o tipo junto do motivo — "Natal (feriado) — ..." —, porque é o único
 * bloqueio que muda as aulas (issue #299).
 */
export function descreverBloqueio(bloqueio: BloqueioAgendaResponseDTO): string {
  const base = motivoDoBloqueio(bloqueio);
  const motivo = tipoDoBloqueio(bloqueio) === 'FERIADO' ? `${base} (feriado)` : base;
  // O bloqueio do fisio diz de quem é (issue #333): sem o nome, "Bloqueado — 09/12"
  // na agenda do estúdio pareceria o estúdio inteiro fechado.
  const dono = ehDoEstudio(bloqueio) ? '' : `${bloqueio.profissionalNome ?? 'Profissional'}: `;
  return `${dono}${motivo} — ${formatarPeriodo(bloqueio)}, ${formatarFaixaHoraria(bloqueio).toLowerCase()}`;
}
