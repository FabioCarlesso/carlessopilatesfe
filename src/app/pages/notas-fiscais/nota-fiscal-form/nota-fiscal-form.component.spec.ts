import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { provideLocalePtBr } from '../../../../testing/locale';
import { CONFIGURACAO_FISCAL, DADOS_NOTA, notaFiscal } from '../../../../testing/nota-fiscal';
import { NotaFiscalPagamentoResponseDTO } from '../../../core/models/nota-fiscal';
import { AuthService } from '../../../core/services/auth.service';
import { ConfiguracaoFiscalService } from '../../../core/services/configuracao-fiscal.service';
import { NotaFiscalService } from '../../../core/services/nota-fiscal.service';
import { hojeIso } from '../../../shared/utils/calendario';
import { NotaFiscalFormComponent } from './nota-fiscal-form.component';

describe('NotaFiscalFormComponent', () => {
  let fixture: ComponentFixture<NotaFiscalFormComponent>;
  let component: NotaFiscalFormComponent;
  let service: jasmine.SpyObj<NotaFiscalService>;
  let configuracao: jasmine.SpyObj<ConfiguracaoFiscalService>;
  let el: HTMLElement;
  let admin = true;

  function abrir(nota: NotaFiscalPagamentoResponseDTO, id = '7', queryParams = {}): void {
    service = jasmine.createSpyObj('NotaFiscalService',
      ['buscar', 'salvarRascunho', 'descartarRascunho', 'emitir', 'corrigirEmissao']);
    service.buscar.and.returnValue(of(nota));
    configuracao ??= jasmine.createSpyObj('ConfiguracaoFiscalService', { buscar: of(CONFIGURACAO_FISCAL) });
    TestBed.configureTestingModule({
      imports: [NotaFiscalFormComponent],
      providers: [
        provideRouter([]), provideLocalePtBr(),
        { provide: NotaFiscalService, useValue: service },
        { provide: ConfiguracaoFiscalService, useValue: configuracao },
        { provide: AuthService, useValue: { hasAnyRole: () => admin } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ pagamentoId: id }), queryParams } } }
      ]
    });
    fixture = TestBed.createComponent(NotaFiscalFormComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    document.body.appendChild(el);
    fixture.detectChanges();
  }

  beforeEach(() => {
    admin = true;
    configuracao = undefined as never;
  });
  afterEach(() => el?.remove());

  function botao(texto: string): HTMLButtonElement {
    return Array.from(el.querySelectorAll('button')).find(b => b.textContent?.trim() === texto)!;
  }

  function erro422(...campos: { campo: string; mensagem: string }[]): Observable<never> {
    return throwError(() => new HttpErrorResponse({ status: 422, error: { detail: 'A nota tem campos a corrigir', campos } }));
  }

  it('should open filled in, with blanks empty and the pending ones highlighted and summarized', () => {
    abrir(notaFiscal({
      dados: { ...DADOS_NOTA, descricaoServico: null },
      pendencias: [{ campo: 'dados.descricaoServico', mensagem: 'é obrigatório' }],
      avisos: [{ campo: null, mensagem: 'já há uma nota registrada' }, { campo: 'dados.valor', mensagem: 'difere' }]
    }));

    expect(el.querySelector<HTMLInputElement>('#tomadorCpfCnpj')!.value).toBe('529.982.247-25');
    expect(el.querySelector<HTMLTextAreaElement>('#descricaoServico')!.value).toBe('');
    expect(el.querySelector('.campo--pendente #descricaoServico')).not.toBeNull();
    expect(el.querySelector('.pendencias')!.textContent).toContain('Descrição do serviço');
    expect(el.querySelector('#valor-aviso')!.textContent).toContain('difere');
    expect(el.textContent).toContain('já há uma nota registrada');
    expect(el.textContent).toContain('valem só para esta nota');

    botao('Descrição do serviço').click();
    expect(document.activeElement?.id).toBe('descricaoServico');
  });

  it('should save the draft with everything typed and drop the highlight of an edited field', () => {
    abrir(notaFiscal({ pendencias: [{ campo: 'dados.codigoNbs', mensagem: 'deve ter 9 dígitos' }] }));
    component.dados.patchValue({ codigoNbs: '1.2345.67.89', tomadorNome: 'Só desta nota' });
    expect(component.resumo).toEqual([]);
    expect(component.temAlteracoes).toBeTrue();

    const dados = { ...DADOS_NOTA, codigoNbs: '123456789', tomadorNome: 'Só desta nota' };
    service.salvarRascunho.and.returnValue(of(notaFiscal({ situacao: 'RASCUNHO', version: 0, dados })));
    component.emissao.patchValue({ numeroNota: '55' });
    component.salvarRascunho();

    expect(service.salvarRascunho).toHaveBeenCalledOnceWith(7, { dados, version: null });
    expect(component.sucesso).toBe('Rascunho salvo.');
    expect(component.dadosAlterados).toBeFalse();
    expect(component.emissao.value['numeroNota']).toBe('55');
  });

  it('should restore the original data only after the confirmation', () => {
    abrir(notaFiscal({ situacao: 'RASCUNHO', version: 3, dados: { ...DADOS_NOTA, valor: 1 } }));
    service.descartarRascunho.and.returnValue(of(undefined));
    service.buscar.and.returnValue(of(notaFiscal()));

    botao('Restaurar dados originais').click();
    fixture.detectChanges();
    expect(service.descartarRascunho).not.toHaveBeenCalled();
    botao('Restaurar').click();

    expect(service.descartarRascunho).toHaveBeenCalledOnceWith(7, 3);
    expect(component.dados.value['valor']).toBe(200);
  });

  it('should undo local changes of a note never saved without deleting anything', () => {
    abrir(notaFiscal());
    expect(botao('Restaurar dados originais').disabled).toBeTrue();
    component.dados.patchValue({ valor: 1 });
    component.restaurar();

    expect(service.descartarRascunho).not.toHaveBeenCalled();
    expect(component.dados.value['valor']).toBe(200);
  });

  it('should show known problems without asking nor calling the API, focusing the first', fakeAsync(() => {
    abrir(notaFiscal({ pendencias: [{ campo: 'dados.valor', mensagem: 'é obrigatório' }] }));
    component.pedirEmissao();
    fixture.detectChanges();
    tick();

    expect(component.dialogo).toBeNull();
    expect(el.querySelector('#valor')!.getAttribute('aria-invalid')).toBe('true');
    expect(el.querySelector('#numeroNota')!.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement?.id).toBe('valor');
  }));

  it('should require the number, a date that is not in the future and a web link', () => {
    abrir(notaFiscal());
    component.emissao.patchValue({ numeroNota: ' ', dataEmissao: '2999-01-01', linkArquivo: 'javascript:alert(1)' });
    component.pedirEmissao();

    expect(Object.keys(component.errosEmissao)).toEqual(['numeroNota', 'dataEmissao', 'linkArquivo']);
    expect(component.dialogo).toBeNull();
  });

  it('should issue after the confirmation and lock the fiscal data', () => {
    abrir(notaFiscal({ version: 1, situacao: 'RASCUNHO' }));
    const dataEmissao = hojeIso();
    service.emitir.and.returnValue(of(notaFiscal({ situacao: 'EMITIDA', version: 2, numeroNota: '10', dataEmissao })));
    component.emissao.patchValue({ numeroNota: ' 10 ' });
    component.pedirEmissao();
    fixture.detectChanges();
    expect(service.emitir).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('app-confirmar-dialog .btn-primary')!.click();
    fixture.detectChanges();

    expect(service.emitir).toHaveBeenCalledOnceWith(7,
      { dados: DADOS_NOTA, numeroNota: '10', dataEmissao, linkArquivo: null, observacoes: null, version: 1 });
    expect(el.querySelector('#valor')).toBeNull();
    expect(el.querySelector('#numeroNota')).not.toBeNull();
    expect(botao('Salvar rascunho')).toBeUndefined();
    expect(component.temAlteracoes).toBeFalse();
  });

  it('should show every error of the API in its field and focus the first', fakeAsync(() => {
    abrir(notaFiscal());
    service.emitir.and.returnValue(erro422(
      { campo: 'numeroNota', mensagem: 'é obrigatório' },
      { campo: 'dados.tomadorNome', mensagem: 'é obrigatório quando há CPF/CNPJ' },
      { campo: 'dados.valor', mensagem: 'deve ser maior que zero' }
    ));
    component.emitir();
    fixture.detectChanges();
    tick();

    const invalidos = Array.from(el.querySelectorAll('[aria-invalid="true"]')).map(c => c.id);
    expect(invalidos).toEqual(['tomadorNome', 'valor', 'numeroNota']);
    expect(document.activeElement?.id).toBe('tomadorNome');
    expect(component.processando).toBeFalse();
  }));

  it('should allow issuing again after fixing only the issue date', () => {
    abrir(notaFiscal());
    service.emitir.and.returnValue(erro422(
      { campo: 'dados.dataCompetencia', mensagem: 'não pode ser posterior à emissão da nota' }
    ));
    component.emissao.patchValue({ numeroNota: '10', dataEmissao: '2026-03-31' });
    component.emitir();
    component.pedirEmissao();
    expect(component.problemas['dataCompetencia']).toBeDefined();
    expect(component.dialogo).toBeNull();

    component.emissao.patchValue({ dataEmissao: '2026-04-01' });
    expect(component.resumo).toEqual([]);
    component.pedirEmissao();
    expect(component.dialogo).toBe('emitir');
  });

  it('should keep a missing accrual date pending whatever the issue date', () => {
    abrir(notaFiscal({
      dados: { ...DADOS_NOTA, dataCompetencia: null },
      pendencias: [{ campo: 'dados.dataCompetencia', mensagem: 'é obrigatório' }]
    }));
    component.emissao.patchValue({ numeroNota: '10' });
    component.pedirEmissao();
    expect(component.problemas['dataCompetencia']).toBe('é obrigatório');
    expect(component.dialogo).toBeNull();
  });

  it('should only correct the issue data of an issued note', () => {
    abrir(notaFiscal({ situacao: 'EMITIDA', version: 4, numeroNota: '10', dataEmissao: '2026-04-11' }));
    service.corrigirEmissao.and.returnValue(of(notaFiscal({ situacao: 'EMITIDA', version: 5, numeroNota: '11' })));
    component.emissao.patchValue({ numeroNota: '11' });
    component.corrigirEmissao();

    expect(service.corrigirEmissao).toHaveBeenCalledOnceWith(7,
      { numeroNota: '11', dataEmissao: '2026-04-11', linkArquivo: null, observacoes: null, version: 4 });
  });

  it('should ignore a second click while saving', () => {
    abrir(notaFiscal());
    service.salvarRascunho.and.returnValue(new Subject());
    component.salvarRascunho();
    component.salvarRascunho();
    expect(service.salvarRascunho).toHaveBeenCalledTimes(1);
  });

  it('should ask before leaving with unsaved changes, and only then', () => {
    abrir(notaFiscal());
    expect(component.podeSair()).toBeTrue();

    component.dados.patchValue({ valor: 1 });
    const respostas: boolean[] = [];
    (component.podeSair() as Observable<boolean>).subscribe(r => respostas.push(r));
    fixture.detectChanges();
    botao('Continuar editando').click();
    (component.podeSair() as Observable<boolean>).subscribe(r => respostas.push(r));
    fixture.detectChanges();
    botao('Sair sem salvar').click();

    expect(respostas).toEqual([false, true]);
    const evento = new Event('beforeunload', { cancelable: true });
    component.aoFecharAba(evento);
    expect(evento.defaultPrevented).toBeTrue();
  });

  it('should guide to the missing configuration, with the link only for ADMIN', () => {
    configuracao = jasmine.createSpyObj('ConfiguracaoFiscalService', { buscar: of(null) });
    abrir(notaFiscal());
    expect(el.querySelector('a[href="/notas-fiscais/configuracao"]')).not.toBeNull();

    admin = false;
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    expect(el.querySelector('a[href="/notas-fiscais/configuracao"]')).toBeNull();
    expect(el.textContent).toContain('Peça a um administrador');
  });

  it('should go back to the month of the payment, or to the filter it came from', () => {
    abrir(notaFiscal());
    expect(component.filtrosLista).toEqual({ mes: '04/2026' });
    TestBed.resetTestingModule();
    abrir(notaFiscal(), '7', { mes: '05/2026', situacao: 'PENDENTE' });
    expect(component.filtrosLista).toEqual({ mes: '05/2026', situacao: 'PENDENTE' });
  });

  it('should reject an invalid id without calling the API', () => {
    abrir(notaFiscal(), 'abc');
    expect(component.erro).toBe('Identificador inválido.');
    expect(service.buscar).not.toHaveBeenCalled();
  });
});
