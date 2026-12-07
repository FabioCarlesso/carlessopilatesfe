import { catchError, map, Observable, of } from 'rxjs';
import { BloqueioAgendaService } from '../../core/services/bloqueio-agenda.service';
import {
  bloqueiosDoHorario,
  descreverBloqueio,
  ehDiaInteiro,
  ehDoEstudio,
  ocorrenciaComoBloqueio
} from './bloqueio-agenda';

/**
 * Frase dos bloqueios **do fisio** que alcançam o horário no dia, ou `null`
 * sem conflito. Sem horário, só o bloqueio de dia inteiro conta. A falha da
 * consulta vira `null`: o aviso é um extra, e travar a remarcação porque ele
 * não carregou seria pior do que não avisar.
 *
 * Compartilhada pela remarcação e pela atribuição de profissional (issue #333).
 */
export function consultarConflitoDoFisio(
  service: Pick<BloqueioAgendaService, 'listarOcorrencias'>,
  profissionalId: number,
  data: string,
  horario: string | null
): Observable<string | null> {
  return service.listarOcorrencias(data, data, profissionalId).pipe(
    map(ocorrencias => {
      const doFisio = ocorrencias.map(ocorrenciaComoBloqueio).filter(bloqueio => !ehDoEstudio(bloqueio));
      const alcancados = horario === null
        ? doFisio.filter(ehDiaInteiro)
        : bloqueiosDoHorario(doFisio, `${data}T${horario}`);
      // O nome do fisio já abre a frase do aviso: descreve sem repeti-lo.
      return alcancados.length > 0
        ? alcancados.map(bloqueio => descreverBloqueio({ ...bloqueio, profissionalId: null })).join('; ')
        : null;
    }),
    catchError(() => of(null))
  );
}
