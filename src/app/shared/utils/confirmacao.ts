import { AulaResponseDTO, StatusConfirmacao } from '../../core/models/plano';
import { BloqueioAgendaResponseDTO } from '../../core/models/bloqueio-agenda';
import { cobreDia, ehDiaInteiro, ehDoEstudio } from './bloqueio-agenda';
import { paraData, somarDias } from './calendario';
import { somenteDigitos } from './mascara';
import { normalizarHora } from './hora';
import { SEM_HORARIO } from './agenda-impressao';

/**
 * Confirmação das aulas do dia e do próximo dia útil (issue #334,
 * carlessopilatesapi#275): a rotina da recepção que vivia na planilha — verde
 * para quem confirmou, riscado para quem não vem. Tudo aqui é puro, para o spec
 * fixar o relógio, os feriados e as aulas sem TestBed.
 */

const DOMINGO = 0;
const SABADO = 6;

/** Quantos dias à frente a tela carrega para achar o próximo dia útil. */
export const JANELA_PROXIMO_DIA_UTIL = 10;

/**
 * Dia em que o estúdio não abre por um bloqueio **do estúdio** de dia inteiro
 * (feriado ou outro motivo). O bloqueio de um fisio só fecha a agenda dele, e o
 * bloqueio parcial do estúdio deixa o resto do dia com aula: nos dois casos o
 * dia continua útil.
 */
export function estudioFechado(bloqueios: readonly BloqueioAgendaResponseDTO[], dia: string): boolean {
  return bloqueios.some(bloqueio => ehDoEstudio(bloqueio) && ehDiaInteiro(bloqueio) && cobreDia(bloqueio, dia));
}

/**
 * Próximo dia útil depois de `hoje`: pula o domingo e o dia em que o estúdio
 * está fechado, e só para no sábado se houver aula nele. Assim, na sexta, vai
 * para o sábado com aula e, sem aula, para a segunda; no sábado, para a
 * segunda; na véspera de um feriado de dia inteiro, para o dia seguinte a ele.
 *
 * `null` quando a janela inteira é de dias fechados — a tela mostra só hoje.
 */
export function proximoDiaUtil(
  hoje: string,
  temAula: (dia: string) => boolean,
  fechado: (dia: string) => boolean,
  janela = JANELA_PROXIMO_DIA_UTIL
): string | null {
  for (let passo = 1; passo <= janela; passo++) {
    const dia = somarDias(hoje, passo);
    const semana = paraData(dia).getDay();
    if (semana === DOMINGO) continue;
    if (fechado(dia)) continue;
    if (semana === SABADO && !temAula(dia)) continue;
    return dia;
  }
  return null;
}

/**
 * Link do WhatsApp **sem texto** (a clínica não quer mensagem padrão): `55` e
 * o telefone só com dígitos. O número já gravado com o DDI (`55` + DDD +
 * número) não ganha outro `55`, e o zero de operadora/DDD à frente cai.
 *
 * `null` quando não há telefone que o WhatsApp aceite (vazio, ou sem DDD): a
 * tela mostra um aviso no lugar de um link quebrado.
 */
export function linkWhatsApp(telefone: string | null | undefined): string | null {
  let digitos = somenteDigitos(telefone).replace(/^0+/, '');
  if (digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13)) {
    digitos = digitos.slice(2);
  }
  // DDD (2) + fixo (8) ou celular (9).
  if (digitos.length !== 10 && digitos.length !== 11) return null;
  return `https://wa.me/55${digitos}`;
}

/** A API não confirma aula de feriado nem reservada (`409`): elas ficam fora da lista e dos contadores. */
export function aceitaConfirmacao(aula: Pick<AulaResponseDTO, 'feriado' | 'reservada'>): boolean {
  return aula.feriado !== true && aula.reservada !== true;
}

export function statusDaAula(aula: Pick<AulaResponseDTO, 'statusConfirmacao'>): StatusConfirmacao {
  return aula.statusConfirmacao ?? 'PENDENTE';
}

/**
 * "Não vem" só na aula ainda não dada: a API recusa (`409`) a aula com
 * atendimento vinculado ou já realizada. A que já é `NAO_VEM` troca de desfecho
 * desfazendo antes.
 */
export function podeMarcarNaoVem(
  aula: Pick<AulaResponseDTO, 'feriado' | 'reservada' | 'realizada' | 'sessaoId' | 'statusConfirmacao'>
): boolean {
  return aceitaConfirmacao(aula) && statusDaAula(aula) !== 'NAO_VEM' && !aula.realizada && (aula.sessaoId ?? null) === null;
}

export interface ContadoresConfirmacao {
  confirmadas: number;
  pendentes: number;
  ausencias: number;
}

/** Contadores do dia, sobre as aulas que aceitam confirmação. */
export function contarConfirmacoes(aulas: readonly AulaResponseDTO[]): ContadoresConfirmacao {
  const contadores: ContadoresConfirmacao = { confirmadas: 0, pendentes: 0, ausencias: 0 };
  for (const aula of aulas) {
    if (!aceitaConfirmacao(aula)) continue;
    const status = statusDaAula(aula);
    if (status === 'CONFIRMADA') contadores.confirmadas++;
    else if (status === 'NAO_VEM') contadores.ausencias++;
    else contadores.pendentes++;
  }
  return contadores;
}

export interface GrupoProfissional {
  profissionalId: number | null;
  profissional: string;
  aulas: AulaResponseDTO[];
}

export interface GrupoHorario {
  /** `HH:mm`, ou {@link SEM_HORARIO}. */
  horario: string;
  profissionais: GrupoProfissional[];
}

export const ROTULO_SEM_PROFISSIONAL_CONFIRMACAO = 'Sem profissional';

/**
 * Aulas do dia agrupadas por horário e, dentro dele, por profissional — a
 * leitura da visão Recepção. Os fisios seguem a ordem do id (a mesma das
 * cores); a aula sem fisio vai por último, e o "Sem horário", para o fim do dia.
 */
export function agruparPorHorario(aulas: readonly AulaResponseDTO[]): GrupoHorario[] {
  const porHorario = new Map<string, Map<number | null, GrupoProfissional>>();
  for (const aula of aulas) {
    const horario = normalizarHora(aula.horario) ?? SEM_HORARIO;
    const grupos = porHorario.get(horario) ?? new Map<number | null, GrupoProfissional>();
    porHorario.set(horario, grupos);
    const profissionalId = aula.profissionalId ?? null;
    const grupo = grupos.get(profissionalId) ?? {
      profissionalId,
      profissional: aula.profissionalNome || ROTULO_SEM_PROFISSIONAL_CONFIRMACAO,
      aulas: []
    };
    grupo.aulas.push(aula);
    grupos.set(profissionalId, grupo);
  }
  const ordemHorario = (a: string, b: string) =>
    a === b ? 0 : a === SEM_HORARIO ? 1 : b === SEM_HORARIO ? -1 : a.localeCompare(b);
  const ordemFisio = (a: GrupoProfissional, b: GrupoProfissional) => {
    if (a.profissionalId === b.profissionalId) return 0;
    if (a.profissionalId === null) return 1;
    if (b.profissionalId === null) return -1;
    return a.profissionalId - b.profissionalId;
  };
  return [...porHorario.keys()].sort(ordemHorario).map(horario => ({
    horario,
    profissionais: [...(porHorario.get(horario) as Map<number | null, GrupoProfissional>).values()]
      .sort(ordemFisio)
      .map(grupo => ({
        ...grupo,
        aulas: [...grupo.aulas].sort((a, b) => a.pacienteNome.localeCompare(b.pacienteNome, 'pt-BR'))
      }))
  }));
}

/**
 * "Confirmada por recepcao@… em 03/12 às 14:05". A data chega como
 * `LocalDateTime` (sem fuso) e é fatiada, não passada ao `Date`, que a leria
 * como UTC em alguns navegadores.
 */
export function descreverMarcacao(
  aula: Pick<AulaResponseDTO, 'statusConfirmacao' | 'confirmacaoPor' | 'confirmacaoEm'>
): string | null {
  const status = statusDaAula(aula);
  if (status === 'PENDENTE') return null;
  const verbo = status === 'CONFIRMADA' ? 'Confirmada' : 'Ausência marcada';
  const por = aula.confirmacaoPor ? ` por ${aula.confirmacaoPor}` : '';
  const em = aula.confirmacaoEm ?? '';
  const quando = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(em)
    ? ` em ${em.slice(8, 10)}/${em.slice(5, 7)} às ${em.slice(11, 16)}`
    : '';
  return `${verbo}${por}${quando}`;
}
