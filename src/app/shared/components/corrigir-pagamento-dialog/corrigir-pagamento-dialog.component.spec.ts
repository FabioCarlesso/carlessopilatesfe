import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { provideLocalePtBr } from '../../../../testing/locale';
import { AulaResponseDTO, PagamentoCorrecaoDTO, PagamentoResponseDTO } from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { CorrigirPagamentoDialogComponent } from './corrigir-pagamento-dialog.component';

/** O caso real da #267: dezembro importado com R$ 1000 e 5 aulas num plano de 4 aulas por R$ 800. */
const pago: PagamentoResponseDTO = {
  id: 34, pacienteId: 41, pacienteNome: 'Ana Silva', planoId: 3, valor: 1000, status: 'PAGO',
  dataPagamento: '2026-12-01', dataVencimento: '2026-12-10', periodoInicio: '2026-12-02', periodoFim: '2099-12-30',
  aulasPacote: 5, aulasRealizadas: 0
};

const aula = (id: number, data: string, extra: Partial<AulaResponseDTO> = {}): AulaResponseDTO => ({
  id, pacienteId: 41, pacienteNome: 'Ana Silva', pagamentoId: 34, data, horario: '08:00:00', realizada: false, ...extra
});

const aulas = [
  aula(1, '2099-12-02'), aula(2, '2099-12-09'), aula(3, '2099-12-16'), aula(4, '2099-12-23'), aula(5, '2099-12-30')
];

const correcao: PagamentoCorrecaoDTO = {
  id: 1, pagamentoId: 34, valorAnterior: 1000, valorNovo: 900, aulasAnterior: 5, aulasNovo: 5,
  periodoFimAnterior: '2099-12-30', periodoFimNovo: '2099-12-30', aulasRemovidas: 0,
  motivo: 'Desconto', registradoPor: 'admin@clinica.com', registradoEm: '2026-12-01T10:15:00'
};

describe('CorrigirPagamentoDialogComponent', () => {
  let fixture: ComponentFixture<CorrigirPagamentoDialogComponent>;
  let component: CorrigirPagamentoDialogComponent;
  let pagamentoSpy: jasmine.SpyObj<PagamentoService>;
  let aulaSpy: jasmine.SpyObj<AulaService>;
  let emitidos: { corrigido: PagamentoResponseDTO[]; cancelar: number };

  function criar(pagamento: PagamentoResponseDTO = pago): void {
    fixture = TestBed.createComponent(CorrigirPagamentoDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('pagamento', pagamento);
    emitidos = { corrigido: [], cancelar: 0 };
    component.corrigido.subscribe(p => emitidos.corrigido.push(p));
    component.cancelar.subscribe(() => emitidos.cancelar++);
    fixture.detectChanges();
  }

  beforeEach(() => {
    pagamentoSpy = jasmine.createSpyObj('PagamentoService', ['corrigir', 'listarCorrecoes']);
    pagamentoSpy.listarCorrecoes.and.returnValue(of([correcao]));
    aulaSpy = jasmine.createSpyObj('AulaService', ['listarPorPagamento']);
    aulaSpy.listarPorPagamento.and.returnValue(of(aulas));
    TestBed.configureTestingModule({
      imports: [CorrigirPagamentoDialogComponent],
      providers: [
        provideLocalePtBr(),
        { provide: PagamentoService, useValue: pagamentoSpy },
        { provide: AulaService, useValue: aulaSpy }
      ]
    });
    criar();
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (seletor: string) => el().querySelector(seletor)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const botaoPrincipal = () => el().querySelector('.dialog-actions .btn:not(.btn-outline)') as HTMLButtonElement;
  const botaoSecundario = () => el().querySelector('.dialog-actions .btn-outline') as HTMLButtonElement;
  function preencher(valores: { valor?: number; aulasPacote?: number | null; motivo?: string }): void {
    component.form.patchValue(valores);
    fixture.detectChanges();
  }

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(CorrigirPagamentoDialogComponent)).toBeTrue();
  });

  it('should open prefilled with the current value and package, loading the classes', () => {
    expect(component.form.getRawValue()).toEqual({ valor: 1000, aulasPacote: 5, motivo: '' });
    expect(aulaSpy.listarPorPagamento).toHaveBeenCalledOnceWith(34);
    expect(texto('.correcao__aviso')).toContain('NFS-e desta competência');
    expect(pagamentoSpy.listarCorrecoes).not.toHaveBeenCalled();
  });

  it('should keep confirm disabled without a reason or without any change', () => {
    expect(botaoPrincipal().disabled).toBeTrue();
    preencher({ motivo: 'Importado errado' });
    expect(botaoPrincipal().disabled).toBeTrue();
    expect(el().querySelector('[data-testid="sem-mudanca"]')).not.toBeNull();
    preencher({ motivo: '   ', valor: 800 });
    expect(botaoPrincipal().disabled).toBeTrue();
    preencher({ motivo: 'Importado errado' });
    expect(botaoPrincipal().disabled).toBeFalse();
  });

  it('should count the reason characters up to the API limit', () => {
    preencher({ motivo: 'abc' });
    expect(texto('#correcaoMotivoDica')).toBe('3/500 caracteres.');
    expect(el().querySelector('#correcaoMotivo')?.getAttribute('maxlength')).toBe('500');
  });

  it('should not accept more classes than the current package', () => {
    preencher({ valor: 800, aulasPacote: 6, motivo: 'x' });
    expect(el().querySelector('[data-testid="aulas-fora-da-faixa"]')).not.toBeNull();
    expect(botaoPrincipal().disabled).toBeTrue();
    preencher({ aulasPacote: 0 });
    expect(botaoPrincipal().disabled).toBeTrue();
  });

  it('should preview the classes removed when reducing 5 to 4', () => {
    preencher({ valor: 800, aulasPacote: 4, motivo: 'Importado com 5 aulas; o plano é 4' });
    const itens = Array.from(el().querySelectorAll('.correcao__removidas li')).map(li => li.textContent?.replace(/\s+/g, ' ').trim());
    expect(itens).toEqual(['30/12/2099 às 08:00']);
    expect(texto('[data-testid="previa-removidas"]')).toContain('O período passa a terminar em 23/12/2099');
    expect(botaoPrincipal().disabled).toBeFalse();
  });

  it('should block the reduction when a removed class cannot leave', () => {
    aulaSpy.listarPorPagamento.and.returnValue(of([...aulas.slice(0, 4), aula(5, '2099-12-30', { sessaoId: 9 })]));
    criar();
    preencher({ valor: 800, aulasPacote: 4, motivo: 'x' });
    expect(texto('.correcao__removidas li')).toContain('não pode sair: tem atendimento');
    expect(el().querySelector('[data-testid="impedimento"]')).not.toBeNull();
    expect(botaoPrincipal().disabled).toBeTrue();
  });

  it('should block the reduction, but not a value-only fix, when the classes fail to load', () => {
    aulaSpy.listarPorPagamento.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    criar();
    preencher({ valor: 800, aulasPacote: 4, motivo: 'x' });
    expect(texto('[data-testid="previa-removidas"]')).toContain('a redução fica indisponível');
    expect(botaoPrincipal().disabled).toBeTrue();
    preencher({ aulasPacote: 5 });
    expect(botaoPrincipal().disabled).toBeFalse();
  });

  it('should summarize before → after and send only on the second step', () => {
    pagamentoSpy.corrigir.and.returnValue(of({ ...pago, valor: 800, aulasPacote: 4, corrigido: true }));
    preencher({ valor: 800, aulasPacote: 4, motivo: '  Importado com 5 aulas  ' });
    botaoPrincipal().click();
    fixture.detectChanges();

    expect(pagamentoSpy.corrigir).not.toHaveBeenCalled();
    const resumo = texto('[data-testid="resumo-correcao"]')!;
    expect(resumo).toContain('R$ 1.000,00 → R$ 800,00');
    expect(resumo).toContain('5 → 4 (1 removida(s))');
    expect(resumo).toContain('30/12/2099 → 23/12/2099');
    expect(botaoPrincipal().textContent?.trim()).toBe('Confirmar correção');

    botaoPrincipal().click();
    fixture.detectChanges();
    expect(pagamentoSpy.corrigir).toHaveBeenCalledOnceWith(34, { valor: 800, aulasPacote: 4, motivo: 'Importado com 5 aulas' });
    expect(emitidos.corrigido.length).toBe(1);
  });

  it('should not send aulasPacote when the package is kept', () => {
    pagamentoSpy.corrigir.and.returnValue(of({ ...pago, valor: 900, corrigido: true }));
    preencher({ valor: 900, motivo: 'Desconto' });
    component.avancar();
    component.avancar();
    expect(pagamentoSpy.corrigir).toHaveBeenCalledOnceWith(34, { valor: 900, motivo: 'Desconto' });
  });

  it('should go back to editing from the summary without closing', () => {
    preencher({ valor: 900, motivo: 'Desconto' });
    botaoPrincipal().click();
    fixture.detectChanges();
    expect(botaoSecundario().textContent?.trim()).toBe('Voltar');
    botaoSecundario().click();
    fixture.detectChanges();
    expect(component.passo()).toBe('edicao');
    expect(emitidos.cancelar).toBe(0);
    botaoSecundario().click();
    expect(emitidos.cancelar).toBe(1);
  });

  for (const status of [409, 422]) {
    it(`should keep the dialog open with the API message on ${status}`, () => {
      const detail = status === 409 ? 'A aula de 30/12/2099 já foi realizada' : 'Só a cobrança mais recente do plano';
      pagamentoSpy.corrigir.and.returnValue(throwError(() => new HttpErrorResponse({ status, error: { detail } })));
      preencher({ valor: 800, aulasPacote: 4, motivo: 'x' });
      component.avancar();
      component.avancar();
      fixture.detectChanges();

      expect(texto('[data-testid="erro-correcao"]')).toBe(detail);
      expect(component.passo()).toBe('edicao');
      expect(emitidos.corrigido.length).toBe(0);
      expect(emitidos.cancelar).toBe(0);
    });
  }

  it('should list the correction history of a corrected payment', () => {
    criar({ ...pago, corrigido: true });
    expect(pagamentoSpy.listarCorrecoes).toHaveBeenCalledOnceWith(34);
    const item = texto('[data-testid="historico-correcoes"] li')!;
    expect(item).toContain('01/12/2026 às 10:15 · admin@clinica.com');
    expect(item).toContain('R$ 1.000,00 → R$ 900,00');
    expect(item).not.toContain('aulas');
    expect(item).toContain('Desconto');
  });

  it('should show the classes change in the history when the package was reduced', () => {
    pagamentoSpy.listarCorrecoes.and.returnValue(of([{ ...correcao, aulasNovo: 4, aulasRemovidas: 1 }]));
    criar({ ...pago, corrigido: true });
    expect(texto('[data-testid="historico-correcoes"] li')).toContain('5 → 4 aulas');
  });

  it('should hide the classes field when the API does not send the package', () => {
    criar({ ...pago, aulasPacote: undefined });
    expect(el().querySelector('#correcaoAulas')).toBeNull();
  });
});
