import { Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { TRATA_403_LOCALMENTE } from '../interceptors/forbidden.interceptor';
import { RecadoFiltro, RecadoRequestDTO, RecadoResponseDTO } from '../models/recado';

/**
 * Recados da equipe (issue #336, carlessopilatesapi#277).
 *
 * A leitura sai marcada para o `forbiddenInterceptor` não agir sozinho, como a
 * dos bloqueios: o quadro vive dentro da agenda e do início, e uma recusa dele
 * vira "quadro com erro", e não "usuário expulso da tela".
 *
 * O filtro por profissional **não** vai para a API de propósito: lá ele traz só
 * os recados daquele destinatário, e o quadro precisa dos gerais em todos os
 * filtros — o recorte é feito no cliente (`shared/utils/recados.ts`).
 */
@Injectable({ providedIn: 'root' })
export class RecadoService {
  private readonly apiUrl = '/api/recados';

  constructor(private http: HttpClient) {}

  listar(filtro: RecadoFiltro = {}): Observable<RecadoResponseDTO[]> {
    let params = new HttpParams();
    if (filtro.situacao) params = params.set('situacao', filtro.situacao);
    if (filtro.data) params = params.set('data', filtro.data);
    if (filtro.pacienteId !== undefined && filtro.pacienteId !== null) {
      params = params.set('pacienteId', filtro.pacienteId);
    }
    return this.http.get<RecadoResponseDTO[]>(this.apiUrl, {
      params,
      context: new HttpContext().set(TRATA_403_LOCALMENTE, true)
    });
  }

  criar(dto: RecadoRequestDTO): Observable<RecadoResponseDTO> {
    return this.http.post<RecadoResponseDTO>(this.apiUrl, dto);
  }

  /** Substitui texto, destinatário, paciente e lembrete; não mexe na resolução. */
  atualizar(id: number, dto: RecadoRequestDTO): Observable<RecadoResponseDTO> {
    return this.http.put<RecadoResponseDTO>(`${this.apiUrl}/${id}`, dto);
  }

  /** `409` se outro já resolveu. */
  resolver(id: number): Observable<RecadoResponseDTO> {
    return this.http.patch<RecadoResponseDTO>(`${this.apiUrl}/${id}/resolver`, {});
  }

  /** `409` se já está aberto. */
  reabrir(id: number): Observable<RecadoResponseDTO> {
    return this.http.patch<RecadoResponseDTO>(`${this.apiUrl}/${id}/reabrir`, {});
  }

  /** `403` para quem não é o autor nem `ADMIN`. */
  excluir(id: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}
