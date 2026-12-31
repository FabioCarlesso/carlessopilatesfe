import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { normalizarEspacos, provideLocalePtBr } from '../../../../testing/locale';
import { CONFIGURACAO_FISCAL } from '../../../../testing/nota-fiscal';
import { NotaFiscalPagamentoResumoDTO } from '../../../core/models/nota-fiscal';
import { AuthService } from '../../../core/services/auth.service';
import { ConfiguracaoFiscalService } from '../../../core/services/configuracao-fiscal.service';
import { NotaFiscalService } from '../../../core/services/nota-fiscal.service';
import { hojeIso } from '../../../shared/utils/calendario';
import { NotaFiscalListComponent } from './nota-fiscal-list.component';

const base: NotaFiscalPagamentoResumoDTO = {
  pagamentoId: 1, pacienteId: 3, pacienteNome: 'Ana Exemplo', tomadorNome: null, dataPagamento: '2026-04-10',
  valorPagamento: 200, valorNota: 200, situacao: 'PENDENTE', numeroNota: null, dataEmissao: null,
  pendencias: [{ campo: 'dados.valor', mensagem: 'x' }], avisos: []
};
const notas = [base, { ...base, pagamentoId: 2, valorNota: 80 },
  { ...base, pagamentoId: 3, situacao: 'EMITIDA' as const, pendencias: [], tomadorNome: 'Empresa Exemplo' }];

describe('NotaFiscalListComponent', () => {
  let fixture: ComponentFixture<NotaFiscalListComponent>;
  let service: jasmine.SpyObj<NotaFiscalService>;
  let el: HTMLElement;

  function abrir(query: Record<string, string> = {}, configurado = true): void {
    service = jasmine.createSpyObj('NotaFiscalService', { listar: of(notas) });
    TestBed.configureTestingModule({
      imports: [NotaFiscalListComponent],
      providers: [
        provideRouter([]), provideLocalePtBr(),
        { provide: NotaFiscalService, useValue: service },
        { provide: ConfiguracaoFiscalService, useValue: { buscar: () => of(configurado ? CONFIGURACAO_FISCAL : null) } },
        { provide: AuthService, useValue: { hasAnyRole: () => true } },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } }
      ]
    });
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    fixture = TestBed.createComponent(NotaFiscalListComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  }

  const linhas = (): number => el.querySelectorAll('tbody tr').length;

  it('should open on the current month, ignoring an invalid filter in the URL', () => {
    abrir({ mes: '13/2026', situacao: 'OUTRA' });
    const [ano, mes] = hojeIso().split('-');
    expect(service.listar).toHaveBeenCalledOnceWith(`${mes}/${ano}`);
    expect(linhas()).toBe(3);
  });

  it('should keep the totals of the month when filtering by situation', () => {
    abrir({ mes: '04/2026', situacao: 'EMITIDA' });
    expect(linhas()).toBe(1);
    const totais = normalizarEspacos(el.querySelector('.totais')!.textContent!);
    expect(totais).toContain('2R$ 280,00');
    expect(totais).toContain('1R$ 200,00');
    expect(el.querySelector('tbody a')!.textContent).toContain('Ver nota');
  });

  it('should open each note keeping the filter for the way back', () => {
    abrir({ mes: '04/2026' });
    const link = el.querySelector('tbody a')!;
    expect(link.textContent).toContain('Conferir e emitir');
    expect(link.getAttribute('href')).toBe('/notas-fiscais/pagamento/1?mes=04%2F2026');
    expect(el.querySelector('tbody tr')!.textContent).toContain('Sem tomador');
    expect(el.querySelector('tbody tr')!.textContent).toContain('1 pendência');
  });

  it('should not query an invalid month', () => {
    abrir();
    service.listar.calls.reset();
    fixture.componentInstance.form.controls.mes.setValue('99/2026');
    fixture.componentInstance.consultar();
    expect(service.listar).not.toHaveBeenCalled();
  });

  it('should show the error of the API and guide to the missing configuration', () => {
    abrir({}, false);
    expect(el.querySelector('.alert a[href="/notas-fiscais/configuracao"]')).not.toBeNull();
    service.listar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { detail: 'Mês inválido' } })));
    fixture.componentInstance.consultar();
    expect(fixture.componentInstance.erro).toBe('Mês inválido');
    expect(fixture.componentInstance.loading).toBeFalse();
  });
});
