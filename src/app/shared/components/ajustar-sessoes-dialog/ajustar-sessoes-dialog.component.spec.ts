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
    expect(component.form.getRawValue()).toEqual({ sessoes: 8, valor: 400, comReserva: false, reservaInicio: '', reservaFim: '' });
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

    expect(pagamentoSpy.ajustarPacote).toHaveBeenCalledOnceWith(7, { aulasPacote: 5, valor: 250, reservaInicio: null, reservaFim: null });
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
      [409, 'A aula de 2026-12-09 não pode ser alterada: já foi confirmada'],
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

  describe('reserva de horário (issue #321)', () => {
    // Plano de R$ 400, 2x/semana (seg/qua), 8 aulas a partir de 02/03: 02, 04, 09, 11, 16, 18, 23, 25.
    const comReserva: PagamentoResponseDTO = {
      ...pendente, valor: 355, reservaInicio: '2026-03-09', reservaFim: '2026-03-16',
      aulasReservadas: 3, percentualReserva: 70
    };

    it('should open with the current reservation and accept a value below the plan', () => {
      criar(comReserva);
      fixture.detectChanges();
      expect(component.form.getRawValue()).toEqual({
        sessoes: 8, valor: 355, comReserva: true, reservaInicio: '2026-03-09', reservaFim: '2026-03-16'
      });
      expect(component.reservadas()).toBe(3);
      expect(component.abaixoDoPlano()).toBeFalse();
      expect(component.valorEditado()).toBeFalse();
      // O TestBed não registra o locale pt-BR: a moeda sai em en-US, e o teste confere os números.
      expect(el().querySelector('[data-testid="detalhamento"]')?.textContent?.replace(/\s+/g, ' '))
        .toMatch(/5 aula\(s\) × R\$\s?50[.,]00 \+ 3 reservada\(s\) × R\$\s?35[.,]00 \(70%\) = R\$\s?355[.,]00/);
      // O valor por sessão médio (R$ 44,38) some no lugar do detalhamento.
      expect(el().querySelector('#ajusteValorDica')?.textContent?.trim()).toBe('');
    });

    it('should resend the reservation dates when adjusting only the sessions', () => {
      criar(comReserva);
      pagamentoSpy.ajustarPacote.and.returnValue(of(comReserva));
      component.form.controls.sessoes.setValue(7);

      component.confirmar();

      // 7 aulas: 02 a 23/03, com 09, 11 e 16 reservadas — 4 × R$ 50 + 3 × R$ 35 = R$ 305.
      expect(pagamentoSpy.ajustarPacote).toHaveBeenCalledOnceWith(7, {
        aulasPacote: 7, valor: 305, reservaInicio: '2026-03-09', reservaFim: '2026-03-16'
      });
    });

    it('should remove the reservation only when the box is unchecked, sending null dates', () => {
      criar(comReserva);
      pagamentoSpy.ajustarPacote.and.returnValue(of(pendente));
      component.form.controls.comReserva.setValue(false);

      component.confirmar();

      expect(pagamentoSpy.ajustarPacote).toHaveBeenCalledOnceWith(7, {
        aulasPacote: 8, valor: 400, reservaInicio: null, reservaFim: null
      });
    });

    it('should leave the value to the API on a new reservation, whose percent is only an estimate', () => {
      pagamentoSpy.ajustarPacote.and.returnValue(of(comReserva));
      component.form.patchValue({ comReserva: true, reservaInicio: '2026-03-09', reservaFim: '2026-03-16' });
      fixture.detectChanges();

      expect(component.percentualEstimado()).toBeTrue();
      expect(component.form.controls.valor.value).toBe(355);
      expect(el().querySelector('[data-testid="detalhamento"]')?.textContent).toContain('Estimativa com 70%');

      component.confirmar();

      expect(pagamentoSpy.ajustarPacote).toHaveBeenCalledOnceWith(7, {
        aulasPacote: 8, reservaInicio: '2026-03-09', reservaFim: '2026-03-16'
      });
    });

    it('should send a typed value even on a new reservation', () => {
      pagamentoSpy.ajustarPacote.and.returnValue(of(comReserva));
      component.form.patchValue({ comReserva: true, reservaInicio: '2026-03-09', reservaFim: '2026-03-16' });
      digitarValor('340');

      component.confirmar();

      expect(pagamentoSpy.ajustarPacote).toHaveBeenCalledOnceWith(7, {
        aulasPacote: 8, valor: 340, reservaInicio: '2026-03-09', reservaFim: '2026-03-16'
      });
    });

    it('should block an incomplete or inverted absence and warn when no class falls in it', () => {
      component.form.patchValue({ comReserva: true, reservaInicio: '2026-03-16' });
      component.confirmar();
      fixture.detectChanges();
      expect(pagamentoSpy.ajustarPacote).not.toHaveBeenCalled();
      expect(el().querySelector('[data-testid="reserva-incompleta"]')).not.toBeNull();

      component.form.patchValue({ reservaFim: '2026-03-09' });
      component.confirmar();
      fixture.detectChanges();
      expect(pagamentoSpy.ajustarPacote).not.toHaveBeenCalled();
      expect(el().querySelector('[data-testid="reserva-invertida"]')).not.toBeNull();

      component.form.patchValue({ reservaInicio: '2026-04-06', reservaFim: '2026-04-10' });
      fixture.detectChanges();
      expect(component.reservaSemAula()).toBeTrue();
      expect(el().querySelector('[data-testid="reserva-sem-aula"]')).not.toBeNull();
    });

    it('should keep the dialog open with the API message on 422', () => {
      criar(comReserva);
      pagamentoSpy.ajustarPacote.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 422, error: { detail: 'O período de ausência (2026-04-06 a 2026-04-10) não contém nenhuma aula do pacote' }
      })));
      component.confirmar();
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="erro-ajuste"]')?.textContent).toContain('não contém nenhuma aula');
      expect(emitidos.ajustado).toEqual([]);
    });
  });
});
