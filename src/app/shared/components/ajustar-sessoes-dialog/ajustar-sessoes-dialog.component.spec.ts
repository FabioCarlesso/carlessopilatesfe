import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { PagamentoResponseDTO, PlanoResponseDTO } from '../../../core/models/plano';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { PlanoService } from '../../../core/services/plano.service';
import { AjustarSessoesDialogComponent } from './ajustar-sessoes-dialog.component';

const plano: PlanoResponseDTO = {
  id: 3, pacienteId: 10, tipo: 'MENSAL', valor: 400, frequenciaSemanal: 'DUAS_VEZES',
  dataInicio: '2026-03-02', diasSemana: ['MONDAY', 'WEDNESDAY'], ativo: true, horario: '08:00:00'
};

const pendente: PagamentoResponseDTO = {
  id: 7, pacienteId: 10, pacienteNome: 'Ana Silva', planoId: 3, valor: 400, status: 'PENDENTE',
  dataPagamento: null, dataVencimento: '2026-03-12', periodoInicio: '2026-03-02', periodoFim: '2026-03-25',
  aulasPacote: 8, aulasRealizadas: 0, valorPorAula: 50
};

describe('AjustarSessoesDialogComponent', () => {
  let fixture: ComponentFixture<AjustarSessoesDialogComponent>;
  let component: AjustarSessoesDialogComponent;
  let pagamentoSpy: jasmine.SpyObj<PagamentoService>;
  let planoSpy: jasmine.SpyObj<PlanoService>;
  let emitidos: { ajustado: PagamentoResponseDTO[]; cancelar: number };

  function criar(pagamento: PagamentoResponseDTO = pendente): void {
    fixture = TestBed.createComponent(AjustarSessoesDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('pagamento', pagamento);
    emitidos = { ajustado: [], cancelar: 0 };
    component.ajustado.subscribe(p => emitidos.ajustado.push(p));
    component.cancelar.subscribe(() => emitidos.cancelar++);
    fixture.detectChanges();
  }

  beforeEach(() => {
    pagamentoSpy = jasmine.createSpyObj('PagamentoService', ['ajustarPacote']);
    planoSpy = jasmine.createSpyObj('PlanoService', ['listar']);
    planoSpy.listar.and.returnValue(of([{ ...plano, id: 99 }, plano]));
    TestBed.configureTestingModule({
      imports: [AjustarSessoesDialogComponent],
      providers: [
        { provide: PagamentoService, useValue: pagamentoSpy },
        { provide: PlanoService, useValue: planoSpy }
      ]
    });
    criar();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const digitarValor = (valor: string) => {
    const input = el().querySelector('#ajusteValor') as HTMLInputElement;
    input.value = valor;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(AjustarSessoesDialogComponent)).toBeTrue();
  });

  it('should load the charge plan and start with its current sessions and value', () => {
    expect(planoSpy.listar).toHaveBeenCalledWith(10);
    expect(component.plano()).toEqual(plano);
    expect(component.form.getRawValue()).toEqual({ sessoes: 8, valor: 400 });
    expect(el().querySelector('#ajusteSessoesDica')?.textContent).toContain('8 sessões');
  });

  it('should move the focus to the sessions field once the plan is loaded', fakeAsync(() => {
    criar();
    tick();
    expect(document.activeElement?.id).toBe('ajusteSessoes');
  }));

  it('should suggest the proportional value while the value was not edited', () => {
    component.form.controls.sessoes.setValue(5);
    fixture.detectChanges();

    expect(component.form.controls.valor.value).toBe(250);
    // Os specs não registram o locale pt-BR (ver app.config.spec.ts): confere o número, não a máscara.
    expect(component.porSessao()).toBe(50);
    expect(el().querySelector('#ajusteValorDica')?.textContent).toContain('50');
    expect(el().querySelector('[data-testid="periodo-previsto"]')?.textContent).toContain('16/03/2026');
  });

  it('should keep a hand-typed value and offer the suggestion instead of overwriting it', () => {
    component.form.controls.sessoes.setValue(5);
    digitarValor('230');
    component.form.controls.sessoes.setValue(6);
    fixture.detectChanges();

    expect(component.form.controls.valor.value).toBe(230);
    expect(component.sugestao()).toBe(300);
    expect(el().querySelector('[data-testid="sugestao-pendente"]')?.textContent).toContain('300');

    (el().querySelector('[data-testid="sugestao-pendente"] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.form.controls.valor.value).toBe(300);
    expect(el().querySelector('[data-testid="sugestao-pendente"]')).toBeNull();
  });

  it('should treat a current value different from the suggestion as edited', () => {
    criar({ ...pendente, aulasPacote: 5, valor: 230 });
    component.form.controls.sessoes.setValue(4);
    expect(component.form.controls.valor.value).toBe(230);
    expect(component.sugestaoPendente()).toBeTrue();
  });

  it('should send sessions and value and emit the adjusted charge', () => {
    const ajustado = { ...pendente, aulasPacote: 5, valor: 250, periodoFim: '2026-03-16' };
    pagamentoSpy.ajustarPacote.and.returnValue(of(ajustado));
    component.form.controls.sessoes.setValue(5);

    component.confirmar();

    expect(pagamentoSpy.ajustarPacote).toHaveBeenCalledOnceWith(7, { aulasPacote: 5, valor: 250 });
    expect(emitidos.ajustado).toEqual([ajustado]);
  });

  it('should not call the API with sessions out of the plan package', () => {
    component.form.controls.sessoes.setValue(9);
    component.confirmar();
    fixture.detectChanges();

    expect(pagamentoSpy.ajustarPacote).not.toHaveBeenCalled();
    expect(el().querySelector('.invalid-feedback')?.textContent).toContain('de 1 a 8 sessões');
  });

  it('should block a full package below the plan value', () => {
    digitarValor('350');
    component.confirmar();
    fixture.detectChanges();

    expect(pagamentoSpy.ajustarPacote).not.toHaveBeenCalled();
    expect(el().querySelector('[data-testid="abaixo-do-plano"]')).not.toBeNull();
  });

  it('should keep the dialog open with the API reason on 409 and 422', () => {
    for (const [status, detail] of [
      [409, 'Pagamento já confirmado: as aulas do pacote já foram geradas'],
      [422, 'Só a cobrança mais recente do plano pode ter o pacote ajustado']
    ] as const) {
      pagamentoSpy.ajustarPacote.and.returnValue(
        throwError(() => new HttpErrorResponse({ status, error: { status, detail } }))
      );
      component.form.controls.sessoes.setValue(5);
      component.confirmar();
      fixture.detectChanges();

      expect(el().querySelector('[data-testid="erro-ajuste"]')?.textContent?.trim()).toBe(detail);
      expect(emitidos.ajustado).toEqual([]);
      expect(component.processando()).toBeFalse();
    }
  });

  it('should show an error and disable saving when the plan cannot be loaded', () => {
    planoSpy.listar.and.returnValue(throwError(() => new Error('500')));
    criar();

    expect(component.erro()).toBe('Erro ao carregar o plano da cobrança.');
    expect((el().querySelector('.dialog-actions .btn:not(.btn-outline)') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('should ask to close on cancel', () => {
    (el().querySelector('.dialog-actions .btn-outline') as HTMLButtonElement).click();
    expect(emitidos.cancelar).toBe(1);
  });
});
