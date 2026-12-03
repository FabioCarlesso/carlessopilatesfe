import { BloqueioAgendaOcorrenciaDTO, BloqueioAgendaResponseDTO } from '../app/core/models/bloqueio-agenda';
import { cobreDia, ehRecorrente } from '../app/shared/utils/bloqueio-agenda';
import { somarDias } from '../app/shared/utils/calendario';

/**
 * O que `GET /bloqueios/ocorrencias` devolveria para estes bloqueios: um item
 * por dia coberto. O recorrente sem fim é expandido até `ate` (padrão: 60 dias
 * depois do início), já que o spec não tem o período da consulta.
 */
export function ocorrenciasDe(
  bloqueios: readonly BloqueioAgendaResponseDTO[],
  ate?: string
): BloqueioAgendaOcorrenciaDTO[] {
  const ocorrencias: BloqueioAgendaOcorrenciaDTO[] = [];
  for (const bloqueio of bloqueios) {
    const fim = bloqueio.dataFim ?? ate ?? somarDias(bloqueio.dataInicio, 60);
    for (let dia = bloqueio.dataInicio; dia <= fim; dia = somarDias(dia, 1)) {
      if (!cobreDia(bloqueio, dia)) continue;
      ocorrencias.push({
        bloqueioId: bloqueio.id,
        data: dia,
        horaInicio: bloqueio.horaInicio,
        horaFim: bloqueio.horaFim,
        diaInteiro: bloqueio.diaInteiro,
        profissionalId: bloqueio.profissionalId ?? null,
        profissionalNome: bloqueio.profissionalNome ?? null,
        motivo: bloqueio.motivo,
        tipo: bloqueio.tipo ?? 'OUTRO',
        recorrente: ehRecorrente(bloqueio)
      });
    }
  }
  return ocorrencias;
}
