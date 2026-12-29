import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ConfiguracaoFiscalDTO } from '../models/configuracao-fiscal';

@Injectable({
  providedIn: 'root'
})
export class ConfiguracaoFiscalService {
  // O proxy remove o primeiro `/api`, e a rota do backend começa com `/api`.
  private readonly apiUrl = '/api/api/configuracao-fiscal';
  private readonly http = inject(HttpClient);

  /** `null` (a API responde `204`) enquanto a configuração não foi cadastrada. */
  buscar(): Observable<ConfiguracaoFiscalDTO | null> {
    return this.http.get<ConfiguracaoFiscalDTO | null>(this.apiUrl);
  }

  /** Substitui a configuração inteira. Só `ADMIN`. */
  salvar(dto: ConfiguracaoFiscalDTO): Observable<ConfiguracaoFiscalDTO> {
    return this.http.put<ConfiguracaoFiscalDTO>(this.apiUrl, dto);
  }
}
