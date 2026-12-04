import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { AulaResponseDTO } from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { AulaDetalhesFormComponent } from './aula-detalhes-form.component';

const salva: AulaResponseDTO = {
  id: 5, pacienteId: 10, pacienteNome: 'Raquel', pagamentoId: 1, data: '2026-12-09', horario: '08:00:00',
  realizada: false, modalidade: 'ONLINE', observacao: '09/12 apenas'
};

describe('AulaDetalhesFormComponent (issue #335)', () => {
  let fixture: ComponentFixture<AulaDetalhesFormComponent>;
  let component: AulaDetalhesFormComponent;
  let serviceSpy: jasmine.SpyObj<AulaService>;
  let salvos: AulaResponseDTO[];

  beforeEach(async () => {
    serviceSpy = jasmine.createSpyObj('AulaService', ['atualizarDetalhes']);
    serviceSpy.atualizarDetalhes.and.returnValue(of(salva));
    TestBed.configureTestingModule({
      imports: [AulaDetalhesFormComponent],
      providers: [{ provide: AulaService, useValue: serviceSpy }]
    });
    fixture = TestBed.createComponent(AulaDetalhesFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('aulaId', 5);
    salvos = [];
    component.salvo.subscribe(aula => salvos.push(aula));
    fixture.detectChanges();
    // O ngModel só se liga ao campo depois da primeira estabilização.
    await fixture.whenStable();
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const select = () => el().querySelector('#aulaModalidade') as HTMLSelectElement;
  const textarea = () => el().querySelector('#aulaObservacao') as HTMLTextAreaElement;
  const salvar = () => el().querySelector('button[type="submit"]') as HTMLButtonElement;

  function digitar(texto: string): void {
    textarea().value = texto;
    textarea().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(AulaDetalhesFormComponent)).toBeTrue();
  });

  it('should offer the three modalities, start on presencial and keep save disabled until something changes', async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    expect(Array.from(select().options).map(o => o.textContent?.trim())).toEqual(['Presencial', 'Online', 'Domiciliar']);
    expect(component.modalidadeRascunho()).toBe('PRESENCIAL');
    expect(salvar().disabled).toBeTrue();
    expect(textarea().maxLength).toBe(200);
  });

  it('should send the modality and the note and emit the saved class', () => {
    component.modalidadeRascunho.set('ONLINE');
    digitar('09/12 apenas');
    expect(el().textContent).toContain('12/200');

    salvar().click();
    fixture.detectChanges();

    expect(serviceSpy.atualizarDetalhes).toHaveBeenCalledWith(5, { modalidade: 'ONLINE', observacao: '09/12 apenas' });
    expect(salvos).toEqual([salva]);
  });

  it('should block a note over 200 characters', () => {
    component.observacaoRascunho.set('x'.repeat(201));
    fixture.detectChanges();

    expect(component.observacaoLonga()).toBeTrue();
    expect(salvar().disabled).toBeTrue();
    expect(el().textContent).toContain('máximo de 200 caracteres');
    component.salvar();
    expect(serviceSpy.atualizarDetalhes).not.toHaveBeenCalled();
  });

  it('should reset the draft when another class is shown', () => {
    component.observacaoRascunho.set('rascunho');
    fixture.componentRef.setInput('aulaId', 6);
    fixture.componentRef.setInput('modalidade', 'DOMICILIAR');
    fixture.componentRef.setInput('observacao', 'adiant. quarta');
    fixture.detectChanges();

    expect(component.modalidadeRascunho()).toBe('DOMICILIAR');
    expect(component.observacaoRascunho()).toBe('adiant. quarta');
    expect(component.alterado()).toBeFalse();
  });

  it('should clear the note by saving it blank', async () => {
    fixture.componentRef.setInput('observacao', 'antiga');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    digitar('');

    salvar().click();
    expect(serviceSpy.atualizarDetalhes).toHaveBeenCalledWith(5, { modalidade: 'PRESENCIAL', observacao: '' });
  });

  it('should show the API error and keep the form open', () => {
    serviceSpy.atualizarDetalhes.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { detail: 'Dados inválidos' } }))
    );
    component.modalidadeRascunho.set('ONLINE');
    fixture.detectChanges();

    salvar().click();
    fixture.detectChanges();

    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Dados inválidos');
    expect(salvos).toEqual([]);
    expect(component.processando()).toBeFalse();
  });
});
