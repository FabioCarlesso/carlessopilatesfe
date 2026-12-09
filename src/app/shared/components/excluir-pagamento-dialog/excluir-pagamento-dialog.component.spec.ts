import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { normalizarEspacos, provideLocalePtBr } from '../../../../testing/locale';
import { PagamentoResponseDTO } from '../../../core/models/plano';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { ExcluirPagamentoDialogComponent } from './excluir-pagamento-dialog.component';

const pendente: PagamentoResponseDTO = {
  id: 7, pacienteId: 10, pacienteNome: 'Ana Silva', planoId: 1, valor: 250, status: 'VENCIDO',
  dataPagamento: null, dataVencimento: '2026-05-10', periodoInicio: '2026-05-01', periodoFim: '2026-05-31'
};

function erroHttp(status: number, detail: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { detail } });
}

describe('ExcluirPagamentoDialogComponent', () => {
  let fixture: ComponentFixture<ExcluirPagamentoDialogComponent>;
  let component: ExcluirPagamentoDialogComponent;
  let serviceSpy: jasmine.SpyObj<PagamentoService>;
  let emitidos: { excluido: PagamentoResponseDTO[]; recusado: number; cancelar: number };

  beforeEach(() => {
    serviceSpy = jasmine.createSpyObj('PagamentoService', ['excluir']);
    serviceSpy.excluir.and.returnValue(of(undefined));
    TestBed.configureTestingModule({
      imports: [ExcluirPagamentoDialogComponent],
      providers: [provideLocalePtBr(), { provide: PagamentoService, useValue: serviceSpy }]
    });
    fixture = TestBed.createComponent(ExcluirPagamentoDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('pagamento', pendente);
    emitidos = { excluido: [], recusado: 0, cancelar: 0 };
    component.excluido.subscribe(p => emitidos.excluido.push(p));
    component.recusado.subscribe(() => emitidos.recusado++);
    component.cancelar.subscribe(() => emitidos.cancelar++);
    fixture.detectChanges();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const botaoConfirmar = () => el().querySelector('.dialog-actions .btn-danger') as HTMLButtonElement | null;
  const botaoCancelar = () => el().querySelector('.dialog-actions .btn-outline') as HTMLButtonElement;

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(ExcluirPagamentoDialogComponent)).toBeTrue();
  });

  it('should show what is going to be deleted and warn about the collection contacts', () => {
    const texto = normalizarEspacos(el().textContent);
    expect(el().querySelector('.dialog-title')?.textContent?.trim()).toBe('Excluir cobrança');
    expect(texto).toContain('Ana Silva');
    expect(texto).toContain('01/05/2026 – 31/05/2026');
    expect(texto).toContain('R$ 250,00');
    expect(texto).toContain('Vencido, vence em 10/05/2026');
    expect(texto).toContain('As aulas e os contatos de cobrança registrados nela também serão apagados');
    expect(botaoConfirmar()?.textContent?.trim()).toBe('Excluir');
  });

  it('should not mention the classes on a complement charge, which has none of its own', () => {
    fixture.componentRef.setInput('pagamento', { ...pendente, tipo: 'COMPLEMENTO' });
    fixture.detectChanges();
    const aviso = normalizarEspacos(el().querySelector('.excluir-pagamento__aviso')?.textContent);
    expect(aviso).toContain('Os contatos de cobrança registrados nela também serão apagados.');
    expect(aviso).not.toContain('aulas');
  });

  it('should not call the API when cancelled', () => {
    botaoCancelar().click();
    expect(serviceSpy.excluir).not.toHaveBeenCalled();
    expect(emitidos.cancelar).toBe(1);
  });

  it('should delete and emit the deleted charge', () => {
    botaoConfirmar()!.click();
    expect(serviceSpy.excluir).toHaveBeenCalledOnceWith(7);
    expect(emitidos.excluido).toEqual([pendente]);
    expect(emitidos.recusado).toBe(0);
  });

  it('should block a second click and the cancel button while deleting', () => {
    const resposta = new Subject<void>();
    serviceSpy.excluir.and.returnValue(resposta);
    botaoConfirmar()!.click();
    component.confirmar();
    fixture.detectChanges();

    expect(serviceSpy.excluir).toHaveBeenCalledTimes(1);
    expect(botaoCancelar().disabled).toBeTrue();
    component.fechar();
    expect(emitidos.cancelar).toBe(0);
  });

  for (const status of [404, 409, 422]) {
    it(`should show the API reason, hide the confirm button and ask for a reload on ${status}`, () => {
      serviceSpy.excluir.and.returnValue(throwError(() => erroHttp(status, 'Pagamento já foi pago.')));
      botaoConfirmar()!.click();
      fixture.detectChanges();

      expect(el().querySelector('.alert-danger')?.textContent?.trim()).toBe('Pagamento já foi pago.');
      expect(botaoConfirmar()).toBeNull();
      expect(botaoCancelar().textContent?.trim()).toBe('Fechar');
      expect(emitidos.recusado).toBe(1);
      expect(emitidos.excluido).toEqual([]);
    });
  }

  it('should keep the confirm button to retry after a transient failure', () => {
    serviceSpy.excluir.and.returnValue(throwError(() => erroHttp(500, '')));
    botaoConfirmar()!.click();
    fixture.detectChanges();

    expect(el().querySelector('.alert-danger')?.textContent?.trim()).toBe('Erro ao excluir a cobrança.');
    expect(botaoConfirmar()).not.toBeNull();
    expect(emitidos.recusado).toBe(0);
  });
});
