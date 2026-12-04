import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { normalizarEspacos } from '../../../../testing/locale';
import { AulaResponseDTO } from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { NaoVemDialogComponent } from './nao-vem-dialog.component';

const atualizada: AulaResponseDTO = {
  id: 5, pacienteId: 10, pacienteNome: 'Vagner', pagamentoId: 1, data: '2026-12-04', horario: '08:00:00',
  realizada: false, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO'
};

describe('NaoVemDialogComponent', () => {
  let fixture: ComponentFixture<NaoVemDialogComponent>;
  let component: NaoVemDialogComponent;
  let serviceSpy: jasmine.SpyObj<AulaService>;
  let emitidos: { concluido: AulaResponseDTO[]; recusado: number; cancelar: number };

  beforeEach(() => {
    serviceSpy = jasmine.createSpyObj('AulaService', ['confirmar']);
    serviceSpy.confirmar.and.returnValue(of(atualizada));
    TestBed.configureTestingModule({
      imports: [NaoVemDialogComponent],
      providers: [{ provide: AulaService, useValue: serviceSpy }]
    });
    fixture = TestBed.createComponent(NaoVemDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('aula', { id: 5, paciente: 'Vagner', quando: '4 de dezembro de 2026 às 08:00' });
    emitidos = { concluido: [], recusado: 0, cancelar: 0 };
    component.concluido.subscribe(a => emitidos.concluido.push(a));
    component.recusado.subscribe(() => emitidos.recusado++);
    component.cancelar.subscribe(() => emitidos.cancelar++);
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const botaoConfirmar = () => el().querySelector('.dialog-actions .btn-danger') as HTMLButtonElement | null;
  const botaoCancelar = () => el().querySelector('.dialog-actions .btn-outline') as HTMLButtonElement;
  const radio = (valor: string) => el().querySelector(`#naoVemDesfecho-${valor}`) as HTMLInputElement;
  const observacao = () => el().querySelector('#naoVemObservacao') as HTMLInputElement;

  function escolher(valor: string): void {
    radio(valor).click();
    fixture.detectChanges();
  }

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(NaoVemDialogComponent)).toBeTrue();
  });

  it('should name the patient and the class and explain both outcomes', () => {
    const texto = normalizarEspacos(el().textContent);
    expect(el().querySelector('.dialog-title')?.textContent?.trim()).toBe('Não vem');
    expect(texto).toContain('Vagner avisou que não vem à aula de 4 de dezembro de 2026 às 08:00');
    expect(texto).toContain('Aula realizada');
    expect(texto).toContain('cobrada e gera repasse');
    expect(texto).toContain('Direito a reposição');
    expect(texto).toContain('repõe depois, sem prazo');
  });

  it('should require an outcome: no default and the confirm button disabled until one is chosen', () => {
    expect(radio('REALIZADA').checked).toBeFalse();
    expect(radio('REPOSICAO').checked).toBeFalse();
    expect(botaoConfirmar()!.disabled).toBeTrue();
    component.confirmar();
    expect(serviceSpy.confirmar).not.toHaveBeenCalled();

    escolher('REPOSICAO');
    expect(botaoConfirmar()!.disabled).toBeFalse();
  });

  it('should send NAO_VEM with the chosen outcome and the note, and emit the updated class', () => {
    escolher('REPOSICAO');
    observacao().value = 'Filho doente';
    observacao().dispatchEvent(new Event('input'));
    fixture.detectChanges();
    botaoConfirmar()!.click();

    expect(serviceSpy.confirmar).toHaveBeenCalledOnceWith(5, {
      status: 'NAO_VEM', desfecho: 'REPOSICAO', observacao: 'Filho doente'
    });
    expect(emitidos.concluido).toEqual([atualizada]);
  });

  it('should send the REALIZADA outcome', () => {
    escolher('REALIZADA');
    botaoConfirmar()!.click();
    expect(serviceSpy.confirmar).toHaveBeenCalledOnceWith(5, { status: 'NAO_VEM', desfecho: 'REALIZADA', observacao: '' });
  });

  it('should limit the note to the API maximum', () => {
    expect(observacao().maxLength).toBe(200);
  });

  it('should lock while saving and ignore a second click', () => {
    const resposta = new Subject<AulaResponseDTO>();
    serviceSpy.confirmar.and.returnValue(resposta);
    escolher('REALIZADA');
    botaoConfirmar()!.click();
    fixture.detectChanges();
    component.confirmar();
    expect(serviceSpy.confirmar).toHaveBeenCalledTimes(1);
    expect(botaoCancelar().disabled).toBeTrue();
    component.fechar();
    expect(emitidos.cancelar).toBe(0);
    resposta.next(atualizada);
    expect(emitidos.concluido.length).toBe(1);
  });

  it('should show a 409 inside the dialog, keep only "Fechar" and tell the screen to reload', () => {
    serviceSpy.confirmar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { detail: 'A aula já tem atendimento vinculado' }
    })));
    escolher('REPOSICAO');
    botaoConfirmar()!.click();
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain('A aula já tem atendimento vinculado');
    expect(botaoConfirmar()).toBeNull();
    expect(botaoCancelar().textContent?.trim()).toBe('Fechar');
    expect(emitidos.recusado).toBe(1);
    expect(emitidos.concluido).toEqual([]);
  });

  it('should keep the dialog open on a transient error, allowing a retry', () => {
    serviceSpy.confirmar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    escolher('REALIZADA');
    botaoConfirmar()!.click();
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')).not.toBeNull();
    expect(botaoConfirmar()).not.toBeNull();
    expect(emitidos.recusado).toBe(0);
  });

  it('should emit cancel on "Voltar"', () => {
    expect(botaoCancelar().textContent?.trim()).toBe('Voltar');
    botaoCancelar().click();
    expect(emitidos.cancelar).toBe(1);
  });
});
