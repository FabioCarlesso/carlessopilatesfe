import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { Subject, of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { ProfissionalListComponent } from './profissional-list.component';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { ProfissionalPage, ProfissionalResponseDTO } from '../../../core/models/profissional';
import { problemasNaTabela } from '../../../../testing/tabela';

const mockProfissional: ProfissionalResponseDTO = {
  version: 0,
  id: 1,
  nome: 'Paula Mendes',
  email: 'paula@carlessopilates.com',
  cpf: '123.456.111-00',
  telefone: '(11) 98888-1111',
  numeroRegistro: null,
  tipoContrato: 'PJ',
  percentualPagamentoAula: 45,
  dataInicio: '2024-01-15',
  ativo: true
};

const mockPage: ProfissionalPage = {
  content: [mockProfissional],
  page: { totalElements: 1, totalPages: 2, size: 10, number: 0 }
};

const defaultFiltro = { nome: '', email: '', ativo: true };

describe('ProfissionalListComponent', () => {
  let component: ProfissionalListComponent;
  let fixture: ComponentFixture<ProfissionalListComponent>;
  let serviceSpy: jasmine.SpyObj<ProfissionalService>;

  beforeEach(async () => {
    serviceSpy = jasmine.createSpyObj('ProfissionalService', ['listar', 'inativar']);
    serviceSpy.listar.and.returnValue(of(mockPage));

    await TestBed.configureTestingModule({
      imports: [ProfissionalListComponent, RouterTestingModule],
      providers: [{ provide: ProfissionalService, useValue: serviceSpy }]
    }).compileComponents();

    fixture = TestBed.createComponent(ProfissionalListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(ProfissionalListComponent)).toBeTrue();
  });

  it('should mark for check after loading the list', () => {
    const cdr = (component as unknown as { cdr: { markForCheck: () => void } }).cdr;
    const markForCheckSpy = spyOn(cdr, 'markForCheck');
    component.carregar();
    expect(markForCheckSpy).toHaveBeenCalled();
  });

  it('should track table rows by id', () => {
    expect(component.trackByProfissional(0, mockProfissional)).toBe(mockProfissional.id);
  });

  it('should wrap the table in a scroll container to keep overflow inside the card', () => {
    const table: HTMLTableElement = fixture.nativeElement.querySelector('table.table');
    expect(table).toBeTruthy();
    expect(table.parentElement?.classList.contains('table-wrap')).toBeTrue();
  });

  it('should keep the row actions inside the table cell (issue #327)', () => {
    expect(fixture.nativeElement.querySelectorAll('tbody .acoes').length).toBeGreaterThan(0);
    expect(problemasNaTabela(fixture.nativeElement)).toEqual([]);
  });

  it('should load profissionais on init', () => {
    expect(serviceSpy.listar).toHaveBeenCalledWith(0, 10, defaultFiltro, 'nome,asc');
    expect(component.profissionais).toEqual([mockProfissional]);
    expect(component.totalElements).toBe(1);
    expect(component.totalPages).toBe(2);
    expect(component.currentPage).toBe(0);
    expect(component.pageSize).toBe(10);
    expect(component.visiblePages).toEqual([0, 1]);
  });

  it('should sync totalElements with API metadata', () => {
    const response: ProfissionalPage = {
      content: [mockProfissional],
      page: { totalElements: 41, totalPages: 3, size: 20, number: 2 }
    };

    serviceSpy.listar.and.returnValue(of(response));
    component.carregar();

    expect(component.totalElements).toBe(41);
  });

  it('should reset to first page and reload when page size changes', () => {
    serviceSpy.listar.calls.reset();
    serviceSpy.listar.and.returnValue(of({
      content: [mockProfissional],
      page: { totalElements: 1, totalPages: 1, size: 20, number: 0 }
    }));
    component.currentPage = 2;

    component.alterarTamanhoPagina(20);

    expect(component.pageSize).toBe(20);
    expect(component.currentPage).toBe(0);
    expect(serviceSpy.listar).toHaveBeenCalledWith(0, 20, defaultFiltro, 'nome,asc');
  });

  it('should ignore unsupported or unchanged page size', () => {
    serviceSpy.listar.calls.reset();

    component.alterarTamanhoPagina(10);
    component.alterarTamanhoPagina(15);

    expect(component.pageSize).toBe(10);
    expect(serviceSpy.listar).not.toHaveBeenCalled();
  });

  it('should render the pagination summary with total and page-size selector', () => {
    const summary = fixture.nativeElement.querySelector('app-pagination-summary');
    expect(summary).withContext('pagination summary must be present').toBeTruthy();

    const text = fixture.nativeElement.querySelector('.pagination-summary span');
    expect(text.textContent?.trim()).toBe('Exibindo 1-1 de 1 profissionais');

    const select = fixture.nativeElement.querySelector('.pagination-summary select') as HTMLSelectElement;
    expect(select).withContext('page size select must be present').toBeTruthy();
    expect(select.value).toBe('10');
  });

  it('should sync currentPage and pageSize with API metadata', () => {
    const response: ProfissionalPage = {
      content: [mockProfissional],
      page: { totalElements: 41, totalPages: 3, size: 20, number: 2 }
    };

    serviceSpy.listar.calls.reset();
    serviceSpy.listar.and.returnValue(of(response));

    component.currentPage = 1;
    component.pageSize = 10;
    component.carregar();

    expect(serviceSpy.listar).toHaveBeenCalledWith(1, 10, defaultFiltro, 'nome,asc');
    expect(component.currentPage).toBe(2);
    expect(component.pageSize).toBe(20);
    expect(component.totalPages).toBe(3);
    expect(component.visiblePages).toEqual([0, 1, 2]);
  });

  it('should ignore unsupported page sizes returned by the API', () => {
    serviceSpy.listar.and.returnValue(of({
      content: [mockProfissional],
      page: { totalElements: 1, totalPages: 1, size: 17, number: 0 }
    }));
    component.pageSize = 10;

    component.carregar();

    expect(component.pageSize).toBe(10);
    expect(component.pageSizeOptions).toContain(component.pageSize);
  });

  it('should keep currentPage and pageSize when API omits pagination metadata', () => {
    const response = {
      content: [mockProfissional],
      page: { totalElements: 41, totalPages: 3 }
    } as ProfissionalPage;

    serviceSpy.listar.calls.reset();
    serviceSpy.listar.and.returnValue(of(response));

    component.currentPage = 1;
    component.pageSize = 20;
    component.carregar();

    expect(component.currentPage).toBe(1);
    expect(component.pageSize).toBe(20);
    expect(component.totalPages).toBe(3);
  });

  it('should set erro when listar fails', () => {
    serviceSpy.listar.and.returnValue(throwError(() => new Error('fail')));
    component.carregar();
    expect(component.erro).toBe('Erro ao carregar profissionais.');
  });

  it('should send trimmed filter params built from the UI state', () => {
    serviceSpy.listar.calls.reset();
    component.filtro = {
      nome: '  Paula  ',
      email: '  paula@carlessopilates.com  ',
      tipoContrato: 'PJ',
      percentualPagamentoAula: 45,
      status: 'inativos'
    };

    component.buscar();

    expect(component.currentPage).toBe(0);
    expect(serviceSpy.listar).toHaveBeenCalledWith(0, 10, {
      nome: 'Paula',
      email: 'paula@carlessopilates.com',
      tipoContrato: 'PJ',
      percentualPagamentoAula: 45,
      ativo: false
    }, 'nome,asc');
  });

  it('should omit contrato and percentual when not informed and ativo when status is todos', () => {
    serviceSpy.listar.calls.reset();
    component.filtro = {
      nome: '',
      email: '',
      tipoContrato: '',
      percentualPagamentoAula: null,
      status: 'todos'
    };

    component.buscar();

    expect(serviceSpy.listar).toHaveBeenCalledWith(0, 10, { nome: '', email: '' }, 'nome,asc');
  });

  it('should reset to first page when buscar is called', () => {
    component.currentPage = 4;
    component.buscar();
    expect(component.currentPage).toBe(0);
  });

  it('should reset filters to defaults and reload when limparFiltros is called', () => {
    serviceSpy.listar.calls.reset();
    component.filtro = {
      nome: 'Paula',
      email: 'paula@carlessopilates.com',
      tipoContrato: 'CLT',
      percentualPagamentoAula: 30,
      status: 'inativos'
    };
    component.currentPage = 3;

    component.limparFiltros();

    expect(component.filtro).toEqual({
      nome: '',
      email: '',
      tipoContrato: '',
      percentualPagamentoAula: null,
      status: 'ativos'
    });
    expect(component.currentPage).toBe(0);
    expect(serviceSpy.listar).toHaveBeenCalledWith(0, 10, defaultFiltro, 'nome,asc');
  });

  it('should set confirmarInativarId when confirmarInativar is called', () => {
    component.confirmarInativar(1);
    expect(component.confirmarInativarId).toBe(1);
  });

  it('should clear confirmarInativarId when cancelarInativar is called', () => {
    component.confirmarInativarId = 1;
    component.cancelarInativar();
    expect(component.confirmarInativarId).toBeNull();
  });

  it('should call inativar and reload list on success', () => {
    serviceSpy.inativar.and.returnValue(of(undefined));
    component.confirmarInativarId = 1;
    component.inativar();
    expect(serviceSpy.inativar).toHaveBeenCalledWith(1);
    expect(serviceSpy.listar).toHaveBeenCalledTimes(2);
  });

  it('should go back one page and reload when current page becomes out of range', () => {
    const currentPageResponse: ProfissionalPage = {
      content: [mockProfissional],
      page: { totalElements: 151, totalPages: 16, size: 10, number: 15 }
    };
    const afterInactivationResponse: ProfissionalPage = {
      content: [],
      page: { totalElements: 150, totalPages: 15, size: 10, number: 15 }
    };
    const previousPageResponse: ProfissionalPage = {
      content: [mockProfissional],
      page: { totalElements: 150, totalPages: 15, size: 10, number: 14 }
    };

    serviceSpy.listar.calls.reset();
    serviceSpy.listar.and.returnValues(
      of(currentPageResponse),
      of(afterInactivationResponse),
      of(previousPageResponse)
    );
    serviceSpy.inativar.and.returnValue(of(undefined));

    component.currentPage = 15;
    component.carregar();
    component.confirmarInativarId = 1;
    component.inativar();

    expect(component.currentPage).toBe(14);
    expect(serviceSpy.listar).toHaveBeenCalledTimes(3);
    expect(serviceSpy.listar).toHaveBeenCalledWith(15, 10, defaultFiltro, 'nome,asc');
    expect(serviceSpy.listar).toHaveBeenCalledWith(14, 10, defaultFiltro, 'nome,asc');
    expect(component.profissionais).toEqual([mockProfissional]);
    expect(component.visiblePages.length).toBeGreaterThan(0);
    expect(component.loading).toBeFalse();
  });

  it('should not backtrack and show empty list when totalPages is 0', () => {
    const emptyResponse: ProfissionalPage = {
      content: [],
      page: { totalElements: 0, totalPages: 0, size: 10, number: 0 }
    };

    serviceSpy.listar.calls.reset();
    serviceSpy.listar.and.returnValue(of(emptyResponse));

    component.currentPage = 0;
    component.carregar();

    expect(serviceSpy.listar).toHaveBeenCalledTimes(1);
    expect(component.profissionais).toEqual([]);
    expect(component.totalPages).toBe(0);
    expect(component.loading).toBeFalse();
  });

  it('should stop backtracking after 3 retries to prevent infinite recursion', () => {
    const responses: ProfissionalPage[] = [
      { content: [], page: { totalElements: 40, totalPages: 4, size: 10, number: 10 } },
      { content: [], page: { totalElements: 30, totalPages: 3, size: 10, number: 3 } },
      { content: [], page: { totalElements: 20, totalPages: 2, size: 10, number: 2 } },
      { content: [mockProfissional], page: { totalElements: 10, totalPages: 1, size: 10, number: 1 } },
    ];

    serviceSpy.listar.calls.reset();
    serviceSpy.listar.and.returnValues(...responses.map(r => of(r)));

    component.currentPage = 10;
    component.carregar();

    expect(serviceSpy.listar).toHaveBeenCalledTimes(4);
    expect(component.loading).toBeFalse();
    expect(component.profissionais).toEqual([mockProfissional]);
  });

  it('should set erro when inativar fails', () => {
    serviceSpy.inativar.and.returnValue(throwError(() => new Error('fail')));
    component.confirmarInativarId = 1;
    component.inativar();
    expect(component.erro).toBe('Erro ao inativar profissional.');
  });

  it('should change currentPage and reload when pagina is called with a valid page', () => {
    serviceSpy.listar.and.returnValue(of({
      content: [mockProfissional],
      page: { totalElements: 21, totalPages: 3, size: 10, number: 1 }
    }));

    component.totalPages = 3;
    component.pagina(1);

    expect(component.currentPage).toBe(1);
    expect(serviceSpy.listar).toHaveBeenCalledWith(1, 10, defaultFiltro, 'nome,asc');
  });

  it('should ignore invalid or current page when pagina is called', () => {
    serviceSpy.listar.calls.reset();
    component.totalPages = 3;
    component.currentPage = 1;

    component.pagina(-1);
    component.pagina(1);
    component.pagina(3);

    expect(component.currentPage).toBe(1);
    expect(serviceSpy.listar).not.toHaveBeenCalled();
  });

  it('should return all page indices when total pages fit in visible window', () => {
    component.totalPages = 3;

    expect(component.pages()).toEqual([0, 1, 2]);
  });

  it('should return a sliding window of up to five page indices', () => {
    component.totalPages = 10;

    component.currentPage = 0;
    expect(component.pages()).toEqual([0, 1, 2, 3, 4]);

    component.currentPage = 4;
    expect(component.pages()).toEqual([2, 3, 4, 5, 6]);

    component.currentPage = 9;
    expect(component.pages()).toEqual([5, 6, 7, 8, 9]);
  });

  it('should return empty page indices when there are no pages', () => {
    component.totalPages = 0;

    expect(component.pages()).toEqual([]);
  });

  it('should render only visible page buttons in the DOM', () => {
    component.totalPages = 500;
    component.currentPage = 250;
    component.visiblePages = component.pages();

    (component as unknown as { cdr: ChangeDetectorRef }).cdr.markForCheck();
    fixture.detectChanges();

    const buttons = fixture.nativeElement.querySelectorAll('.pagination .page-number');
    expect(buttons.length).toBe(5);
  });

  it('should not fire a second inativar request while the action is in progress', () => {
    const pending = new Subject<void>();
    serviceSpy.inativar.and.returnValue(pending.asObservable());

    component.confirmarInativarId = 1;
    component.inativar();
    component.inativar();

    expect(serviceSpy.inativar).toHaveBeenCalledTimes(1);
    expect(component.acaoEmAndamento).toBeTrue();

    pending.next();
    pending.complete();

    expect(component.acaoEmAndamento).toBeFalse();
    expect(component.confirmarInativarId).toBeNull();
  });

  it('should start with the filters panel collapsed (issue #163)', () => {
    expect(component.filtrosAbertos).toBeFalse();
  });

  it('should toggle the filters panel open and closed', () => {
    component.alternarFiltros();
    expect(component.filtrosAbertos).toBeTrue();
    component.alternarFiltros();
    expect(component.filtrosAbertos).toBeFalse();
  });

  it('should collapse the filters panel when buscar is called', () => {
    component.filtrosAbertos = true;
    component.buscar();
    expect(component.filtrosAbertos).toBeFalse();
  });

  it('should count active filters ignoring the default status', () => {
    expect(component.filtrosAtivos()).toBe(0);

    component.filtro = { nome: 'Paula', email: '', tipoContrato: '', percentualPagamentoAula: null, status: 'ativos' };
    expect(component.filtrosAtivos()).toBe(1);

    component.filtro = { nome: ' Paula ', email: 'a@b.com', tipoContrato: 'PJ', percentualPagamentoAula: 45, status: 'inativos' };
    expect(component.filtrosAtivos()).toBe(5);
  });

  it('should render the filters toggle bound to the panel with aria attributes', () => {
    const toggle = fixture.nativeElement.querySelector('.filtros-toggle') as HTMLButtonElement;
    const form = fixture.nativeElement.querySelector('form.filters') as HTMLFormElement;

    expect(toggle).withContext('filters toggle button must be present').toBeTruthy();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe('filtros-profissionais');
    // O botão não deve ter aria-label próprio: ele sobrescreveria o nome
    // acessível e esconderia a contagem do badge dos leitores de tela (issue #163).
    expect(toggle.hasAttribute('aria-label')).toBeFalse();
    expect(form.id).toBe('filtros-profissionais');
    expect(form.classList).toContain('filtros-recolhidos');
  });

  // Os selects dos filtros não usavam `.form-control`: exibiam a seta nativa do
  // sistema e o SCSS local redeclarava o campo com a shorthand `background`,
  // que apagaria a seta global (issue #200).
  it('should style the filter selects with the global form-control chevron (issue #200)', () => {
    document.body.appendChild(fixture.nativeElement);

    try {
      const selects = (fixture.nativeElement as HTMLElement)
        .querySelectorAll('form.filters select') as NodeListOf<HTMLSelectElement>;

      expect(selects.length).toBe(2);
      selects.forEach(select => {
        const estilo = getComputedStyle(select);

        expect(select.classList).toContain('form-control');
        expect(estilo.appearance).toBe('none');
        expect(estilo.backgroundImage).not.toBe('none');
        expect(estilo.backgroundSize).toBe('12px 8px');
      });
    } finally {
      document.body.removeChild(fixture.nativeElement);
    }
  });

  it('should reflect the open state and active-filter badge in the template', () => {
    component.filtro = { nome: 'Paula', email: 'a@b.com', tipoContrato: '', percentualPagamentoAula: null, status: 'ativos' };
    component.alternarFiltros();
    (component as unknown as { cdr: ChangeDetectorRef }).cdr.markForCheck();
    fixture.detectChanges();

    const toggle = fixture.nativeElement.querySelector('.filtros-toggle') as HTMLButtonElement;
    const badge = fixture.nativeElement.querySelector('.filtros-badge') as HTMLElement;
    const form = fixture.nativeElement.querySelector('form.filters') as HTMLFormElement;

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(form.classList).not.toContain('filtros-recolhidos');
    expect(badge).withContext('badge must show the active-filter count').toBeTruthy();
    expect(badge.textContent?.trim()).toBe('2');
    // A contagem fica no nome acessível do botão via aria-label do badge (issue #163).
    expect(badge.getAttribute('aria-label')).toBe('2 filtros ativos');
  });

  it('should start ordered by nome asc (issue #151)', () => {
    expect(component.ordenacao).toEqual({ campo: 'nome', direcao: 'asc' });
  });

  it('should sort ascending by a new column, resetting to page 0 and keeping the filter', () => {
    serviceSpy.listar.calls.reset();
    component.currentPage = 3;

    component.ordenar('percentualPagamentoAula');

    expect(component.ordenacao).toEqual({ campo: 'percentualPagamentoAula', direcao: 'asc' });
    expect(component.currentPage).toBe(0);
    expect(serviceSpy.listar).toHaveBeenCalledWith(0, 10, defaultFiltro, 'percentualPagamentoAula,asc');
  });

  it('should toggle asc → desc → back to default (nome asc) on repeated clicks', () => {
    component.ordenar('email');
    expect(component.ordenacao).toEqual({ campo: 'email', direcao: 'asc' });

    component.ordenar('email');
    expect(component.ordenacao).toEqual({ campo: 'email', direcao: 'desc' });

    component.ordenar('email');
    expect(component.ordenacao).toEqual({ campo: 'nome', direcao: 'asc' });
  });

  it('should reset ordering to default (nome asc) when buscar is called', () => {
    component.ordenar('percentualPagamentoAula');
    component.ordenar('percentualPagamentoAula');
    expect(component.ordenacao).toEqual({ campo: 'percentualPagamentoAula', direcao: 'desc' });

    serviceSpy.listar.calls.reset();
    component.buscar();

    expect(component.ordenacao).toEqual({ campo: 'nome', direcao: 'asc' });
    expect(serviceSpy.listar.calls.mostRecent().args[3]).toBe('nome,asc');
  });

  it('should reset ordering to default when limparFiltros is called', () => {
    component.ordenar('email');
    expect(component.ordenacao).toEqual({ campo: 'email', direcao: 'asc' });

    component.limparFiltros();

    expect(component.ordenacao).toEqual({ campo: 'nome', direcao: 'asc' });
  });

  it('should render sortable headers with aria-sort reflecting the active column', () => {
    const headers = fixture.nativeElement.querySelectorAll('th[app-sortable]') as NodeListOf<HTMLTableCellElement>;
    // Nome, E-mail, Contrato e % por Aula são ordenáveis.
    expect(headers.length).toBe(4);
    expect(headers[0].getAttribute('aria-sort')).toBe('ascending');

    component.ordenar('tipoContrato');
    (component as unknown as { cdr: ChangeDetectorRef }).cdr.markForCheck();
    fixture.detectChanges();

    expect(headers[0].getAttribute('aria-sort')).toBe('none');
    expect(headers[2].getAttribute('aria-sort')).toBe('ascending');
  });


  describe('estado vazio (issue #146)', () => {
    const vazio = { content: [], page: { totalElements: 0, totalPages: 0, size: 10, number: 0 } };

    function el(): HTMLElement {
      return fixture.nativeElement as HTMLElement;
    }

    it('should offer the create CTA when there is no record and no filter', () => {
      serviceSpy.listar.and.returnValue(of(vazio));
      component.carregar();
      fixture.detectChanges();

      expect(el().querySelector('.empty-state__mensagem')?.textContent?.trim())
        .toBe('Nenhum profissional ativo cadastrado.');
      const cta = el().querySelector('.empty-state__acoes a') as HTMLAnchorElement;
      expect(cta.textContent?.trim()).toBe('+ Novo Profissional');
      expect(cta.getAttribute('href')).toBe('/profissionais/novo');
      expect(el().querySelector('.empty-state--filtrado')).toBeNull();
    });

    it('should offer to clear the filters when the applied filter returns nothing', () => {
      serviceSpy.listar.and.returnValue(of(vazio));
      component.filtro.nome = 'Zé';
      component.buscar();
      fixture.detectChanges();

      expect(el().querySelector('.empty-state--filtrado')).not.toBeNull();
      expect(el().querySelector('.empty-state__mensagem')?.textContent?.trim())
        .toBe('Nenhum resultado para os filtros aplicados.');
      expect(el().querySelector('.empty-state__acoes a')).toBeNull();

      serviceSpy.listar.calls.reset();
      const limpar = el().querySelector('.empty-state__acoes button') as HTMLButtonElement;
      expect(limpar.textContent?.trim()).toBe('Limpar filtros');
      limpar.click();
      fixture.detectChanges();

      expect(component.filtro.nome).toBe('');
      expect(serviceSpy.listar).toHaveBeenCalledTimes(1);
      expect(component.buscaFiltrada).toBeFalse();
      expect(el().querySelector('.empty-state--filtrado')).toBeNull();
    });

    it('should describe the search that produced the list, not unsubmitted input', () => {
      serviceSpy.listar.and.returnValue(of(vazio));
      component.carregar();
      component.filtro.nome = 'Zé';
      fixture.detectChanges();

      expect(el().querySelector('.empty-state--filtrado')).toBeNull();
    });
  });

  describe('pendência do CREFITO (issue #308)', () => {
    const comRegistro: ProfissionalResponseDTO = { ...mockProfissional, id: 2, nome: 'Bia Lopes', numeroRegistro: '350544-F' };
    const emBranco: ProfissionalResponseDTO = { ...mockProfissional, id: 3, nome: 'Caio Reis', numeroRegistro: '  ' };

    function carregarCom(content: ProfissionalResponseDTO[]): HTMLElement {
      serviceSpy.listar.and.returnValue(of({ content, page: { totalElements: content.length, totalPages: 1, size: 10, number: 0 } }));
      component.carregar();
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    it('should flag each row without CREFITO and show the number of the others', () => {
      const el = carregarCom([mockProfissional, comRegistro, emBranco]);

      const linhas = Array.from(el.querySelectorAll('tbody tr'));
      const crefito = (linha: Element) => linha.querySelectorAll('td')[4];
      expect(crefito(linhas[0]).querySelector('[data-sem-crefito]')?.textContent?.trim()).toBe('Sem CREFITO');
      expect(crefito(linhas[1]).textContent?.trim()).toBe('350544-F');
      expect(crefito(linhas[1]).querySelector('[data-sem-crefito]')).toBeNull();
      expect(crefito(linhas[2]).querySelector('[data-sem-crefito]')).not.toBeNull();
      expect(el.querySelector('thead')?.textContent).toContain('CREFITO');
    });

    it('should count the professionals without CREFITO on the page', () => {
      let el = carregarCom([mockProfissional, comRegistro, emBranco]);
      expect(component.semCrefito).toBe(2);
      expect(el.querySelector('.aviso-crefito')?.textContent?.replace(/\s+/g, ' ').trim())
        .toBe('2 profissionais nesta página estão sem número no CREFITO. Edite o cadastro para completar — ele é exigido no prontuário.');

      el = carregarCom([mockProfissional, comRegistro]);
      expect(el.querySelector('.aviso-crefito')?.textContent).toContain('1 profissional nesta página está sem número no CREFITO');

      el = carregarCom([comRegistro]);
      expect(component.semCrefito).toBe(0);
      expect(el.querySelector('.aviso-crefito')).toBeNull();
    });
  });
});
