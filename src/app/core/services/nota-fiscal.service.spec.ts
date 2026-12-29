import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CONFIGURACAO_FISCAL, DADOS_NOTA } from '../../../testing/nota-fiscal';
import { ConfiguracaoFiscalService } from './configuracao-fiscal.service';
import { NotaFiscalService } from './nota-fiscal.service';

describe('NotaFiscalService', () => {
  const url = '/api/api/nfse/pagamentos';
  const emissao = { numeroNota: '10', dataEmissao: '2026-04-11', linkArquivo: null, observacoes: null, version: 1 };
  let service: NotaFiscalService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(NotaFiscalService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function esperar(method: string, caminho: string, body: unknown = null): void {
    const req = http.expectOne(r => r.method === method && r.urlWithParams === caminho);
    expect(req.request.body).toEqual(body);
    req.flush(null);
  }

  it('should call each route of the API with its verb and body', () => {
    service.listar('04/2026').subscribe();
    esperar('GET', `${url}?mesPagamento=04/2026`);
    service.buscar(7).subscribe();
    esperar('GET', `${url}/7`);
    service.salvarRascunho(7, { dados: DADOS_NOTA, version: null }).subscribe();
    esperar('PUT', `${url}/7/rascunho`, { dados: DADOS_NOTA, version: null });
    service.descartarRascunho(7, 0).subscribe();
    esperar('DELETE', `${url}/7/rascunho?version=0`);
    service.emitir(7, { ...emissao, dados: DADOS_NOTA }).subscribe();
    esperar('POST', `${url}/7/emitir`, { ...emissao, dados: DADOS_NOTA });
    service.corrigirEmissao(7, emissao).subscribe();
    esperar('PUT', `${url}/7/emissao`, emissao);
  });

  it('should read and replace the fiscal configuration, with null for 204', () => {
    const configuracao = TestBed.inject(ConfiguracaoFiscalService);
    let lida: unknown = 'nada';
    configuracao.buscar().subscribe(c => (lida = c));
    http.expectOne('/api/api/configuracao-fiscal').flush(null, { status: 204, statusText: 'No Content' });
    expect(lida).toBeNull();

    configuracao.salvar(CONFIGURACAO_FISCAL).subscribe();
    esperar('PUT', '/api/api/configuracao-fiscal', CONFIGURACAO_FISCAL);
  });
});
