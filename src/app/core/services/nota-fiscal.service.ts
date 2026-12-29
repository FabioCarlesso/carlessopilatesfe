import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import {
  NotaFiscalEmissaoUpdateDTO,
  NotaFiscalEmitirRequestDTO,
  NotaFiscalPagamentoResponseDTO,
  NotaFiscalPagamentoResumoDTO,
  NotaFiscalRascunhoRequestDTO
} from '../models/nota-fiscal';

/** Nota de cada pagamento confirmado (carlessopilatesapi#303). */
@Injectable({
  providedIn: 'root'
})
export class NotaFiscalService {
  // O proxy remove o primeiro `/api`, e a rota do backend começa com `/api`.
  private readonly apiUrl = '/api/api/nfse/pagamentos';
  private readonly http = inject(HttpClient);

  /** Notas dos pagamentos confirmados no mês (`MM/AAAA`), sem paginação. */
  listar(mesPagamento: string): Observable<NotaFiscalPagamentoResumoDTO[]> {
    const params = new HttpParams().set('mesPagamento', mesPagamento);
    return this.http.get<NotaFiscalPagamentoResumoDTO[]>(this.apiUrl, { params });
  }

  buscar(pagamentoId: number): Observable<NotaFiscalPagamentoResponseDTO> {
    return this.http.get<NotaFiscalPagamentoResponseDTO>(`${this.apiUrl}/${pagamentoId}`);
  }

  salvarRascunho(pagamentoId: number, dto: NotaFiscalRascunhoRequestDTO): Observable<NotaFiscalPagamentoResponseDTO> {
    return this.http.put<NotaFiscalPagamentoResponseDTO>(`${this.apiUrl}/${pagamentoId}/rascunho`, dto);
  }

  descartarRascunho(pagamentoId: number, version: number): Observable<void> {
    const params = new HttpParams().set('version', version);
    return this.http.delete<void>(`${this.apiUrl}/${pagamentoId}/rascunho`, { params });
  }

  emitir(pagamentoId: number, dto: NotaFiscalEmitirRequestDTO): Observable<NotaFiscalPagamentoResponseDTO> {
    return this.http.post<NotaFiscalPagamentoResponseDTO>(`${this.apiUrl}/${pagamentoId}/emitir`, dto);
  }

  corrigirEmissao(pagamentoId: number, dto: NotaFiscalEmissaoUpdateDTO): Observable<NotaFiscalPagamentoResponseDTO> {
    return this.http.put<NotaFiscalPagamentoResponseDTO>(`${this.apiUrl}/${pagamentoId}/emissao`, dto);
  }
}
