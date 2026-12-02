import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { PagamentoService } from './pagamento.service';
import { PagamentoRequestDTO, PagamentoResponseDTO } from '../models/plano';
import { pagina } from '../../../testing/pagina';

const mockPagamento: PagamentoResponseDTO = {
  id: 1,
  pacienteId: 10,
  pacienteNome: 'Ana Silva',
  planoId: 1,
  valor: 250,
  status: 'PENDENTE',
  dataPagamento: null,
  dataVencimento: '2026-05-10',
  periodoInicio: '2026-05-01',
  periodoFim: '2026-05-31'
};

describe('PagamentoService', () => {
  let service: PagamentoService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [PagamentoService]
    });
    service = TestBed.inject(PagamentoService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('listar', () => {
    it('should GET /api/pagamentos/paciente/:id', () => {
      service.listar(10).subscribe(p => expect(p).toEqual([mockPagamento]));
      const req = httpMock.expectOne('/api/pagamentos/paciente/10?page=0&size=2000&sort=dataVencimento,asc');
      expect(req.request.method).toBe('GET');
      req.flush(pagina([mockPagamento]));
    });
  });

  describe('criar', () => {
    it('should POST to /api/pagamentos with body', () => {
      const dto: PagamentoRequestDTO = {
        pacienteId: 10,
        planoId: 1,
        valor: 250,
        dataVencimento: '2026-05-10',
        periodoInicio: '2026-05-01'
      };
      service.criar(dto).subscribe(p => expect(p).toEqual(mockPagamento));
      const req = httpMock.expectOne('/api/pagamentos');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(dto);
      req.flush(mockPagamento);
    });
  });

  describe('pagar', () => {
    it('should PATCH /api/pagamentos/:id/pagar with dataPagamento and formaPagamento in the body', () => {
      const pagoPagamento = {
        ...mockPagamento, status: 'PAGO' as const, dataPagamento: '2026-05-05', formaPagamento: 'PIX' as const
      };
      service.pagar(1, '2026-05-05', 'PIX').subscribe(p => expect(p.formaPagamento).toBe('PIX'));
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos/1/pagar');
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ dataPagamento: '2026-05-05', formaPagamento: 'PIX' });
      expect(req.request.params.keys()).toEqual([]);
      req.flush(pagoPagamento);
    });

    it('should send formaPagamento as null when it is not informed', () => {
      service.pagar(1, '2026-05-05', null).subscribe();
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos/1/pagar');
      expect(req.request.body).toEqual({ dataPagamento: '2026-05-05', formaPagamento: null });
      req.flush({ ...mockPagamento, status: 'PAGO' as const, dataPagamento: '2026-05-05' });
    });
  });

  describe('ajustarPacote', () => {
    it('should PATCH the sessions and optional value of the charge', () => {
      service.ajustarPacote(7, { aulasPacote: 5, valor: 230 }).subscribe(p => expect(p.id).toBe(1));
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos/7/pacote');
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ aulasPacote: 5, valor: 230 });
      req.flush(mockPagamento);
    });
  });

  describe('excluir', () => {
    it('should DELETE /api/pagamentos/:id (issue #330)', () => {
      let concluido = false;
      service.excluir(7).subscribe(() => (concluido = true));
      const req = httpMock.expectOne('/api/pagamentos/7');
      expect(req.request.method).toBe('DELETE');
      req.flush(null, { status: 204, statusText: 'No Content' });
      expect(concluido).toBeTrue();
    });
  });

  describe('corrigir', () => {
    it('should PATCH the corrected value, the reduced package and the reason', () => {
      service.corrigir(34, { valor: 800, aulasPacote: 4, motivo: 'Importado com 5 aulas' }).subscribe(p => expect(p.id).toBe(1));
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos/34/correcao');
      expect(req.request.method).toBe('PATCH');
      expect(req.request.body).toEqual({ valor: 800, aulasPacote: 4, motivo: 'Importado com 5 aulas' });
      req.flush(mockPagamento);
    });
  });

  describe('listarCorrecoes', () => {
    it('should GET the correction history of the payment', () => {
      service.listarCorrecoes(34).subscribe(lista => expect(lista.length).toBe(0));
      const req = httpMock.expectOne('/api/pagamentos/34/correcoes');
      expect(req.request.method).toBe('GET');
      req.flush([]);
    });
  });

  describe('listarTodos', () => {
    const pagina = {
      content: [mockPagamento],
      page: { size: 10, number: 0, totalElements: 1, totalPages: 1 }
    };

    it('should GET /api/pagamentos with pagination and the default sort', () => {
      service.listarTodos().subscribe(p => expect(p).toEqual(pagina));
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos');
      expect(req.request.method).toBe('GET');
      expect(req.request.params.get('page')).toBe('0');
      expect(req.request.params.get('size')).toBe('10');
      expect(req.request.params.get('sort')).toBe('dataVencimento,asc');
      expect(req.request.params.has('status')).toBeFalse();
      expect(req.request.params.has('vencimentoDe')).toBeFalse();
      expect(req.request.params.has('vencimentoAte')).toBeFalse();
      expect(req.request.params.has('pacienteId')).toBeFalse();
      req.flush(pagina);
    });

    it('should repeat status and send every filled filter', () => {
      service.listarTodos(
        { status: ['PENDENTE', 'VENCIDO'], vencimentoDe: '2026-01-01', vencimentoAte: '2026-06-30', pacienteId: 10 },
        2,
        20,
        'paciente.nome,desc'
      ).subscribe();
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos');
      expect(req.request.params.getAll('status')).toEqual(['PENDENTE', 'VENCIDO']);
      expect(req.request.params.get('vencimentoDe')).toBe('2026-01-01');
      expect(req.request.params.get('vencimentoAte')).toBe('2026-06-30');
      expect(req.request.params.get('pacienteId')).toBe('10');
      expect(req.request.params.get('page')).toBe('2');
      expect(req.request.params.get('size')).toBe('20');
      expect(req.request.params.get('sort')).toBe('paciente.nome,desc');
      expect(req.request.urlWithParams).toContain('status=PENDENTE&status=VENCIDO');
      req.flush(pagina);
    });

    it('should send one sort param per criterion, in order', () => {
      service.listarTodos({}, 0, 10, ['status,desc', 'dataVencimento,asc']).subscribe();
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos');
      expect(req.request.params.getAll('sort')).toEqual(['status,desc', 'dataVencimento,asc']);
      req.flush(pagina);
    });

    it('should leave empty filters out of the query', () => {
      service.listarTodos({ status: [], vencimentoDe: '', vencimentoAte: '' }).subscribe();
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos');
      expect(req.request.params.keys().sort()).toEqual(['page', 'size', 'sort']);
      req.flush(pagina);
    });
  });

  describe('exportar', () => {
    it('should GET /api/pagamentos/xlsx as a blob response with the default sort and no pagination', () => {
      const blob = new Blob(['xlsx']);
      service.exportar().subscribe(resp => {
        expect(resp.body).toBe(blob);
        expect(resp.headers.get('Content-Disposition')).toContain('cobrancas-2026-10-12.xlsx');
      });
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos/xlsx');
      expect(req.request.method).toBe('GET');
      expect(req.request.responseType).toBe('blob');
      expect(req.request.params.keys()).toEqual(['sort']);
      expect(req.request.params.get('sort')).toBe('dataVencimento,asc');
      req.flush(blob, { headers: { 'Content-Disposition': 'attachment; filename="cobrancas-2026-10-12.xlsx"' } });
    });

    it('should send the same filters and sort criteria as the listing', () => {
      service.exportar(
        { status: ['PENDENTE'], vencimentoDe: '2026-10-12', vencimentoAte: '2026-10-19', pacienteId: 10 },
        ['status,desc', 'dataVencimento,asc']
      ).subscribe();
      const req = httpMock.expectOne(r => r.url === '/api/pagamentos/xlsx');
      expect(req.request.params.getAll('status')).toEqual(['PENDENTE']);
      expect(req.request.params.get('vencimentoDe')).toBe('2026-10-12');
      expect(req.request.params.get('vencimentoAte')).toBe('2026-10-19');
      expect(req.request.params.get('pacienteId')).toBe('10');
      expect(req.request.params.getAll('sort')).toEqual(['status,desc', 'dataVencimento,asc']);
      expect(req.request.params.has('page')).toBeFalse();
      expect(req.request.params.has('size')).toBeFalse();
      req.flush(new Blob());
    });
  });

  describe('cobranças', () => {
    const contato = {
      id: 5,
      pagamentoId: 1,
      dataContato: '2026-05-12',
      observacao: 'Ligação: prometeu pagar na sexta.',
      registradoPor: 'admin@carlesso.com',
      registradoEm: '2026-05-12T14:03:00'
    };

    it('should GET /api/pagamentos/:id/cobrancas', () => {
      service.listarCobrancas(1).subscribe(c => expect(c).toEqual([contato]));
      const req = httpMock.expectOne('/api/pagamentos/1/cobrancas');
      expect(req.request.method).toBe('GET');
      req.flush([contato]);
    });

    it('should POST /api/pagamentos/:id/cobrancas with body', () => {
      const dto = { dataContato: '2026-05-12', observacao: 'Ligação: prometeu pagar na sexta.' };
      service.registrarCobranca(1, dto).subscribe(c => expect(c).toEqual(contato));
      const req = httpMock.expectOne('/api/pagamentos/1/cobrancas');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual(dto);
      req.flush(contato, { status: 201, statusText: 'Created' });
    });
  });
});
