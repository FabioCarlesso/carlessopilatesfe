import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ElementRef } from '@angular/core';
import { RouterTestingModule } from '@angular/router/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { FormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { PlanoFormComponent, periodoJaCobrado } from './plano-form.component';
import { PlanoService } from '../../../core/services/plano.service';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { DIAS_SEMANA_LABEL, FREQUENCIA_LABEL, PagamentoResponseDTO, PlanoResponseDTO, TIPO_LABEL } from '../../../core/models/plano';

const mockPlano: PlanoResponseDTO = {
  id: 1, pacienteId: 10, tipo: 'MENSAL', valor: 250,
  frequenciaSemanal: 'DUAS_VEZES', dataInicio: '2026-05-01',
  diasSemana: ['MONDAY', 'WEDNESDAY'], ativo: true, horario: null
};

describe('PlanoFormComponent', () => {
  let component: PlanoFormComponent;
  let fixture: ComponentFixture<PlanoFormComponent>;
  let serviceSpy: jasmine.SpyObj<PlanoService>;
  let pagamentoSpy: jasmine.SpyObj<PagamentoService>;
  let router: Router;

  beforeEach(async () => {
    serviceSpy = jasmine.createSpyObj('PlanoService', ['criar', 'buscarAtivo']);
    serviceSpy.buscarAtivo.and.returnValue(of(null));
    pagamentoSpy = jasmine.createSpyObj('PagamentoService', ['listar']);
    pagamentoSpy.listar.and.returnValue(of([]));

    await TestBed.configureTestingModule({
      imports: [PlanoFormComponent, RouterTestingModule],
      providers: [
        { provide: PlanoService, useValue: serviceSpy },
        { provide: PagamentoService, useValue: pagamentoSpy },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (key: string) => key === 'pacienteId' ? '10' : null } } } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    spyOn(router, 'navigate');

    fixture = TestBed.createComponent(PlanoFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => expect(component).toBeTruthy());

  it('should initialize with pacienteId from route', () => {
    expect(component.pacienteId).toBe(10);
  });

  it('should have all form controls', () => {
    ['tipo', 'valor', 'frequenciaSemanal', 'dataInicio', 'diasSemana', 'horario'].forEach(c =>
      expect(component.form.contains(c)).toBeTrue()
    );
  });

  it('campo() should return the matching AbstractControl', () => {
    expect(component.campo('valor')).toBe(component.form.get('valor'));
  });

  it('should expose labels exported by plano model', () => {
    expect(component.tipoLabel).toBe(TIPO_LABEL);
    expect(component.frequenciaLabel).toBe(FREQUENCIA_LABEL);
    expect(component.diasLabel).toBe(DIAS_SEMANA_LABEL);
  });

  it('should fail validation when diasSemana count does not match frequencia', () => {
    component.form.patchValue({ frequenciaSemanal: 'DUAS_VEZES', diasSemana: ['MONDAY'] });
    component.form.get('diasSemana')?.markAsTouched();
    expect(component.form.get('diasSemana')?.hasError('diasInvalidos')).toBeTrue();
  });

  it('should pass validation when diasSemana matches frequencia', () => {
    component.form.patchValue({ frequenciaSemanal: 'DUAS_VEZES', diasSemana: ['MONDAY', 'WEDNESDAY'] });
    expect(component.form.get('diasSemana')?.hasError('diasInvalidos')).toBeFalse();
  });

  it('toggleDia should add and remove a day', () => {
    component.toggleDia('MONDAY');
    expect(component.diaSelecionado('MONDAY')).toBeTrue();
    component.toggleDia('MONDAY');
    expect(component.diaSelecionado('MONDAY')).toBeFalse();
  });

  it('diasEsperados should return correct count for frequencia', () => {
    component.form.get('frequenciaSemanal')?.setValue('TRES_VEZES');
    expect(component.diasEsperados()).toBe(3);
  });

  it('should call criar and navigate on valid submit', () => {
    serviceSpy.criar.and.returnValue(of(mockPlano));
    component.form.setValue({
      tipo: 'MENSAL',
      valor: 250,
      frequenciaSemanal: 'DUAS_VEZES',
      dataInicio: '2026-05-01',
      diasSemana: ['MONDAY', 'WEDNESDAY'],
      horario: ''
    });
    component.salvar();
    // Horário em branco vai `null`: `""` não é um `LocalTime` válido na API.
    expect(serviceSpy.criar).toHaveBeenCalledWith({ ...component.form.value, horario: null, pacienteId: 10 });
    expect(router.navigate).toHaveBeenCalledWith(['/planos/paciente', 10]);
  });

  it('should send the class time when informed (issue #266)', () => {
    serviceSpy.criar.and.returnValue(of({ ...mockPlano, horario: '08:00:00' }));
    component.form.setValue({
      tipo: 'MENSAL',
      valor: 250,
      frequenciaSemanal: 'DUAS_VEZES',
      dataInicio: '2026-05-01',
      diasSemana: ['MONDAY', 'WEDNESDAY'],
      horario: '08:00'
    });
    component.salvar();
    expect(serviceSpy.criar).toHaveBeenCalledWith(jasmine.objectContaining({ horario: '08:00', pacienteId: 10 }));
  });

  it('should set erro on criar failure', () => {
    serviceSpy.criar.and.returnValue(throwError(() => new Error('fail')));
    component.form.setValue({
      tipo: 'MENSAL', valor: 250, frequenciaSemanal: 'UMA_VEZ',
      dataInicio: '2026-05-01', diasSemana: ['MONDAY'], horario: ''
    });
    component.salvar();
    expect(component.erro).toBe('Erro ao salvar plano.');
    expect(component.salvando).toBeFalse();
  });

  it('should not call service when form is invalid', () => {
    component.salvar();
    expect(serviceSpy.criar).not.toHaveBeenCalled();
  });

  it('should not call criar when pacienteId route param is invalid', () => {
    const invalidServiceSpy = jasmine.createSpyObj('PlanoService', ['criar']);
    const invalidRouterSpy = jasmine.createSpyObj('Router', ['navigate']);
    const invalidRoute = { snapshot: { paramMap: convertToParamMap({ pacienteId: 'abc' }) } } as ActivatedRoute;
    const invalidComponent = TestBed.runInInjectionContext(() => new PlanoFormComponent(
      TestBed.inject(FormBuilder),
      invalidServiceSpy,
      invalidRoute,
      invalidRouterSpy,
      new ElementRef(document.createElement('div'))
    ));

    invalidComponent.ngOnInit();
    invalidComponent.form.setValue({
      tipo: 'MENSAL',
      valor: 250,
      frequenciaSemanal: 'UMA_VEZ',
      dataInicio: '2026-05-01',
      diasSemana: ['MONDAY'],
      horario: ''
    });
    invalidComponent.salvar();

    expect(invalidComponent.erro).toBe('Identificador inválido.');
    expect(invalidServiceSpy.criar).not.toHaveBeenCalled();
  });

  it('should unsubscribe on destroy', () => {
    const sub = (component as any).subscriptions;
    spyOn(sub, 'unsubscribe');
    component.ngOnDestroy();
    expect(sub.unsubscribe).toHaveBeenCalled();
  });

  it('should revalidate diasSemana when frequenciaSemanal changes', () => {
    component.form.patchValue({ frequenciaSemanal: 'UMA_VEZ', diasSemana: ['MONDAY', 'WEDNESDAY'] });
    expect(component.form.get('diasSemana')?.hasError('diasInvalidos')).toBeTrue();

    component.form.get('frequenciaSemanal')?.setValue('DUAS_VEZES');
    expect(component.form.get('diasSemana')?.hasError('diasInvalidos')).toBeFalse();
  });

  describe('aviso na troca de plano (issue #323)', () => {
    const hoje = new Date(2026, 11, 1, 9, 0);
    const cobranca = (parcial: Partial<PagamentoResponseDTO>): PagamentoResponseDTO => ({
      id: 1, pacienteId: 10, pacienteNome: 'Ana', planoId: 1, valor: 800, status: 'PAGO',
      dataPagamento: '2026-12-10', dataVencimento: '2026-12-10', periodoInicio: '2026-12-01', periodoFim: '2026-12-31',
      ...parcial
    });

    function recriar(ativo: PlanoResponseDTO | null, pagamentos: PagamentoResponseDTO[]): HTMLElement {
      serviceSpy.buscarAtivo.and.returnValue(of(ativo));
      pagamentoSpy.listar.and.returnValue(of(pagamentos));
      jasmine.clock().install();
      jasmine.clock().mockDate(hoje);
      try {
        fixture = TestBed.createComponent(PlanoFormComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
      } finally {
        jasmine.clock().uninstall();
      }
      return fixture.nativeElement as HTMLElement;
    }

    it('should not show the notice when the patient has no active plan', () => {
      const el = recriar(null, [cobranca({})]);
      expect(el.querySelector('[data-testid="aviso-troca-plano"]')).toBeNull();
    });

    it('should show the period already charged, its value and status, and when the new plan should start', () => {
      const el = recriar(mockPlano, [
        cobranca({ id: 1, periodoInicio: '2026-11-01', periodoFim: '2026-11-30' }),
        cobranca({ id: 2 })
      ]);

      const aviso = el.querySelector('[data-testid="periodo-cobrado"]')?.textContent ?? '';
      expect(aviso).toContain('31/12/2026');
      expect(aviso).toContain('800');
      expect(aviso).toContain('pago');
      expect(aviso).toContain('01/01/2027');
      expect(component.inicioDaPrimeiraCobranca).toBe('2027-01-01');
    });

    it('should highlight a start date before the end of the charged period', () => {
      const el = recriar(mockPlano, [cobranca({})]);
      component.form.get('dataInicio')!.setValue('2026-12-08');
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="inicio-dentro-do-periodo"]')?.textContent).toContain('31/12/2026');

      component.form.get('dataInicio')!.setValue('2027-01-01');
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="inicio-dentro-do-periodo"]')).toBeNull();
    });

    it('should always tell that changing plans does not fix a payment, pointing to the patient payments', () => {
      const el = recriar(mockPlano, []);
      expect(el.querySelector('[data-testid="periodo-cobrado"]')).toBeNull();
      const orientacao = el.querySelector('[data-testid="orientacao-correcao"]')!;
      expect(orientacao.textContent).toContain('não altera pagamentos já lançados');
      expect(orientacao.textContent).toContain('use "Corrigir"');
      expect(orientacao.querySelector('a')?.getAttribute('href')).toBe('/pagamentos/paciente/10');
    });

    it('should keep the form working without the notice when loading the situation fails', () => {
      serviceSpy.buscarAtivo.and.returnValue(throwError(() => new Error('500')));
      fixture = TestBed.createComponent(PlanoFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(component.planoAtual).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="aviso-troca-plano"]')).toBeNull();
      expect(component.form).toBeTruthy();
    });

    it('periodoJaCobrado should pick the latest charge still current or future, of any status', () => {
      const pendente = cobranca({ id: 3, status: 'PENDENTE', periodoInicio: '2027-01-01', periodoFim: '2027-01-28' });
      expect(periodoJaCobrado([cobranca({ periodoFim: '2026-11-30' }), cobranca({}), pendente], '2026-12-01'))
        .toBe(pendente);
      expect(periodoJaCobrado([cobranca({ periodoFim: '2026-11-30' })], '2026-12-01')).toBeNull();
      expect(periodoJaCobrado([cobranca({ periodoFim: '2026-12-01' })], '2026-12-01')?.periodoFim).toBe('2026-12-01');
    });
  });
});
