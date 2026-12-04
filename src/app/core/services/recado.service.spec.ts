import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TRATA_403_LOCALMENTE } from '../interceptors/forbidden.interceptor';
import { RecadoResponseDTO } from '../models/recado';
import { RecadoService } from './recado.service';

describe('RecadoService', () => {
  let service: RecadoService;
  let httpMock: HttpTestingController;

  const recado: RecadoResponseDTO = {
    id: 1,
    texto: 'Gabi retorna 09/12',
    profissionalId: null,
    profissionalNome: null,
    pacienteId: null,
    pacienteNome: null,
    dataLembrete: '2026-12-09',
    resolvido: false,
    resolvidoPor: null,
    resolvidoEm: null,
    criadoPor: 'recepcao@x.com',
    dataCriacao: '2026-12-04T10:00:00'
  };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(RecadoService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should GET /api/recados without params by default, handling 403 locally', () => {
    service.listar().subscribe(recados => expect(recados).toEqual([recado]));
    const req = httpMock.expectOne('/api/recados');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys()).toEqual([]);
    expect(req.request.context.get(TRATA_403_LOCALMENTE)).toBeTrue();
    req.flush([recado]);
  });

  it('should send situacao, data and pacienteId only when given', () => {
    service.listar({ situacao: 'RESOLVIDO', data: '2026-12-09', pacienteId: 7 }).subscribe();
    httpMock.expectOne('/api/recados?situacao=RESOLVIDO&data=2026-12-09&pacienteId=7').flush([]);

    service.listar({ data: null, pacienteId: null }).subscribe();
    httpMock.expectOne('/api/recados').flush([]);
  });

  it('should POST and PUT the whole body', () => {
    const dto = { texto: 'Vagner 04/12 não vem', profissionalId: 2, pacienteId: null, dataLembrete: null };
    service.criar(dto).subscribe();
    const post = httpMock.expectOne('/api/recados');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(dto);
    post.flush(recado);

    service.atualizar(1, dto).subscribe();
    const put = httpMock.expectOne('/api/recados/1');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual(dto);
    put.flush(recado);
  });

  it('should PATCH resolver and reabrir, and DELETE', () => {
    service.resolver(1).subscribe();
    const resolver = httpMock.expectOne('/api/recados/1/resolver');
    expect(resolver.request.method).toBe('PATCH');
    resolver.flush({ ...recado, resolvido: true });

    service.reabrir(1).subscribe();
    const reabrir = httpMock.expectOne('/api/recados/1/reabrir');
    expect(reabrir.request.method).toBe('PATCH');
    reabrir.flush(recado);

    service.excluir(1).subscribe();
    const excluir = httpMock.expectOne('/api/recados/1');
    expect(excluir.request.method).toBe('DELETE');
    excluir.flush(null);
  });
});
