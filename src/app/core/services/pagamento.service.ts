import { Injectable } from '@angular/core';
import { HttpClient, HttpParams, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Page } from '../models/common';
import {
  ContatoCobrancaDTO,
  ContatoCobrancaRequestDTO,
  PagamentoFiltro
} from '../models/inadimplencia';
import {
  FormaPagamento,
  PagamentoCorrecaoDTO,
  PagamentoCorrecaoRequestDTO,
  PagamentoPacoteRequestDTO,
  PagamentoRequestDTO,
  PagamentoResponseDTO
} from '../models/plano';
import { buscarTodasAsPaginas, paramsPaginaHistorico } from '../models/paginacao';

@Injectable({ providedIn: 'root' })
export class PagamentoService {
  private readonly apiUrl = '/api';

  constructor(private http: HttpClient) {}

  // Sem paginação a API devolvia na ordem de cadastro; o vencimento crescente mantém
  // essa leitura, já que o padrão da API paginada é do mais recente para o mais antigo.
  listar(pacienteId: number): Observable<PagamentoResponseDTO[]> {
    return buscarTodasAsPaginas(pagina =>
      this.http.get<Page<PagamentoResponseDTO>>(`${this.apiUrl}/pagamentos/paciente/${pacienteId}`, {
        params: paramsPaginaHistorico(pagina, 'dataVencimento,asc')
      })
    );
  }

  buscar(pagamentoId: number): Observable<PagamentoResponseDTO> {
    return this.http.get<PagamentoResponseDTO>(`${this.apiUrl}/pagamentos/${pagamentoId}`);
  }

  criar(dto: PagamentoRequestDTO): Observable<PagamentoResponseDTO> {
    return this.http.post<PagamentoResponseDTO>(`${this.apiUrl}/pagamentos`, dto);
  }

  // A API lê a data só do corpo; na query string ela é ignorada e o pagamento fica
  // gravado com a data do dia da confirmação. A forma de pagamento (#132), opcional, vai no mesmo corpo.
  pagar(
    pagamentoId: number,
    dataPagamento: string,
    formaPagamento: FormaPagamento | null
  ): Observable<PagamentoResponseDTO> {
    return this.http.patch<PagamentoResponseDTO>(`${this.apiUrl}/pagamentos/${pagamentoId}/pagar`, {
      dataPagamento,
      formaPagamento
    });
  }

  /**
   * Ajusta as sessões de uma cobrança `PENDENTE` ou `VENCIDO` (issue #320,
   * carlessopilatesapi#262). A API recusa com `409` a cobrança já paga e com
   * `422` a que não é a mais recente do plano, sempre com o motivo em `detail`.
   */
  ajustarPacote(pagamentoId: number, dto: PagamentoPacoteRequestDTO): Observable<PagamentoResponseDTO> {
    return this.http.patch<PagamentoResponseDTO>(`${this.apiUrl}/pagamentos/${pagamentoId}/pacote`, dto);
  }

  /**
   * Apaga uma cobrança `PENDENTE` ou `VENCIDO` de pacote, junto com os contatos
   * de cobrança dela (issue #330, carlessopilatesapi#272). A API responde `409`
   * ao pagamento pago ou com aula vinculada, `422` ao complemento e `404` ao que
   * já não existe, sempre com o motivo no corpo do erro.
   */
  excluir(pagamentoId: number): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}/pagamentos/${pagamentoId}`);
  }

  /**
   * Corrige valor e, opcionalmente, reduz o pacote de um pagamento já `PAGO`
   * (issue #322, carlessopilatesapi#267, só `ADMIN`). A API recusa com `409` a
   * redução que apagaria aula realizada, de feriado, com sessão ou convertida, e
   * com `422` o pagamento não pago, o complemento ou a redução fora da cobrança
   * mais recente do plano — sempre com o motivo no corpo do erro.
   */
  corrigir(pagamentoId: number, dto: PagamentoCorrecaoRequestDTO): Observable<PagamentoResponseDTO> {
    return this.http.patch<PagamentoResponseDTO>(`${this.apiUrl}/pagamentos/${pagamentoId}/correcao`, dto);
  }

  /** Histórico de correções do pagamento, da mais recente para a mais antiga (só `ADMIN`). */
  listarCorrecoes(pagamentoId: number): Observable<PagamentoCorrecaoDTO[]> {
    return this.http.get<PagamentoCorrecaoDTO[]>(`${this.apiUrl}/pagamentos/${pagamentoId}/correcoes`);
  }

  /**
   * Listagem global paginada (issue #127, só `ADMIN`). Os filtros vazios ficam
   * fora da query: sem `status` a API devolve todos os status, e o `400` de
   * faixa invertida é evitado pela tela antes de chegar aqui. `status` vai
   * repetido, um parâmetro por valor, como o `@RequestParam List` espera.
   *
   * `sort` segue o `Pageable` do Spring (`campo,direcao`), um parâmetro por
   * critério; a API aceita `dataVencimento`, `valor`, `status` e `paciente.nome`.
   */
  listarTodos(
    filtro: PagamentoFiltro = {},
    page = 0,
    size = 10,
    sort: string | readonly string[] = 'dataVencimento,asc'
  ): Observable<Page<PagamentoResponseDTO>> {
    const params = this.paramsDoFiltro(filtro, sort).set('page', page).set('size', size);
    return this.http.get<Page<PagamentoResponseDTO>>(`${this.apiUrl}/pagamentos`, { params });
  }

  /**
   * Exporta em XLSX (carlessopilatesapi#232, só `ADMIN`) as mesmas linhas da
   * listagem global com o mesmo filtro e a mesma ordenação, sem paginação. Acima
   * de 5000 pagamentos a API recusa com `400` (o `detail` pede para restringir
   * os filtros); o corpo desse erro chega como `Blob`.
   */
  exportar(
    filtro: PagamentoFiltro = {},
    sort: string | readonly string[] = 'dataVencimento,asc'
  ): Observable<HttpResponse<Blob>> {
    return this.http.get(`${this.apiUrl}/pagamentos/xlsx`, {
      params: this.paramsDoFiltro(filtro, sort),
      observe: 'response',
      responseType: 'blob'
    });
  }

  private paramsDoFiltro(filtro: PagamentoFiltro, sort: string | readonly string[]): HttpParams {
    let params = new HttpParams();
    for (const criterio of typeof sort === 'string' ? [sort] : sort) {
      params = params.append('sort', criterio);
    }
    for (const status of filtro.status ?? []) {
      params = params.append('status', status);
    }
    if (filtro.vencimentoDe) params = params.set('vencimentoDe', filtro.vencimentoDe);
    if (filtro.vencimentoAte) params = params.set('vencimentoAte', filtro.vencimentoAte);
    if (filtro.pacienteId != null) params = params.set('pacienteId', filtro.pacienteId);
    return params;
  }

  /** Contatos de cobrança do pagamento, do mais recente para o mais antigo. */
  listarCobrancas(pagamentoId: number): Observable<ContatoCobrancaDTO[]> {
    return this.http.get<ContatoCobrancaDTO[]>(`${this.apiUrl}/pagamentos/${pagamentoId}/cobrancas`);
  }

  /** Registra um contato de cobrança; a API recusa com `422` pagamento já `PAGO`. */
  registrarCobranca(pagamentoId: number, dto: ContatoCobrancaRequestDTO): Observable<ContatoCobrancaDTO> {
    return this.http.post<ContatoCobrancaDTO>(`${this.apiUrl}/pagamentos/${pagamentoId}/cobrancas`, dto);
  }
}
