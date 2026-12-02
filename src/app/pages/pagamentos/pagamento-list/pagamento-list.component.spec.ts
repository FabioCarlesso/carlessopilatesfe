import { ChangeDetectorRef, DestroyRef } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { By } from '@angular/platform-browser';
import { of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { PagamentoListComponent } from './pagamento-list.component';
import { AuthService } from '../../../core/services/auth.service';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { PlanoService } from '../../../core/services/plano.service';
import { PagamentoResponseDTO, PlanoResponseDTO } from '../../../core/models/plano';
import { PagarPagamentoDialogComponent } from '../../../shared/components/pagar-pagamento-dialog/pagar-pagamento-dialog.component';
import { AjustarSessoesDialogComponent } from '../../../shared/components/ajustar-sessoes-dialog/ajustar-sessoes-dialog.component';
import { ExcluirPagamentoDialogComponent } from '../../../shared/components/excluir-pagamento-dialog/excluir-pagamento-dialog.component';
import { CorrigirPagamentoDialogComponent } from '../../../shared/components/corrigir-pagamento-dialog/corrigir-pagamento-dialog.component';
import { AulaService } from '../../../core/services/aula.service';
import { normalizarEspacos, provideLocalePtBr } from '../../../../testing/locale';
import { problemasNaTabela } from '../../../../testing/tabela';

const mockPagamento: PagamentoResponseDTO = {
  id: 1, pacienteId: 10, pacienteNome: 'Ana Silva', planoId: 1, valor: 250, status: 'PENDENTE',
  dataPagamento: null, dataVencimento: '2026-05-10',
  periodoInicio: '2026-05-01', periodoFim: '2026-05-31'
};

const mockPlano: PlanoResponseDTO = {
  id: 1, pacienteId: 10, tipo: 'MENSAL', valor: 400, frequenciaSemanal: 'DUAS_VEZES',
  dataInicio: '2026-05-01', diasSemana: ['MONDAY', 'WEDNESDAY'], ativo: true, horario: null
};

describe('PagamentoListComponent', () => {
  let component: PagamentoListComponent;
  let fixture: ComponentFixture<PagamentoListComponent>;
  let serviceSpy: jasmine.SpyObj<PagamentoService>;
  let planoSpy: jasmine.SpyObj<PlanoService>;
  let aulaSpy: jasmine.SpyObj<AulaService>;

  beforeEach(async () => {
    serviceSpy = jasmine.createSpyObj('PagamentoService', ['listar', 'pagar', 'ajustarPacote', 'corrigir', 'listarCorrecoes', 'excluir']);
    serviceSpy.listarCorrecoes.and.returnValue(of([]));
    aulaSpy = jasmine.createSpyObj('AulaService', ['listarPorPagamento']);
    aulaSpy.listarPorPagamento.and.returnValue(of([]));
    serviceSpy.listar.and.returnValue(of([mockPagamento]));
    planoSpy = jasmine.createSpyObj('PlanoService', ['listar']);
    planoSpy.listar.and.returnValue(of([mockPlano]));

    await TestBed.configureTestingModule({
      imports: [PagamentoListComponent, RouterTestingModule],
      providers: [
        provideLocalePtBr(),
        { provide: PagamentoService, useValue: serviceSpy },
        { provide: PlanoService, useValue: planoSpy },
        { provide: AulaService, useValue: aulaSpy },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (key: string) => key === 'pacienteId' ? '10' : null } } } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(PagamentoListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  function abrirDialogoPagar(): void {
    const botao = Array.from(fixture.nativeElement.querySelectorAll('tbody button') as NodeListOf<HTMLButtonElement>)
      .find(b => b.textContent?.trim() === 'Confirmar Pagamento')!;
    botao.click();
    fixture.detectChanges();
  }

  /** Instância do diálogo extraído (issue #302), onde moram o formulário e a chamada à API. */
  function dialogo(): PagarPagamentoDialogComponent {
    return fixture.debugElement.query(By.directive(PagarPagamentoDialogComponent)).componentInstance;
  }

  /** Abre o diálogo da linha, preenche e confirma pela própria tela. */
  function confirmarPeloDialogo(valor: { dataPagamento: string; formaPagamento: 'DINHEIRO' | 'PIX' }): void {
    abrirDialogoPagar();
    dialogo().form.setValue(valor);
    (fixture.nativeElement.querySelector('.dialog-actions .btn:not(.btn-outline)') as HTMLButtonElement).click();
    fixture.detectChanges();
  }

  it('should create', () => expect(component).toBeTruthy());

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(PagamentoListComponent)).toBeTrue();
  });

  it('should mark for check after loading the list', () => {
    const cdr = (component as unknown as { cdr: { markForCheck: () => void } }).cdr;
    const markForCheckSpy = spyOn(cdr, 'markForCheck');
    component.carregar();
    expect(markForCheckSpy).toHaveBeenCalled();
  });

  it('should track table rows by id', () => {
    expect(component.trackByPagamento(0, mockPagamento)).toBe(mockPagamento.id);
  });

  it('should render the value in Brazilian currency format and dates as dd/MM/yyyy', () => {
    const celulas = Array.from(fixture.nativeElement.querySelectorAll('table.table tbody tr td') as NodeListOf<HTMLElement>)
      .map(td => normalizarEspacos(td.textContent).trim());
    expect(celulas).toContain('R$ 250,00');
    expect(celulas).toContain('01/05/2026 – 31/05/2026');
    expect(celulas).toContain('10/05/2026');
  });

  it('should wrap the table in a scroll container to keep overflow inside the card', () => {
    const table: HTMLTableElement = fixture.nativeElement.querySelector('table.table');
    expect(table).toBeTruthy();
    expect(table.parentElement?.classList.contains('table-wrap')).toBeTrue();
  });

  it('should keep the row actions inside the table cell (issue #327)', () => {
    expect(fixture.nativeElement.querySelectorAll('tbody .acoes').length).toBeGreaterThan(0);
    expect(problemasNaTabela(fixture.nativeElement)).toEqual([]);
  });

  it('should load pagamentos on init', () => {
    expect(serviceSpy.listar).toHaveBeenCalledWith(10);
    expect(component.pagamentos).toEqual([mockPagamento]);
  });

  it('should show the paciente name from the DTO as subtitle in the header', () => {
    expect(component.pacienteNome).toBe('Ana Silva');
    const subtitle: HTMLElement = fixture.nativeElement.querySelector('.page-header .page-subtitle');
    expect(subtitle).toBeTruthy();
    expect(subtitle.textContent?.trim()).toBe('Ana Silva');
  });

  it('should fall back to the generic title when there are no pagamentos', () => {
    serviceSpy.listar.and.returnValue(of([]));
    component.carregar();
    fixture.detectChanges();
    expect(component.pacienteNome).toBeNull();
    expect(fixture.nativeElement.querySelector('.page-subtitle')).toBeNull();
  });

  it('should set erro when listar fails', () => {
    serviceSpy.listar.and.returnValue(throwError(() => new Error('fail')));
    component.carregar();
    expect(component.erro).toBe('Erro ao carregar pagamentos.');
  });

  it('should show the forma de pagamento label in the list and a dash when it is missing', () => {
    const antigo = { ...mockPagamento, id: 2, status: 'PAGO' as const, dataPagamento: '2026-04-05', formaPagamento: null };
    const semCampo = { ...mockPagamento, id: 3 };
    const comForma = { ...mockPagamento, id: 4, status: 'PAGO' as const, dataPagamento: '2026-05-05', formaPagamento: 'CARTAO_CREDITO' as const };
    serviceSpy.listar.and.returnValue(of([antigo, semCampo, comForma]));
    component.carregar();
    fixture.detectChanges();

    const colunaForma = Array.from(fixture.nativeElement.querySelectorAll('table.table thead th') as NodeListOf<HTMLElement>)
      .findIndex(th => th.textContent?.trim() === 'Forma');
    expect(colunaForma).toBeGreaterThan(-1);
    const formas = Array.from(fixture.nativeElement.querySelectorAll('table.table tbody tr') as NodeListOf<HTMLElement>)
      .map(tr => tr.querySelectorAll('td')[colunaForma].textContent?.trim());
    expect(formas).toEqual(['—', '—', 'Cartão de crédito']);
  });

  // Aula gerada sem profissional (lotação ou indisponibilidade do padrão):
  // a recepção precisa atribuir à mão (issue #300).
  it('should warn about classes generated without a professional', () => {
    serviceSpy.listar.and.returnValue(of([
      { ...mockPagamento, id: 2, aulasSemProfissional: 2 },
      { ...mockPagamento, id: 3, aulasSemProfissional: 1 },
      { ...mockPagamento, id: 4, aulasSemProfissional: 0 },
      { ...mockPagamento, id: 5 }
    ]));
    component.carregar();
    fixture.detectChanges();

    const avisos = Array.from(fixture.nativeElement.querySelectorAll('table.table tbody tr') as NodeListOf<HTMLElement>)
      .map(tr => tr.querySelector('.aviso-sem-profissional')?.textContent?.trim() ?? null);
    expect(avisos).toEqual(['2 aulas sem profissional', '1 aula sem profissional', null, null]);
  });

  it('should open the confirmation dialog for a pending payment and close it on cancel', () => {
    abrirDialogoPagar();
    expect(component.pagarId).toBe(1);
    expect(fixture.nativeElement.querySelector('app-pagar-pagamento-dialog')).toBeTruthy();

    (fixture.nativeElement.querySelector('.dialog-actions .btn-outline') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(component.pagarId).toBeNull();
    expect(fixture.nativeElement.querySelector('app-pagar-pagamento-dialog')).toBeNull();
  });

  it('should call pagar and reload on success', () => {
    const pago = { ...mockPagamento, status: 'PAGO' as const, dataPagamento: '2026-05-05' };
    serviceSpy.pagar.and.returnValue(of(pago));
    confirmarPeloDialogo({ dataPagamento: '2026-05-05', formaPagamento: 'DINHEIRO' });
    expect(serviceSpy.pagar).toHaveBeenCalledWith(1, '2026-05-05', 'DINHEIRO');
    expect(component.pagarId).toBeNull();
    expect(serviceSpy.listar).toHaveBeenCalledTimes(2);
  });

  it('should show sucesso with role status after pagar and clear it after timeout', fakeAsync(() => {
    const pago = { ...mockPagamento, status: 'PAGO' as const, dataPagamento: '2026-05-05' };
    serviceSpy.pagar.and.returnValue(of(pago));
    confirmarPeloDialogo({ dataPagamento: '2026-05-05', formaPagamento: 'DINHEIRO' });
    expect(component.sucesso).toBe('Pagamento confirmado com sucesso.');
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('.alert-success');
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('status');
    tick(4000);
    expect(component.sucesso).toBeNull();
  }));

  it('should set erro when pagar fails', () => {
    serviceSpy.pagar.and.returnValue(throwError(() => new Error('fail')));
    confirmarPeloDialogo({ dataPagamento: '2026-05-05', formaPagamento: 'DINHEIRO' });
    expect(component.erro).toBe('Erro ao confirmar pagamento.');
    expect(component.pagarId).toBeNull();
  });

  it('should not load pagamentos when pacienteId route param is invalid', () => {
    const invalidServiceSpy = jasmine.createSpyObj('PagamentoService', ['listar', 'pagar']);
    const invalidRoute = { snapshot: { paramMap: convertToParamMap({ pacienteId: 'abc' }) } } as ActivatedRoute;
    const invalidComponent = new PagamentoListComponent(invalidServiceSpy, TestBed.inject(AuthService), invalidRoute, { markForCheck: () => {} } as ChangeDetectorRef, { onDestroy: () => () => {} } as unknown as DestroyRef);

    invalidComponent.ngOnInit();

    expect(invalidComponent.erro).toBe('Identificador inválido.');
    expect(invalidServiceSpy.listar).not.toHaveBeenCalled();
  });

  it('should offer the create CTA in the empty state (issue #146)', async () => {
    serviceSpy.listar.and.returnValue(of([]));
    component.carregar();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.empty-state__mensagem')?.textContent?.trim()).toBe('Nenhum pagamento registrado.');
    const cta = el.querySelector('.empty-state__acoes a');
    expect(cta?.textContent?.trim()).toBe('Novo Pagamento');
    expect(cta?.getAttribute('href')).toBe('/pagamentos/novo/10');
  });

  describe('ajustar sessões (issue #320)', () => {
    const linhas = () => Array.from(fixture.nativeElement.querySelectorAll('table.table tbody tr') as NodeListOf<HTMLElement>);
    const botaoAjustar = (linha: HTMLElement) => linha.querySelector('.acao-ajustar') as HTMLButtonElement | null;

    it('should offer the adjustment only for unpaid charges', () => {
      serviceSpy.listar.and.returnValue(of([
        mockPagamento,
        { ...mockPagamento, id: 2, status: 'VENCIDO' as const },
        { ...mockPagamento, id: 3, status: 'PAGO' as const, dataPagamento: '2026-05-05' }
      ]));
      component.carregar();
      fixture.detectChanges();

      expect(linhas().map(l => !!botaoAjustar(l))).toEqual([true, true, false]);
      expect(botaoAjustar(linhas()[0])?.getAttribute('aria-label')).toContain('10/05/2026');
    });

    it('should offer the adjustment for a charge with reservation, but not for a complement (issue #321)', () => {
      serviceSpy.listar.and.returnValue(of([
        { ...mockPagamento, aulasPacote: 8, aulasRealizadas: 0, aulasReservadas: 3, reservaInicio: '2026-12-14', reservaFim: '2026-12-21' },
        { ...mockPagamento, id: 2, tipo: 'COMPLEMENTO' as const, aulasPacote: 1, aulasRealizadas: 0 },
        { ...mockPagamento, id: 3, tipo: 'PACOTE' as const, aulasPacote: 8, aulasRealizadas: 0 }
      ]));
      component.carregar();
      fixture.detectChanges();

      expect(linhas().map(l => !!botaoAjustar(l))).toEqual([true, false, true]);
      expect(linhas().map(l => l.querySelector('.coluna-aulas')?.textContent?.replace(/\s+/g, ' ').trim()))
        .toEqual(['0 de 8 · 3 reservadas', 'Complemento', '0 de 8']);
    });

    it('should show the charge package as "X de N"', () => {
      serviceSpy.listar.and.returnValue(of([
        { ...mockPagamento, aulasPacote: 5, aulasRealizadas: 2 },
        { ...mockPagamento, id: 2 }
      ]));
      component.carregar();
      fixture.detectChanges();

      expect(linhas().map(l => l.querySelector('.coluna-aulas')?.textContent?.trim())).toEqual(['2 de 5', '—']);
    });

    it('should open the dialog, reload the list and confirm after adjusting', () => {
      const ajustado = { ...mockPagamento, aulasPacote: 5, valor: 250, periodoFim: '2026-05-18' };
      serviceSpy.ajustarPacote.and.returnValue(of(ajustado));
      botaoAjustar(linhas()[0])!.click();
      fixture.detectChanges();

      const dialogo: AjustarSessoesDialogComponent =
        fixture.debugElement.query(By.directive(AjustarSessoesDialogComponent)).componentInstance;
      dialogo.form.controls.sessoes.setValue(5);
      dialogo.confirmar();
      fixture.detectChanges();

      expect(serviceSpy.ajustarPacote).toHaveBeenCalledOnceWith(1, { aulasPacote: 5, valor: 250, reservaInicio: null, reservaFim: null });
      expect(component.ajustar).toBeNull();
      expect(component.sucesso).toBe('Cobrança ajustada para 5 sessões.');
      expect(serviceSpy.listar).toHaveBeenCalledTimes(2);
    });

    it('should close the dialog on cancel without reloading', () => {
      botaoAjustar(linhas()[0])!.click();
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('app-ajustar-sessoes-dialog .dialog-actions .btn-outline') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(component.ajustar).toBeNull();
      expect(fixture.nativeElement.querySelector('app-ajustar-sessoes-dialog')).toBeNull();
      expect(serviceSpy.listar).toHaveBeenCalledTimes(1);
    });
  });

  describe('corrigir pagamento pago (issue #322)', () => {
    const linhas = () => Array.from(fixture.nativeElement.querySelectorAll('table.table tbody tr') as NodeListOf<HTMLElement>);
    const botaoCorrigir = (linha: HTMLElement) => linha.querySelector('.acao-corrigir') as HTMLButtonElement | null;
    const pago = { ...mockPagamento, id: 3, status: 'PAGO' as const, dataPagamento: '2026-05-05', aulasPacote: 5, aulasRealizadas: 1 };

    function listar(pagamentos: PagamentoResponseDTO[], admin: boolean): void {
      spyOn(TestBed.inject(AuthService), 'isAdmin').and.returnValue(admin);
      serviceSpy.listar.and.returnValue(of(pagamentos));
      component.carregar();
      fixture.detectChanges();
    }

    it('should offer "Corrigir" to ADMIN only on paid package charges', () => {
      listar([mockPagamento, pago, { ...pago, id: 4, tipo: 'COMPLEMENTO' as const }], true);
      expect(linhas().map(l => !!botaoCorrigir(l))).toEqual([false, true, false]);
      expect(botaoCorrigir(linhas()[1])?.getAttribute('aria-label')).toContain('10/05/2026');
    });

    it('should not offer it to other roles', () => {
      listar([pago], false);
      expect(botaoCorrigir(linhas()[0])).toBeNull();
    });

    it('should show the "Corrigido" seal next to the status', () => {
      listar([{ ...pago, corrigido: true }, mockPagamento], false);
      expect(linhas().map(l => l.querySelector('.selo-corrigido')?.textContent?.trim() ?? null)).toEqual(['Corrigido', null]);
    });

    it('should open the dialog, reload the list and confirm after correcting', () => {
      listar([pago], true);
      serviceSpy.corrigir.and.returnValue(of({ ...pago, valor: 200, aulasPacote: 4, corrigido: true }));
      botaoCorrigir(linhas()[0])!.click();
      fixture.detectChanges();

      const dialogo: CorrigirPagamentoDialogComponent =
        fixture.debugElement.query(By.directive(CorrigirPagamentoDialogComponent)).componentInstance;
      dialogo.form.patchValue({ valor: 200, motivo: 'Valor errado' });
      dialogo.avancar();
      dialogo.avancar();
      fixture.detectChanges();

      expect(serviceSpy.corrigir).toHaveBeenCalledOnceWith(3, { valor: 200, motivo: 'Valor errado' });
      expect(component.corrigir).toBeNull();
      expect(component.sucesso).toBe('Pagamento corrigido.');
      // Carga inicial, a do `listar()` do teste e a recarga depois da correção.
      expect(serviceSpy.listar).toHaveBeenCalledTimes(3);
    });
  });

  describe('excluir cobrança (issue #330)', () => {
    const linhas = () => Array.from(fixture.nativeElement.querySelectorAll('table.table tbody tr') as NodeListOf<HTMLElement>);
    const botaoExcluir = (linha: HTMLElement) => linha.querySelector('.acao-excluir') as HTMLButtonElement | null;
    const dialogoEl = () => fixture.nativeElement.querySelector('app-excluir-pagamento-dialog') as HTMLElement | null;

    function abrir(): void {
      botaoExcluir(linhas()[0])!.click();
      fixture.detectChanges();
    }

    it('should offer it only for open package charges', () => {
      serviceSpy.listar.and.returnValue(of([
        mockPagamento,
        { ...mockPagamento, id: 2, status: 'VENCIDO' as const },
        { ...mockPagamento, id: 3, status: 'PAGO' as const, dataPagamento: '2026-05-05' },
        { ...mockPagamento, id: 4, tipo: 'COMPLEMENTO' as const }
      ]));
      component.carregar();
      fixture.detectChanges();

      expect(linhas().map(l => !!botaoExcluir(l))).toEqual([true, true, false, false]);
      expect(botaoExcluir(linhas()[0])?.getAttribute('aria-label')).toBe('Excluir cobrança com vencimento em 10/05/2026');
      expect(problemasNaTabela(fixture.nativeElement)).toEqual([]);
    });

    it('should open the dialog for the row and close it on cancel without calling the API', () => {
      abrir();
      const dialogo: ExcluirPagamentoDialogComponent =
        fixture.debugElement.query(By.directive(ExcluirPagamentoDialogComponent)).componentInstance;
      expect(dialogo.pagamento()).toEqual(mockPagamento);

      (dialogoEl()!.querySelector('.dialog-actions .btn-outline') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(component.excluir).toBeNull();
      expect(dialogoEl()).toBeNull();
      expect(serviceSpy.excluir).not.toHaveBeenCalled();
      expect(serviceSpy.listar).toHaveBeenCalledTimes(1);
    });

    it('should delete, reload the list and confirm', () => {
      serviceSpy.excluir.and.returnValue(of(undefined));
      abrir();
      serviceSpy.listar.and.returnValue(of([]));
      (dialogoEl()!.querySelector('.dialog-actions .btn-danger') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(serviceSpy.excluir).toHaveBeenCalledOnceWith(1);
      expect(component.excluir).toBeNull();
      expect(component.sucesso).toBe('Cobrança excluída.');
      expect(serviceSpy.listar).toHaveBeenCalledTimes(2);
      expect(component.pagamentos).toEqual([]);
    });

    it('should keep the dialog with the API reason and reload the list on a refusal', () => {
      serviceSpy.excluir.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 422, error: { detail: 'Cobrança complementar não pode ser excluída' } }))
      );
      abrir();
      (dialogoEl()!.querySelector('.dialog-actions .btn-danger') as HTMLButtonElement).click();
      fixture.detectChanges();

      expect(dialogoEl()!.querySelector('.alert-danger')?.textContent?.trim()).toBe('Cobrança complementar não pode ser excluída');
      expect(component.excluir).not.toBeNull();
      expect(serviceSpy.listar).toHaveBeenCalledTimes(2);
    });
  });
});
