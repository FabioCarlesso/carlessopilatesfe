/**
 * Tipo do bloqueio (issue #299, carlessopilatesapi#244). Só o `FERIADO` de dia
 * inteiro tem efeito nas aulas: a API as marca como realizadas, com
 * `feriado = true`, gerando repasse e sem contar falta. `OUTRO` (manutenção,
 * evento) continua só informativo.
 */
export type TipoBloqueio = 'FERIADO' | 'OUTRO';

export const TIPO_BLOQUEIO_LABEL: Record<TipoBloqueio, string> = {
  FERIADO: 'Feriado',
  OUTRO: 'Outro'
};

/**
 * Bloqueio de agenda (issue #135): feriado, manutenção ou evento em que o
 * estúdio não funciona.
 *
 * O bloqueio do tipo `OUTRO` é **informativo**: a API não impede a geração de
 * aulas do pagamento nem o agendamento de sessões no período bloqueado — ele
 * avisa a agenda e o formulário de sessão, e a decisão continua com a recepção.
 * O `FERIADO` de dia inteiro marca as aulas do dia como realizadas (issue #299).
 */
export interface BloqueioAgendaResponseDTO {
  id: number;
  /** `yyyy-MM-dd`. */
  dataInicio: string;
  /**
   * `yyyy-MM-dd`, **inclusiva**: feriado de um dia repete a mesma data nas duas
   * pontas. `null` só no bloqueio recorrente sem fim (carlessopilatesapi#274):
   * toda comparação de datas precisa tratar a ponta aberta — use `cobreDia`.
   */
  dataFim: string | null;
  /**
   * `HH:mm:ss` — a API sempre devolve os segundos, mesmo quando o `POST` mandou
   * só `HH:mm`. O formulário trabalha em `HH:mm`, então o horário nunca deve ser
   * comparado nem exibido como string crua: use `normalizarHora` de
   * `shared/utils/hora`.
   */
  horaInicio: string | null;
  horaFim: string | null;
  /** Derivado pela API: verdadeiro quando não há faixa de horário. */
  diaInteiro: boolean;
  /** Obrigatório no bloqueio do estúdio; opcional (`null`) no do profissional (issue #333). */
  motivo: string | null;
  /**
   * Opcional só para tolerar a API anterior à carlessopilatesapi#244 (e os
   * bloqueios antigos): ausente vale `OUTRO`.
   */
  tipo?: TipoBloqueio;
  /**
   * Profissional cuja agenda está bloqueada; `null` (ou ausente, na API anterior
   * à carlessopilatesapi#274) é o estúdio inteiro.
   */
  profissionalId?: number | null;
  profissionalNome?: string | null;
  /** Dias da semana do bloqueio recorrente, de segunda a domingo; vazio = avulso. */
  diasSemana?: DiaSemana[];
  recorrente?: boolean;
  dataCriacao: string;
  dataAtualizacao: string | null;
}

/**
 * Corpo do `POST`/`PUT`. As horas só valem juntas: as duas ausentes significam
 * dia inteiro, e mandar apenas uma volta `400`. O `PUT` é substituição
 * completa — omitir a faixa devolve o bloqueio para dia inteiro.
 */
export interface BloqueioAgendaRequestDTO {
  dataInicio: string;
  /** `null` só no bloqueio recorrente sem fim. */
  dataFim: string | null;
  horaInicio: string | null;
  horaFim: string | null;
  /** Obrigatório no bloqueio do estúdio; `null` no do profissional sem motivo. */
  motivo: string | null;
  /** Opcional na API: ausente vale `OUTRO`. O formulário sempre envia. */
  tipo?: TipoBloqueio;
  /** Ausente ou `null` = estúdio inteiro. O `PUT` é substituição completa: reenvie sempre. */
  profissionalId?: number | null;
  /** Vazio = avulso. O `PUT` é substituição completa: reenvie sempre. */
  diasSemana?: DiaSemana[];
}

/**
 * Dia da semana no formato do `java.time.DayOfWeek` da API, que ordena de
 * segunda a domingo.
 */
export type DiaSemana = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

/** Ordem da API (segunda a domingo), usada nos formulários e nas frases. */
export const DIAS_SEMANA_API: readonly DiaSemana[] = [
  'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'
];

export const DIA_SEMANA_LABEL: Record<DiaSemana, string> = {
  MONDAY: 'segunda',
  TUESDAY: 'terça',
  WEDNESDAY: 'quarta',
  THURSDAY: 'quinta',
  FRIDAY: 'sexta',
  SATURDAY: 'sábado',
  SUNDAY: 'domingo'
};

export const DIA_SEMANA_ABREVIADO: Record<DiaSemana, string> = {
  MONDAY: 'Seg',
  TUESDAY: 'Ter',
  WEDNESDAY: 'Qua',
  THURSDAY: 'Qui',
  FRIDAY: 'Sex',
  SATURDAY: 'Sáb',
  SUNDAY: 'Dom'
};

/**
 * Um dia efetivamente bloqueado (`GET /bloqueios/ocorrencias`,
 * carlessopilatesapi#274): a API expande o bloqueio avulso de vários dias e o
 * recorrente em uma linha por data, e a agenda só desenha — não reimplementa a
 * regra da recorrência.
 */
export interface BloqueioAgendaOcorrenciaDTO {
  bloqueioId: number;
  /** `yyyy-MM-dd`. */
  data: string;
  horaInicio: string | null;
  horaFim: string | null;
  diaInteiro: boolean;
  /** `null` = estúdio inteiro. */
  profissionalId: number | null;
  profissionalNome: string | null;
  motivo: string | null;
  tipo: TipoBloqueio;
  recorrente: boolean;
}

/** Mesmo `@Size` do DTO da API. */
export const BLOQUEIO_MOTIVO_MAX = 200;

/**
 * Teto do período de `GET /bloqueios`, maior que os 92 dias de `GET /aulas`
 * porque feriados são conferidos para o ano inteiro de uma vez.
 */
export const BLOQUEIO_PERIODO_MAX_DIAS = 366;
