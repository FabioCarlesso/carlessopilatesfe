import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ElementRef } from '@angular/core';
import { RouterTestingModule } from '@angular/router/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { FormBuilder } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { PagamentoFormComponent } from './pagamento-form.component';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { PlanoService } from '../../../core/services/plano.service';
import { PagamentoResponseDTO, PlanoResponseDTO } from '../../../core/models/plano';

const mockPlano: PlanoResponseDTO = {
  id: 1,
  pacienteId: 10,
  tipo: 'MENSAL',
  valor: 250,
  frequenciaSemanal: 'DUAS_VEZES',
  dataInicio: '2026-05-01',
  diasSemana: ['MONDAY', 'WEDNESDAY'],
  horario: null,
  ativo: true
};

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

describe('PagamentoFormComponent', () => {
  let component: PagamentoFormComponent;
  let fixture: ComponentFixture<PagamentoFormComponent>;
  let pagamentoServiceSpy: jasmine.SpyObj<PagamentoService>;
  let planoServiceSpy: jasmine.SpyObj<PlanoService>;
  let router: Router;

  beforeEach(async () => {
    pagamentoServiceSpy = jasmine.createSpyObj('PagamentoService', ['criar']);
    planoServiceSpy = jasmine.createSpyObj('PlanoService', ['listar']);
    planoServiceSpy.listar.and.returnValue(of([mockPlano]));

    await TestBed.configureTestingModule({
      imports: [PagamentoFormComponent, RouterTestingModule],
      providers: [
        { provide: PagamentoService, useValue: pagamentoServiceSpy },
        { provide: PlanoService, useValue: planoServiceSpy },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (key: string) => key === 'pacienteId' ? '10' : null } } } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate');

    fixture = TestBed.createComponent(PagamentoFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should load active planos on init', () => {
    expect(planoServiceSpy.listar).toHaveBeenCalledWith(10);
    expect(component.planos).toEqual([mockPlano]);
  });

  it('should initialize form without periodoFim', () => {
    ['planoId', 'valor', 'dataVencimento', 'periodoInicio'].forEach(ctrl => {
      expect(component.form.contains(ctrl)).toBeTrue();
    });
    expect(component.form.contains('periodoFim')).toBeFalse();
  });

  it('campo() should return the matching AbstractControl', () => {
    expect(component.campo('valor')).toBe(component.form.get('valor'));
  });

  it('should call criar with pacienteId and navigate on valid submit', () => {
    pagamentoServiceSpy.criar.and.returnValue(of(mockPagamento));
    component.form.setValue({
      planoId: '1',
      valor: 250,
      aulasPacote: 8,
      dataVencimento: '2026-05-10',
      periodoInicio: '2026-05-01', comReserva: false, reservaInicio: '', reservaFim: ''
    });

    component.salvar();

    expect(pagamentoServiceSpy.criar).toHaveBeenCalledWith({
      pacienteId: 10,
      planoId: 1,
      valor: 250,
      aulasPacote: 8,
      dataVencimento: '2026-05-10',
      periodoInicio: '2026-05-01'
    });
    expect(router.navigate).toHaveBeenCalledWith(['/pagamentos/paciente', 10]);
  });

  it('should not call criar when form is invalid', () => {
    component.salvar();
    expect(pagamentoServiceSpy.criar).not.toHaveBeenCalled();
  });

  it('should set erro when loading planos fails', () => {
    planoServiceSpy.listar.and.returnValue(throwError(() => new Error('fail')));
    component.carregarPlanos();
    expect(component.erro).toBe('Erro ao carregar planos.');
  });

  it('should set erro when criar fails', () => {
    pagamentoServiceSpy.criar.and.returnValue(throwError(() => new Error('fail')));
    component.form.setValue({
      planoId: '1',
      valor: 250,
      aulasPacote: 8,
      dataVencimento: '2026-05-10',
      periodoInicio: '2026-05-01', comReserva: false, reservaInicio: '', reservaFim: ''
    });

    component.salvar();

    expect(component.erro).toBe('Erro ao registrar pagamento.');
    expect(component.salvando).toBeFalse();
  });

  it('should not load planos when pacienteId route param is invalid', () => {
    const invalidPagamentoServiceSpy = jasmine.createSpyObj('PagamentoService', ['criar']);
    const invalidPlanoServiceSpy = jasmine.createSpyObj('PlanoService', ['listar']);
    const invalidRoute = { snapshot: { paramMap: convertToParamMap({ pacienteId: 'abc' }) } } as ActivatedRoute;
    const invalidRouterSpy = jasmine.createSpyObj('Router', ['navigate']);
    const invalidComponent = TestBed.runInInjectionContext(() => new PagamentoFormComponent(
      TestBed.inject(FormBuilder),
      invalidPagamentoServiceSpy,
      invalidPlanoServiceSpy,
      invalidRoute,
      invalidRouterSpy,
      new ElementRef(document.createElement('div'))
    ));

    invalidComponent.ngOnInit();

    expect(invalidComponent.erro).toBe('Identificador inválido.');
    expect(invalidPlanoServiceSpy.listar).not.toHaveBeenCalled();
  });

  it('should open without renewal prefill when there are no query params', () => {
    expect(component.renovacao).toBeFalse();
    expect(component.form.value).toEqual({
      planoId: null, valor: null, aulasPacote: null, dataVencimento: '', periodoInicio: '', comReserva: false, reservaInicio: '', reservaFim: ''
    });
    expect(fixture.nativeElement.querySelector('[data-testid="aviso-renovacao"]')).toBeNull();
  });

  it('should show the API message and a link to the patient payments on 409', () => {
    pagamentoServiceSpy.criar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409,
      error: { type: 'https://carlesso/problemas/conflict', detail: 'Já existe um pagamento para este plano no período iniciado em 2026-05-01' }
    })));
    component.form.setValue({
      planoId: '1', valor: 250, aulasPacote: 8, dataVencimento: '2026-05-10', periodoInicio: '2026-05-01', comReserva: false, reservaInicio: '', reservaFim: ''
    });

    component.salvar();
    fixture.detectChanges();

    expect(component.erro).toBe('Já existe um pagamento para este plano no período iniciado em 2026-05-01');
    expect(component.conflitoPeriodo).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.alert-danger a');
    expect(link.textContent).toContain('Ver pagamentos do paciente');
    expect(new URL(link.href).pathname).toBe('/pagamentos/paciente/10');
  });

  it('should show the API message on 400 without the 409 link', () => {
    pagamentoServiceSpy.criar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400,
      error: { detail: 'aulasPacote (9) deve estar entre 1 e o pacote do plano (8)' }
    })));
    component.form.setValue({
      planoId: '1', valor: 100, aulasPacote: 5, dataVencimento: '2026-05-10', periodoInicio: '2026-05-01', comReserva: false, reservaInicio: '', reservaFim: ''
    });

    component.salvar();

    expect(component.erro).toBe('aulasPacote (9) deve estar entre 1 e o pacote do plano (8)');
    expect(component.conflitoPeriodo).toBeFalse();
    expect(component.salvando).toBeFalse();
  });

  describe('reserva de horário (issue #321)', () => {
    const el = () => fixture.nativeElement as HTMLElement;
    beforeEach(() => {
      planoServiceSpy.listar.and.returnValue(of([{ ...mockPlano, valor: 400 }]));
      component.carregarPlanos();
      component.form.get('planoId')!.setValue('1');
      // 8 aulas a partir de 07/12 (seg/qua): 07, 09, 14, 16, 21, 23, 28 e 30.
      component.form.patchValue({ periodoInicio: '2026-12-07', dataVencimento: '2026-12-17' });
      fixture.detectChanges();
    });

    it('should suggest R$ 355 for 5 normal and 3 reserved classes, with the breakdown, and accept it below the plan', () => {
      component.form.patchValue({ comReserva: true, reservaInicio: '2026-12-14', reservaFim: '2026-12-21' });
      fixture.detectChanges();

      expect(component.reservadas).toBe(3);
      expect(component.form.get('valor')!.value).toBe(355);
      expect(component.valorAbaixoDoPlano).toBeFalse();
      // O TestBed não registra o locale pt-BR: a moeda sai em en-US, e o teste confere os números.
      expect(el().querySelector('[data-testid="detalhamento"]')?.textContent?.replace(/\s+/g, ' '))
        .toMatch(/5 aula\(s\) × R\$\s?50[.,]00 \+ 3 reservada\(s\) × R\$\s?35[.,]00 = R\$\s?355[.,]00/);
      expect(el().querySelector('[data-testid="reservadas"]')?.textContent).toContain('3 aula(s)');
    });

    it('should send the absence and leave the value to the API when it was not typed', () => {
      pagamentoServiceSpy.criar.and.returnValue(of(mockPagamento));
      component.form.patchValue({ comReserva: true, reservaInicio: '2026-12-14', reservaFim: '2026-12-21' });

      component.salvar();

      expect(pagamentoServiceSpy.criar).toHaveBeenCalledWith({
        pacienteId: 10, planoId: 1, aulasPacote: 8, dataVencimento: '2026-12-17', periodoInicio: '2026-12-07',
        reservaInicio: '2026-12-14', reservaFim: '2026-12-21'
      });
    });

    it('should send a typed value together with the absence', () => {
      pagamentoServiceSpy.criar.and.returnValue(of(mockPagamento));
      component.form.patchValue({ comReserva: true, reservaInicio: '2026-12-14', reservaFim: '2026-12-21' });
      const input = el().querySelector('#valor') as HTMLInputElement;
      input.value = '340';
      input.dispatchEvent(new Event('input'));

      component.salvar();

      expect(pagamentoServiceSpy.criar).toHaveBeenCalledWith(jasmine.objectContaining({
        valor: 340, reservaInicio: '2026-12-14', reservaFim: '2026-12-21'
      }));
    });

    it('should not send the absence fields without the box checked', () => {
      pagamentoServiceSpy.criar.and.returnValue(of(mockPagamento));
      component.form.patchValue({ reservaInicio: '2026-12-14', reservaFim: '2026-12-21' });

      component.salvar();

      const dto = pagamentoServiceSpy.criar.calls.mostRecent().args[0];
      expect(dto.reservaInicio).toBeUndefined();
      expect(dto.valor).toBe(400);
    });

    it('should block an incomplete or inverted absence and warn when no class falls in it', () => {
      component.form.patchValue({ comReserva: true, reservaInicio: '2026-12-21' });
      component.salvar();
      fixture.detectChanges();
      expect(pagamentoServiceSpy.criar).not.toHaveBeenCalled();
      expect(el().querySelector('[data-testid="reserva-incompleta"]')).not.toBeNull();

      component.form.patchValue({ reservaFim: '2026-12-14' });
      component.salvar();
      fixture.detectChanges();
      expect(pagamentoServiceSpy.criar).not.toHaveBeenCalled();
      expect(el().querySelector('[data-testid="reserva-invertida"]')).not.toBeNull();

      component.form.patchValue({ reservaInicio: '2027-02-01', reservaFim: '2027-02-05' });
      fixture.detectChanges();
      expect(component.reservaSemAula).toBeTrue();
      expect(el().querySelector('[data-testid="reserva-sem-aula"]')).not.toBeNull();
    });
  });

  describe('sessões no mês (issue #320)', () => {
    const el = () => fixture.nativeElement as HTMLElement;
    const escolherPlano = () => {
      component.form.get('planoId')!.setValue('1');
      fixture.detectChanges();
    };
    const digitarValor = (valor: string) => {
      const input = el().querySelector('#valor') as HTMLInputElement;
      input.value = valor;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };

    it('should start the sessions at the plan package and suggest the plan value', () => {
      escolherPlano();
      expect(component.form.get('aulasPacote')!.value).toBe(8);
      expect(component.form.get('valor')!.value).toBe(250);
      expect(el().querySelector('#aulasPacoteDica')?.textContent).toContain('8 sessões');
    });

    it('should suggest the proportional value when sessions are reduced, with the per-session value', () => {
      planoServiceSpy.listar.and.returnValue(of([{ ...mockPlano, valor: 400 }]));
      component.carregarPlanos();
      escolherPlano();
      component.form.get('aulasPacote')!.setValue(5);
      fixture.detectChanges();

      expect(component.form.get('valor')!.value).toBe(250);
      expect(component.valorPorSessao).toBe(50);
      expect(el().querySelector('#valorDica')?.textContent).toContain('50');
    });

    it('should keep a hand-typed value when sessions change and offer the suggestion', () => {
      escolherPlano();
      component.form.get('aulasPacote')!.setValue(4);
      digitarValor('120');
      component.form.get('aulasPacote')!.setValue(5);
      fixture.detectChanges();

      expect(component.form.get('valor')!.value).toBe(120);
      // 250 × 5 ÷ 8 = 156,25
      expect(component.valorSugerido).toBe(156.25);
      expect(el().querySelector('[data-testid="sugestao-pendente"]')?.textContent).toContain('156');

      (el().querySelector('[data-testid="sugestao-pendente"] button') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(component.form.get('valor')!.value).toBe(156.25);
      expect(el().querySelector('[data-testid="sugestao-pendente"]')).toBeNull();
    });

    it('should send the reduced sessions and allow a value below the plan in the proportional month', () => {
      pagamentoServiceSpy.criar.and.returnValue(of(mockPagamento));
      escolherPlano();
      component.form.patchValue({ aulasPacote: 5, periodoInicio: '2026-03-02', dataVencimento: '2026-03-12' });
      digitarValor('140');

      component.salvar();

      expect(pagamentoServiceSpy.criar).toHaveBeenCalledWith({
        pacienteId: 10,
        planoId: 1,
        valor: 140,
        aulasPacote: 5,
        dataVencimento: '2026-03-12',
        periodoInicio: '2026-03-02'
      });
    });

    it('should block a full package below the plan value without calling the API', () => {
      escolherPlano();
      component.form.patchValue({ periodoInicio: '2026-03-02', dataVencimento: '2026-03-12' });
      digitarValor('200');

      component.salvar();
      fixture.detectChanges();

      expect(pagamentoServiceSpy.criar).not.toHaveBeenCalled();
      expect(component.valorAbaixoDoPlano).toBeTrue();
      expect(el().querySelector('[data-testid="abaixo-do-plano"]')).not.toBeNull();
    });

    it('should not accept sessions outside the plan package', () => {
      escolherPlano();
      component.form.patchValue({ aulasPacote: 9, periodoInicio: '2026-03-02', dataVencimento: '2026-03-12' });
      component.salvar();
      fixture.detectChanges();

      expect(pagamentoServiceSpy.criar).not.toHaveBeenCalled();
      expect(el().querySelector('#aulasPacote ~ .invalid-feedback')?.textContent).toContain('de 1 a 8 sessões');
    });

    it('should preview the period up to the last class of the reduced package', () => {
      escolherPlano();
      component.form.patchValue({ aulasPacote: 5, periodoInicio: '2026-03-02' });
      fixture.detectChanges();

      expect(component.periodoPrevisto).toEqual({ inicio: '2026-03-02', fim: '2026-03-16', sessoes: 5 });
      expect(el().querySelector('[data-testid="periodo-previsto"]')?.textContent).toContain('16/03/2026');
    });
  });
});

describe('PagamentoFormComponent — pré-preenchimento da renovação (issue #133)', () => {
  let pagamentoServiceSpy: jasmine.SpyObj<PagamentoService>;
  let planoServiceSpy: jasmine.SpyObj<PlanoService>;
  let fixture: ComponentFixture<PagamentoFormComponent>;
  let component: PagamentoFormComponent;

  function criar(query: Record<string, string>) {
    pagamentoServiceSpy = jasmine.createSpyObj('PagamentoService', ['criar']);
    planoServiceSpy = jasmine.createSpyObj('PlanoService', ['listar']);
    planoServiceSpy.listar.and.returnValue(of([mockPlano, { ...mockPlano, id: 2, ativo: false }]));

    TestBed.configureTestingModule({
      imports: [PagamentoFormComponent, RouterTestingModule],
      providers: [
        { provide: PagamentoService, useValue: pagamentoServiceSpy },
        { provide: PlanoService, useValue: planoServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ pacienteId: '10' }),
              queryParamMap: convertToParamMap(query)
            }
          }
        }
      ]
    });
    spyOn(TestBed.inject(Router), 'navigate');
    fixture = TestBed.createComponent(PagamentoFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const renovacao = { planoId: '1', valor: '250', periodoInicio: '2026-06-01', dataVencimento: '2026-06-11' };

  it('should prefill plan, value, period start and due date and show the renewal notice', () => {
    criar(renovacao);

    expect(component.renovacao).toBeTrue();
    expect(component.form.value).toEqual({
      planoId: 1,
      valor: 250,
      aulasPacote: 8,
      dataVencimento: '2026-06-11',
      periodoInicio: '2026-06-01', comReserva: false, reservaInicio: '', reservaFim: ''
    });
    expect((fixture.nativeElement.querySelector('#planoId') as HTMLSelectElement).selectedIndex).toBe(1);
    const aviso: HTMLElement = fixture.nativeElement.querySelector('[data-testid="aviso-renovacao"]');
    expect(aviso.textContent).toContain('01/06/2026');
    // Última aula do pacote de 8 (segundas e quartas a partir de 01/06), como a API desde a #243.
    expect(aviso.textContent).toContain('24/06/2026');
  });

  it('should keep every prefilled field editable and recompute the notice period', () => {
    criar(renovacao);
    ['planoId', 'valor', 'periodoInicio', 'dataVencimento'].forEach(nome => {
      expect(component.form.get(nome)!.enabled).toBeTrue();
    });

    component.form.patchValue({ periodoInicio: '2026-07-15', valor: 300 });
    expect(component.periodoPrevisto).toEqual({ inicio: '2026-07-15', fim: '2026-08-10', sessoes: 8 });
  });

  it('should submit the prefilled values through the existing POST', () => {
    criar(renovacao);
    pagamentoServiceSpy.criar.and.returnValue(of({} as PagamentoResponseDTO));

    component.salvar();

    expect(pagamentoServiceSpy.criar).toHaveBeenCalledWith({
      pacienteId: 10,
      planoId: 1,
      valor: 250,
      aulasPacote: 8,
      dataVencimento: '2026-06-11',
      periodoInicio: '2026-06-01'
    });
  });

  it('should ignore invalid parameters and an inactive plan, leaving the fields empty', () => {
    criar({ planoId: '2', valor: 'abc', periodoInicio: '2026-02-30', dataVencimento: '2026-06-11' });

    expect(component.renovacao).toBeFalse();
    expect(component.form.value).toEqual({
      planoId: null,
      valor: null,
      aulasPacote: null,
      dataVencimento: '2026-06-11',
      periodoInicio: '', comReserva: false, reservaInicio: '', reservaFim: ''
    });
    expect(fixture.nativeElement.querySelector('[data-testid="aviso-renovacao"]')).toBeNull();
  });
});
