import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, DestroyRef } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { renderizarEmViewport } from '../../../../testing/viewport';
import { AulaListComponent } from './aula-list.component';
import { AulaService } from '../../../core/services/aula.service';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { BloqueioAgendaOcorrenciaDTO } from '../../../core/models/bloqueio-agenda';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { AuthService } from '../../../core/services/auth.service';
import { UserRole } from '../../../core/models/auth';
import { AulaResponseDTO, PagamentoResponseDTO } from '../../../core/models/plano';
import { ProfissionalPage, ProfissionalResponseDTO } from '../../../core/models/profissional';
import { provideLocalePtBr } from '../../../../testing/locale';
import { Location } from '@angular/common';

const mockAula: AulaResponseDTO = {
  id: 1, pacienteId: 10, pacienteNome: 'Ana Silva', pagamentoId: 1, data: '2026-05-05', horario: null, realizada: false
};

const mockPagamento: PagamentoResponseDTO = {
  id: 1, pacienteId: 10, pacienteNome: 'Ana Silva', planoId: 1,
  valor: 250, status: 'PENDENTE', dataPagamento: null,
  dataVencimento: '2026-05-10', periodoInicio: '2026-05-01', periodoFim: '2026-05-31'
};

const mockProfissional: ProfissionalResponseDTO = {
  version: 0,
  id: 5,
  nome: 'Paula Mendes',
  email: 'paula@carlessopilates.com',
  cpf: '123.456.111-00',
  telefone: '(11) 98888-1111',
  numeroRegistro: null,
  tipoContrato: 'PJ',
  percentualPagamentoAula: 45,
  dataInicio: '2024-01-15',
  ativo: true
};

const mockProfissionalPage: ProfissionalPage = {
  content: [mockProfissional],
  page: { totalElements: 1, totalPages: 1, size: 100, number: 0 }
};

describe('AulaListComponent', () => {
  describe('when route has pacienteId', () => {
    let component: AulaListComponent;
    let fixture: ComponentFixture<AulaListComponent>;
    let serviceSpy: jasmine.SpyObj<AulaService>;
    let pagamentoServiceSpy: jasmine.SpyObj<PagamentoService>;
    let profissionalServiceSpy: jasmine.SpyObj<ProfissionalService>;
    let bloqueioServiceSpy: jasmine.SpyObj<BloqueioAgendaService>;

    beforeEach(async () => {
      serviceSpy = jasmine.createSpyObj('AulaService', ['listarPorPaciente', 'listarPorPagamento', 'realizar', 'remarcar', 'atribuirProfissional', 'converterReserva']);
      pagamentoServiceSpy = jasmine.createSpyObj('PagamentoService', ['buscar']);
      profissionalServiceSpy = jasmine.createSpyObj('ProfissionalService', ['listar']);
      bloqueioServiceSpy = jasmine.createSpyObj('BloqueioAgendaService', ['listarOcorrencias']);
      bloqueioServiceSpy.listarOcorrencias.and.returnValue(of([]));
      serviceSpy.listarPorPaciente.and.returnValue(of([mockAula]));
      profissionalServiceSpy.listar.and.returnValue(of(mockProfissionalPage));

      await TestBed.configureTestingModule({
        imports: [AulaListComponent, RouterTestingModule],
        providers: [
          provideLocalePtBr(),
          { provide: AulaService, useValue: serviceSpy },
          { provide: PagamentoService, useValue: pagamentoServiceSpy },
          { provide: ProfissionalService, useValue: profissionalServiceSpy },
          { provide: BloqueioAgendaService, useValue: bloqueioServiceSpy },
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (key: string) => key === 'pacienteId' ? '10' : null } } } }
        ]
      }).compileComponents();

      fixture = TestBed.createComponent(AulaListComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should create', () => expect(component).toBeTruthy());

    it('should keep the explanation of generated classes in the empty state, with no create CTA (issue #146)', () => {
      serviceSpy.listarPorPaciente.and.returnValue(of([]));
      component.carregar();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.empty-state__mensagem')?.textContent?.trim()).toBe('Nenhuma aula gerada.');
      expect(el.querySelector('.empty-state__texto')?.textContent?.trim())
        .toBe('As aulas são criadas automaticamente quando a cobrança é lançada.');
      expect(el.querySelector('.empty-state__acoes')?.children.length).toBe(0);
    });

    it('should use OnPush change detection strategy', () => {
      expect(isOnPush(AulaListComponent)).toBeTrue();
    });

    it('should mark for check after loading the list', () => {
      const cdr = (component as unknown as { cdr: { markForCheck: () => void } }).cdr;
      const markForCheckSpy = spyOn(cdr, 'markForCheck');
      component.carregar();
      expect(markForCheckSpy).toHaveBeenCalled();
    });

    it('should track table rows by id', () => {
      expect(component.trackByAula(0, mockAula)).toBe(mockAula.id);
    });

    it('should wrap the table in a scroll container to keep overflow inside the card', () => {
      const table: HTMLTableElement = fixture.nativeElement.querySelector('table.table');
      expect(table).toBeTruthy();
      expect(table.parentElement?.classList.contains('table-wrap')).toBeTrue();
    });

    it('should label the data cells for the stacked mobile card layout', () => {
      const cells = fixture.nativeElement.querySelectorAll('tbody td[data-label]');
      const labels = Array.from(cells).map((cell) => (cell as HTMLElement).getAttribute('data-label'));
      expect(labels).toContain('Data');
      expect(labels).toContain('Horário');
      expect(labels).toContain('Status');
      expect(labels).toContain('Profissional');
    });

    it('should load aulas on init', () => {
      expect(serviceSpy.listarPorPaciente).toHaveBeenCalledWith(10);
      expect(profissionalServiceSpy.listar).toHaveBeenCalledWith(0, 100);
      expect(component.aulas).toEqual([mockAula]);
      expect(component.profissionais).toEqual([mockProfissional]);
      expect(component.loading).toBeFalse();
    });

    it('should show the paciente name from the DTO as subtitle in the header', () => {
      expect(component.subtitulo).toBe('Ana Silva');
      const subtitle: HTMLElement = fixture.nativeElement.querySelector('.page-header .page-subtitle');
      expect(subtitle).toBeTruthy();
      expect(subtitle.textContent?.trim()).toBe('Ana Silva');
    });

    it('should fall back to the generic title when there are no aulas', () => {
      serviceSpy.listarPorPaciente.and.returnValue(of([]));
      component.carregar();
      fixture.detectChanges();
      expect(component.subtitulo).toBeNull();
      expect(fixture.nativeElement.querySelector('.page-subtitle')).toBeNull();
    });

    it('should set erro when profissionais fail to load', () => {
      profissionalServiceSpy.listar.and.returnValue(throwError(() => new Error('fail')));
      component.carregarProfissionais();
      expect(component.erro).toBe('Erro ao carregar profissionais.');
    });

    it('should set erro when listar fails', () => {
      serviceSpy.listarPorPaciente.and.returnValue(throwError(() => new Error('fail')));
      component.carregar();
      expect(component.erro).toBe('Erro ao carregar aulas.');
    });

    it('should open confirmation dialog before realizar', () => {
      component.profissionalSelecionadoPorAula[1] = 5;
      component.solicitarRealizar(1);
      expect(component.confirmarAulaId).toBe(1);
      expect(serviceSpy.realizar).not.toHaveBeenCalled();
    });

    it('should expose aula and profissional in confirmation', () => {
      component.profissionalSelecionadoPorAula[1] = 5;
      component.solicitarRealizar(1);
      expect(component.aulaEmConfirmacao).toEqual(mockAula);
      expect(component.profissionalEmConfirmacaoNome).toBe('Paula Mendes');
    });

    it('should render confirmation dialog with data and profissional', () => {
      component.profissionalSelecionadoPorAula[1] = 5;
      component.solicitarRealizar(1);
      fixture.detectChanges();
      const dialog = fixture.nativeElement.querySelector('app-confirmar-dialog');
      expect(dialog).toBeTruthy();
      expect(dialog.textContent).toContain('05/05/2026 (ter.)');
      expect(dialog.textContent).toContain('Paula Mendes');
    });

    // Sem o `'pt'` explícito no template, o dia da semana em português depende
    // só do `LOCALE_ID` da aplicação (issue #254).
    it('should render the weekday in Portuguese from the application locale', () => {
      const celula: HTMLElement = fixture.nativeElement.querySelector('td[data-label="Data"]');
      expect(celula.textContent?.trim()).toBe('05/05/2026 (ter.)');
    });

    it('should call realizar and reload after confirming', () => {
      serviceSpy.realizar.and.returnValue(of({ ...mockAula, realizada: true }));
      component.profissionalSelecionadoPorAula[1] = 5;
      component.solicitarRealizar(1);
      component.confirmarRealizar();
      expect(serviceSpy.realizar).toHaveBeenCalledWith(1, 5);
      expect(serviceSpy.listarPorPaciente).toHaveBeenCalledTimes(2);
      expect(component.confirmarAulaId).toBeNull();
      expect(component.acaoEmAndamento).toBeFalse();
    });

    it('should close dialog when confirmation is cancelled', () => {
      component.profissionalSelecionadoPorAula[1] = 5;
      component.solicitarRealizar(1);
      component.cancelarConfirmacao();
      expect(component.confirmarAulaId).toBeNull();
      expect(serviceSpy.realizar).not.toHaveBeenCalled();
    });

    it('should flag the select and not open dialog when profissional is missing', () => {
      component.profissionalSelecionadoPorAula[1] = null;
      component.solicitarRealizar(1);
      expect(component.erro).toBe('Selecione um profissional para marcar a aula como realizada.');
      expect(component.selectInvalidoPorAula[1]).toBeTrue();
      expect(component.confirmarAulaId).toBeNull();
      expect(serviceSpy.realizar).not.toHaveBeenCalled();
    });

    it('should clear the invalid flag and erro when a profissional is selected', () => {
      component.profissionalSelecionadoPorAula[1] = null;
      component.solicitarRealizar(1);
      expect(component.selectInvalidoPorAula[1]).toBeTrue();

      component.aoSelecionarProfissional(1);
      expect(component.selectInvalidoPorAula[1]).toBeFalse();
      expect(component.erro).toBeNull();
    });

    it('should link the invalid feedback message to the select via aria-describedby', () => {
      component.profissionalSelecionadoPorAula[1] = null;
      component.solicitarRealizar(1);
      fixture.detectChanges();
      const select: HTMLSelectElement = fixture.nativeElement.querySelector('select.form-control-sm');
      const feedback: HTMLElement = fixture.nativeElement.querySelector('.invalid-feedback');
      expect(feedback).toBeTruthy();
      expect(select.getAttribute('aria-invalid')).toBe('true');
      expect(select.getAttribute('aria-describedby')).toBe(feedback.id);
      expect(feedback.id).toBe('profissional-erro-1');
    });

    it('should show sucesso with role status after realizar and clear it after timeout', fakeAsync(() => {
      serviceSpy.realizar.and.returnValue(of({ ...mockAula, realizada: true }));
      component.profissionalSelecionadoPorAula[1] = 5;
      component.solicitarRealizar(1);
      component.confirmarRealizar();
      expect(component.sucesso).toBe('Aula marcada como realizada.');
      fixture.detectChanges();
      const alert = fixture.nativeElement.querySelector('.alert-success');
      expect(alert).toBeTruthy();
      expect(alert.getAttribute('role')).toBe('status');
      tick(4000);
      expect(component.sucesso).toBeNull();
    }));

    it('should set erro when realizar fails', () => {
      serviceSpy.realizar.and.returnValue(throwError(() => new Error('fail')));
      component.profissionalSelecionadoPorAula[1] = 5;
      component.solicitarRealizar(1);
      component.confirmarRealizar();
      expect(component.erro).toBe('Erro ao marcar aula como realizada.');
      expect(component.confirmarAulaId).toBeNull();
      expect(component.acaoEmAndamento).toBeFalse();
    });

    it('should open the remarcar dialog with the current date already filled in', () => {
      component.solicitarRemarcar(mockAula);
      expect(component.remarcarAulaId).toBe(1);
      expect(component.remarcarData).toBe('2026-05-05');
      expect(component.aulaEmRemarcacao).toEqual(mockAula);
      expect(serviceSpy.remarcar).not.toHaveBeenCalled();
    });

    // `tick()` porque o `ngModel` escreve o valor no campo só na microtask
    // seguinte ao primeiro ciclo de detecção.
    it('should render the remarcar dialog with a date field', fakeAsync(() => {
      component.solicitarRemarcar(mockAula);
      fixture.detectChanges();
      tick();

      const input: HTMLInputElement = fixture.nativeElement.querySelector('#remarcarData');
      expect(input).toBeTruthy();
      expect(input.type).toBe('date');
      expect(input.value).toBe('2026-05-05');
    }));

    it('should offer Remarcar only for aulas not yet realizadas', () => {
      const acoes = (): string[] => Array.from(
        fixture.nativeElement.querySelectorAll('td.acoes-cell button')
      ).map(botao => (botao as HTMLButtonElement).textContent?.trim() ?? '');

      expect(acoes()).toContain('Remarcar');

      component.aulas = [{ ...mockAula, realizada: true }];
      fixture.detectChanges();
      expect(acoes()).toEqual([]);
    });

    it('should flag the date field and not call remarcar when the date is empty', () => {
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '';
      component.confirmarRemarcar();
      expect(component.remarcarDataInvalida).toBeTrue();
      expect(component.remarcarAulaId).toBe(1);
      expect(serviceSpy.remarcar).not.toHaveBeenCalled();
    });

    it('should link the date error message to the field via aria-describedby', () => {
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '';
      component.confirmarRemarcar();
      fixture.detectChanges();

      const input: HTMLInputElement = fixture.nativeElement.querySelector('#remarcarData');
      const feedback: HTMLElement = fixture.nativeElement.querySelector('#remarcarDataErro');
      expect(feedback).toBeTruthy();
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe('remarcarDataErro');
    });

    it('should clear the invalid flag when the date changes', () => {
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '';
      component.confirmarRemarcar();
      expect(component.remarcarDataInvalida).toBeTrue();

      component.remarcarData = '2026-05-12';
      component.aoAlterarDataRemarcacao();
      expect(component.remarcarDataInvalida).toBeFalse();
    });

    // A listagem vem ordenada por data e a aula remarcada muda de lugar, então a
    // tela recarrega em vez de trocar o item no array.
    it('should call remarcar and reload the list after confirming', fakeAsync(() => {
      serviceSpy.remarcar.and.returnValue(of({ ...mockAula, data: '2026-05-12' }));
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '2026-05-12';
      component.confirmarRemarcar();

      expect(serviceSpy.remarcar).toHaveBeenCalledWith(1, '2026-05-12', null);
      expect(serviceSpy.listarPorPaciente).toHaveBeenCalledTimes(2);
      expect(component.remarcarAulaId).toBeNull();
      expect(component.acaoEmAndamento).toBeFalse();
      expect(component.sucesso).toBe('Aula remarcada.');
      tick(4000);
    }));

    it('should close the remarcar dialog when cancelled', () => {
      component.solicitarRemarcar(mockAula);
      component.cancelarRemarcar();
      expect(component.remarcarAulaId).toBeNull();
      expect(serviceSpy.remarcar).not.toHaveBeenCalled();
    });

    // O 409 diz por que a data não serve (aula já realizada, paciente com aula no
    // dia) e existe para que se escolha outra ali mesmo — por isso o diálogo fica
    // aberto com a mensagem dentro. O corpo é o `{ erro: ... }` real da API,
    // verificado contra o backend local.
    it('should keep the dialog open with the API message when remarcar is refused', () => {
      serviceSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409,
        error: { erro: 'Paciente já possui aula na data 2026-05-12' }
      })));
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '2026-05-12';
      component.confirmarRemarcar();

      expect(component.remarcarErro).toBe('Paciente já possui aula na data 2026-05-12');
      expect(component.remarcarAulaId).toBe(1);
      expect(component.acaoEmAndamento).toBeFalse();
      // A faixa do topo continua livre: o erro pertence ao diálogo.
      expect(component.erro).toBeNull();
    });

    it('should render the refusal inside the dialog as a live region', () => {
      serviceSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409,
        error: { erro: 'Aula já realizada não pode ser remarcada' }
      })));
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '2026-05-12';
      component.confirmarRemarcar();
      fixture.detectChanges();

      const dialogo: HTMLElement = fixture.nativeElement.querySelector('app-confirmar-dialog');
      const alerta: HTMLElement = dialogo.querySelector('.remarcar-erro')!;
      expect(alerta).toBeTruthy();
      expect(alerta.getAttribute('role')).toBe('alert');
      expect(alerta.textContent?.trim()).toBe('Aula já realizada não pode ser remarcada');
    });

    it('should clear the refusal when the date changes', () => {
      serviceSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409,
        error: { erro: 'Paciente já possui aula na data 2026-05-12' }
      })));
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '2026-05-12';
      component.confirmarRemarcar();
      expect(component.remarcarErro).not.toBeNull();

      component.remarcarData = '2026-05-14';
      component.aoAlterarDataRemarcacao();
      expect(component.remarcarErro).toBeNull();
    });

    // O `color-scheme: light` estava no `:host` e alcançava todo controle nativo
    // descendente, inclusive o campo de data novo, que não tem a ver com ele. Não
    // é o conserto do ícone apagado no tema escuro — esse é global, porque a
    // aplicação não declara `color-scheme` em lugar nenhum; é o que impede o
    // aula-list de ficar de fora quando o conserto global vier.
    it('should scope color-scheme to the select, leaving the date field on the page theme', () => {
      component.solicitarRemarcar(mockAula);
      fixture.detectChanges();
      document.body.appendChild(fixture.nativeElement);

      try {
        const select: HTMLSelectElement = fixture.nativeElement.querySelector('select.form-control-sm');
        const data: HTMLInputElement = fixture.nativeElement.querySelector('#remarcarData');
        expect(getComputedStyle(select).colorScheme).toBe('light');
        expect(getComputedStyle(data).colorScheme).not.toBe('light');
      } finally {
        document.body.removeChild(fixture.nativeElement);
      }
    });

    // No modo card (≤640px) as duas ações empilham em largura total; lado a lado
    // ficariam estreitas demais para o alvo de toque. Em iframe de largura fixa,
    // como as demais regressões de breakpoint desta suíte: a janela do Karma é
    // sempre larga e o ramo mobile ficaria sem teste efetivo.
    it('should stack the row actions only in card mode', () => {
      document.body.appendChild(fixture.nativeElement);

      [375, 1200].forEach(largura => {
        const viewport = renderizarEmViewport(fixture.nativeElement, largura);

        try {
          // `.table .acoes`, e não `.acoes`: o `page-header` tem um contêiner de
          // mesma classe, que vem antes no DOM e não é o alvo desta regra.
          const acoes: HTMLElement = fixture.nativeElement.querySelector('.table .acoes');
          expect(viewport.janela.getComputedStyle(acoes).flexDirection)
            .withContext(`ações em ${largura}px`)
            .toBe(largura === 375 ? 'column' : 'row');
        } finally {
          viewport.destruir();
        }
      });

      document.body.removeChild(fixture.nativeElement);
    });

    it('should fall back to a generic message when remarcar fails without a body', () => {
      serviceSpy.remarcar.and.returnValue(throwError(() => new Error('fail')));
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '2026-05-12';
      component.confirmarRemarcar();
      expect(component.remarcarErro).toBe('Erro ao remarcar aula.');
    });

    // O campo nativo aceita ano de até seis dígitos; sem esta guarda o valor
    // seguiria para a API e voltaria como 400 "Dados inválidos".
    it('should reject a malformed date without calling the API', () => {
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '20261-05-12';
      component.confirmarRemarcar();

      expect(component.remarcarDataInvalida).toBeTrue();
      expect(serviceSpy.remarcar).not.toHaveBeenCalled();
      expect(component.remarcarAulaId).toBe(1);
    });

    it('should move focus to the date field when it is rejected', () => {
      component.solicitarRemarcar(mockAula);
      fixture.detectChanges();

      const input: HTMLInputElement = fixture.nativeElement.querySelector('#remarcarData');
      const focusSpy = spyOn(input, 'focus');
      component.remarcarData = '';
      component.confirmarRemarcar();

      expect(focusSpy).toHaveBeenCalled();
    });

    // O diálogo abre com a data atual e o foco no botão de confirmar: um Enter
    // distraído mandaria um PATCH que a API trata como no-op, mais o recarregamento.
    it('should close without calling the API when the date is unchanged', () => {
      component.solicitarRemarcar(mockAula);
      component.confirmarRemarcar();

      expect(serviceSpy.remarcar).not.toHaveBeenCalled();
      expect(serviceSpy.listarPorPaciente).toHaveBeenCalledTimes(1);
      expect(component.remarcarAulaId).toBeNull();
    });

    // Sem `markForCheck` o diálogo ficaria congelado no estado "processando" até
    // a resposta do recarregamento chegar.
    it('should mark for check as soon as remarcar succeeds, before the reload resolves', () => {
      const recarga = new Subject<AulaResponseDTO[]>();
      serviceSpy.remarcar.and.returnValue(of({ ...mockAula, data: '2026-05-12' }));
      serviceSpy.listarPorPaciente.and.returnValue(recarga.asObservable());

      const cdr = (component as unknown as { cdr: ChangeDetectorRef }).cdr;
      component.solicitarRemarcar(mockAula);
      component.remarcarData = '2026-05-12';
      const markForCheckSpy = spyOn(cdr, 'markForCheck');
      component.confirmarRemarcar();

      expect(component.remarcarAulaId).toBeNull();
      expect(markForCheckSpy).toHaveBeenCalled();
      recarga.complete();
    });

    // A shorthand `background` do `.form-control-sm` local zerava o
    // `background-image` do global e, com `appearance: none` já aplicado, o
    // campo ficava sem seta alguma. O recuo também é menor que o do campo
    // padrão, senão os 36px comeriam a largura útil do texto (issue #200).
    it('should keep the custom chevron on the small select with its own right padding (issue #200)', () => {
      document.body.appendChild(fixture.nativeElement);

      try {
        const select: HTMLSelectElement = fixture.nativeElement.querySelector('select.form-control-sm');
        const estilo = getComputedStyle(select);

        expect(estilo.backgroundImage).not.toBe('none');
        expect(estilo.backgroundSize).toBe('12px 8px');
        expect(estilo.paddingRight).toBe('26px');
      } finally {
        document.body.removeChild(fixture.nativeElement);
      }
    });

    // A tabela e as linhas tinham fundo próprio no SCSS local, cobrindo as
    // sombras que o `.table-wrap` pinta para sinalizar o scroll horizontal; no
    // modo card (≤640px) a linha volta a ser uma superfície elevada (issue
    // #164).
    it('should let the scroll shadows of the wrapper show through the table (issue #164)', () => {
      document.body.appendChild(fixture.nativeElement);

      try {
        const tabela: HTMLElement = fixture.nativeElement.querySelector('table.table');
        expect(getComputedStyle(tabela).backgroundColor).toBe('rgba(0, 0, 0, 0)');
      } finally {
        document.body.removeChild(fixture.nativeElement);
      }
    });

    it('should elevate each row only in card mode (issue #164)', () => {
      document.body.appendChild(fixture.nativeElement);

      // Em iframe de largura fixa: a janela do Karma é sempre larga e o ramo
      // mobile ficaria sem teste efetivo.
      [375, 1200].forEach(largura => {
        const viewport = renderizarEmViewport(fixture.nativeElement, largura);

        try {
          const linha: HTMLElement = fixture.nativeElement.querySelector('tbody tr');
          // No modo card cada linha é um card sobre o fundo da página; no modo
          // tabela ela é transparente para não cobrir as sombras do wrapper.
          expect(viewport.janela.getComputedStyle(linha).backgroundColor)
            .withContext(`linha em ${largura}px`)
            .toBe(largura === 375 ? 'rgb(255, 255, 255)' : 'rgba(0, 0, 0, 0)');
        } finally {
          viewport.destruir();
        }
      });

      document.body.removeChild(fixture.nativeElement);
    });

    // O contêiner só é parada de tabulação onde de fato rola: no modo card
    // (≤640px) ele não tem scroll horizontal e um tab stop ali não levaria a
    // lugar nenhum (issue #164).
    it('should expose the scroll region only outside card mode (issue #164)', () => {
      // Modo tabela: a fixture do beforeEach, na janela larga do Karma.
      const wrap: HTMLElement = fixture.nativeElement.querySelector('.table-wrap');
      expect(wrap.getAttribute('tabindex')).toBe('0');
      expect(wrap.getAttribute('role')).toBe('region');
      expect(wrap.getAttribute('aria-label')).toBe('Lista de aulas');

      // Modo card: nova fixture com o media query casando, que é como o
      // componente decide em produção.
      spyOn(window, 'matchMedia').and.returnValue({
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined
      } as unknown as MediaQueryList);
      const fixtureCard = TestBed.createComponent(AulaListComponent);
      fixtureCard.detectChanges();

      const wrapCard: HTMLElement = fixtureCard.nativeElement.querySelector('.table-wrap');
      expect(wrapCard.getAttribute('tabindex')).toBeNull();
      expect(wrapCard.getAttribute('role')).toBeNull();
      expect(wrapCard.getAttribute('aria-label')).toBeNull();
      fixtureCard.destroy();
    });

    it('should track the card mode media query and drop the listener on destroy (issue #164)', () => {
      const ouvintes: ((evento: MediaQueryListEvent) => void)[] = [];
      const consulta = {
        matches: true,
        addEventListener: (_: string, ouvinte: (evento: MediaQueryListEvent) => void) => ouvintes.push(ouvinte),
        removeEventListener: (_: string, ouvinte: (evento: MediaQueryListEvent) => void) =>
          ouvintes.splice(ouvintes.indexOf(ouvinte), 1)
      } as unknown as MediaQueryList;
      spyOn(window, 'matchMedia').and.returnValue(consulta);

      const outraFixture = TestBed.createComponent(AulaListComponent);
      outraFixture.detectChanges();

      expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 640px)');
      expect(outraFixture.componentInstance.modoCard).toBeTrue();

      ouvintes[0]({ matches: false } as MediaQueryListEvent);
      expect(outraFixture.componentInstance.modoCard).toBeFalse();

      outraFixture.destroy();
      expect(ouvintes.length).toBe(0);
    });

    describe('horário (issue #266)', () => {
      const aulaComHorario: AulaResponseDTO = { ...mockAula, horario: '08:00:00' };

      function celulaHorario(): string {
        return (fixture.nativeElement.querySelector('td[data-label="Horário"]') as HTMLElement).textContent!.trim();
      }

      it('should show the class time as HH:mm', () => {
        serviceSpy.listarPorPaciente.and.returnValue(of([aulaComHorario]));
        component.carregar();
        fixture.detectChanges();

        expect(celulaHorario()).toBe('08:00');
      });

      it('should say so when the class has no time', () => {
        expect(celulaHorario()).toBe('Sem horário');
      });

      it('should open the remarcar dialog with the current time filled in', () => {
        component.solicitarRemarcar(aulaComHorario);
        expect(component.remarcarHorario).toBe('08:00');
      });

      it('should send the new time when only the time changes', () => {
        serviceSpy.remarcar.and.returnValue(of({ ...aulaComHorario, horario: '18:00:00' }));
        component.aulas = [aulaComHorario];
        component.solicitarRemarcar(aulaComHorario);
        component.remarcarHorario = '18:00';
        component.confirmarRemarcar();

        expect(serviceSpy.remarcar).toHaveBeenCalledWith(1, '2026-05-05', '18:00');
      });

      // Vazio mantém o horário atual na API; trocar só a data não o apaga.
      it('should not send a time when the field is cleared', () => {
        serviceSpy.remarcar.and.returnValue(of({ ...aulaComHorario, data: '2026-05-12' }));
        component.aulas = [aulaComHorario];
        component.solicitarRemarcar(aulaComHorario);
        component.remarcarData = '2026-05-12';
        component.remarcarHorario = '';
        component.confirmarRemarcar();

        expect(serviceSpy.remarcar).toHaveBeenCalledWith(1, '2026-05-12', null);
      });

      it('should close without calling the API when date and time are unchanged', () => {
        component.aulas = [aulaComHorario];
        component.solicitarRemarcar(aulaComHorario);
        component.confirmarRemarcar();

        expect(serviceSpy.remarcar).not.toHaveBeenCalled();
        expect(component.remarcarAulaId).toBeNull();
      });

      it('should keep the dialog open with the capacity refusal', () => {
        serviceSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({
          status: 409,
          error: { detail: 'Profissional Paula Mendes já atende 3 aula(s) em 2026-05-05 às 18:00; a capacidade por horário é 3' }
        })));
        component.aulas = [aulaComHorario];
        component.solicitarRemarcar(aulaComHorario);
        component.remarcarHorario = '18:00';
        component.confirmarRemarcar();

        expect(component.remarcarErro).toContain('capacidade por horário é 3');
        expect(component.remarcarAulaId).toBe(1);
      });
    });

    describe('feriado (issue #299)', () => {
      function statusDasLinhas(): string[][] {
        return Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody td[data-label="Status"]'))
          .map(td => Array.from(td.querySelectorAll('.badge')).map(b => b.textContent?.trim() ?? ''));
      }

      it('should add the holiday badge next to the done status, only on holiday classes', () => {
        serviceSpy.listarPorPaciente.and.returnValue(of([
          { ...mockAula, id: 1, realizada: true, feriado: true, profissionalId: 5, profissionalNome: 'Paula Mendes' },
          { ...mockAula, id: 2, realizada: true, feriado: false, profissionalId: 5, profissionalNome: 'Paula Mendes' },
          { ...mockAula, id: 3 }
        ]));
        component.carregar();
        fixture.detectChanges();

        expect(statusDasLinhas()).toEqual([['Realizada', 'Feriado'], ['Realizada'], ['Pendente']]);
        expect(fixture.nativeElement.querySelector('.badge-feriado').classList).toContain('badge--info');
      });
    });

    describe('aula reservada (issue #321)', () => {
      const reservada: AulaResponseDTO = {
        ...mockAula, id: 7, pagamentoId: 3, data: '2026-12-14', horario: '08:00:00', realizada: true, reservada: true,
        profissionalId: 5, profissionalNome: 'Paula Mendes', sessaoId: null, temEvolucao: false
      };
      const cobranca: PagamentoResponseDTO = {
        ...mockPagamento, id: 3, valor: 355, status: 'PAGO', aulasPacote: 8, aulasReservadas: 3, percentualReserva: 70,
        reservaInicio: '2026-12-14', reservaFim: '2026-12-21'
      };
      const complemento: PagamentoResponseDTO = {
        ...mockPagamento, id: 9, valor: 15, tipo: 'COMPLEMENTO', dataVencimento: '2026-12-11',
        periodoInicio: '2026-12-14', periodoFim: '2026-12-14'
      };

      function carregarComo(papeis: UserRole[]): void {
        spyOn(TestBed.inject(AuthService), 'hasAnyRole')
          .and.callFake((aceitos: readonly UserRole[]) => aceitos.some(papel => papeis.includes(papel)));
        pagamentoServiceSpy.buscar.and.returnValue(of(cobranca));
        serviceSpy.listarPorPaciente.and.returnValue(of([reservada, { ...mockAula, id: 8 }]));
        component.carregar();
        fixture.detectChanges();
      }

      const el = () => fixture.nativeElement as HTMLElement;
      const botoesConverter = () => Array.from(el().querySelectorAll<HTMLButtonElement>('.converter-btn'));
      const linha = (i: number) => el().querySelectorAll<HTMLElement>('tbody tr')[i];

      it('should show "Reservada" instead of "Realizada", without the atendimento state nor actions to realize', () => {
        carregarComo(['RECEPCAO']);
        const status = linha(0).querySelector('td[data-label="Status"]')!;
        expect(Array.from(status.querySelectorAll('.badge')).map(b => b.textContent?.trim())).toEqual(['Reservada']);
        expect(status.querySelector('.badge-reservada')?.classList).toContain('badge--warning');
        expect(linha(0).textContent).not.toContain('Marcar como Realizada');
        expect(linha(0).querySelector('a.atender-btn')).toBeNull();
        // Gera repasse: o profissional ainda pode ser trocado.
        expect(linha(0).querySelector('td[data-label="Profissional"] select')).not.toBeNull();
      });

      it('should offer "Converter em aula" only to the billing roles', () => {
        carregarComo(['PROFISSIONAL']);
        expect(botoesConverter().length).toBe(0);
      });

      it('should show the estimated complement and convert leaving the value to the API', () => {
        carregarComo(['RECEPCAO']);
        serviceSpy.converterReserva.and.returnValue(of({ aula: { ...reservada, realizada: false, reservada: false }, complemento }));
        expect(botoesConverter().length).toBe(1);
        expect(botoesConverter()[0].getAttribute('aria-label')).toContain('14/12/2026');

        botoesConverter()[0].click();
        fixture.detectChanges();
        expect(pagamentoServiceSpy.buscar).toHaveBeenCalledWith(3);
        expect(el().querySelector('[data-testid="complemento-sugerido"]')?.textContent).toMatch(/R\$\s?15,00/);

        component.confirmarConverter();
        fixture.detectChanges();

        expect(serviceSpy.converterReserva).toHaveBeenCalledOnceWith(7, null);
        expect(component.converterAula).toBeNull();
        expect(el().querySelector('.alert-success')?.textContent?.replace(/\s+/g, ' '))
          .toMatch(/Aula de 14\/12\/2026 convertida\. Cobrança complementar de R\$\s?15,00 criada, com vencimento em 11\/12\/2026\./);
      });

      it('should send a typed complement and reject zero', () => {
        carregarComo(['FINANCEIRO']);
        serviceSpy.converterReserva.and.returnValue(of({ aula: reservada, complemento }));
        component.solicitarConverter(reservada);
        component.converterValor = 0;
        component.confirmarConverter();
        expect(component.converterValorInvalido).toBeTrue();
        expect(serviceSpy.converterReserva).not.toHaveBeenCalled();

        component.converterValor = 12.5;
        component.confirmarConverter();
        expect(serviceSpy.converterReserva).toHaveBeenCalledOnceWith(7, 12.5);
      });

      it('should keep the dialog open with the API message on 409', () => {
        carregarComo(['ADMIN']);
        serviceSpy.converterReserva.and.returnValue(throwError(() => new HttpErrorResponse({
          status: 409, error: { detail: 'Profissional Paula Mendes já atende 3 aula(s) em 2026-12-14 às 08:00' }
        })));
        component.solicitarConverter(reservada);
        component.confirmarConverter();
        fixture.detectChanges();
        expect(component.converterAula).not.toBeNull();
        expect(el().querySelector('.converter-erro')?.textContent).toContain('já atende 3 aula(s)');
      });
    });

    describe('atendimento (issue #303)', () => {
      const aulas: AulaResponseDTO[] = [
        { ...mockAula, id: 1, data: '2026-05-05', horario: '08:00:00', sessaoId: null, temEvolucao: false },
        { ...mockAula, id: 2, data: '2026-05-06', realizada: true, profissionalId: 5, sessaoId: 30, temEvolucao: false },
        { ...mockAula, id: 3, data: '2026-05-07', realizada: true, profissionalId: 5, sessaoId: 31, temEvolucao: true },
        { ...mockAula, id: 4, data: '2026-05-08', realizada: true, feriado: true, sessaoId: null, temEvolucao: false }
      ];

      function carregarComo(papeis: UserRole[]): void {
        spyOn(TestBed.inject(AuthService), 'hasAnyRole')
          .and.callFake((aceitos: readonly UserRole[]) => aceitos.some(papel => papeis.includes(papel)));
        serviceSpy.listarPorPaciente.and.returnValue(of(aulas));
        component.carregar();
        fixture.detectChanges();
      }

      function linksAtender(): HTMLAnchorElement[] {
        return Array.from(fixture.nativeElement.querySelectorAll('tbody a.atender-btn'));
      }

      it('should show the open payment only to who accesses the charges (issue #347)', () => {
        const status = ['PENDENTE', 'VENCIDO', 'PAGO', undefined] as const;
        aulas.forEach((aula, i) => (aula.statusPagamento = status[i]));
        const selos = () => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody tr'))
          .map(tr => tr.querySelector('.badge-pagamento')?.textContent?.trim() ?? null);

        const papeis: UserRole[] = ['RECEPCAO'];
        carregarComo(papeis);
        expect(selos()).toEqual(['Pagamento pendente', 'Pagamento vencido', null, null]);

        papeis[0] = 'PROFISSIONAL';
        component.carregar();
        fixture.detectChanges();
        expect(selos()).toEqual([null, null, null, null]);
      });

      it('should show the atendimento state of each class, except the holiday one', () => {
        carregarComo([]);

        const badges = Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('tbody td[data-label="Status"]'))
          .map(td => td.querySelector('.badge-atendimento')?.textContent?.trim() ?? null);
        expect(badges).toEqual(['Sem atendimento', 'Sem evolução', 'Evoluída', null]);
        const evoluida = fixture.nativeElement.querySelectorAll('.badge-atendimento')[2] as HTMLElement;
        expect(evoluida.classList).toContain('badge--success');
        expect(evoluida.getAttribute('title')).toBe('Atendimento com evolução registrada');
      });

      it('should link every non-holiday class to its atendimento for PROFISSIONAL', () => {
        carregarComo(['PROFISSIONAL']);

        const links = linksAtender();
        expect(links.map(a => a.textContent?.trim())).toEqual(['Atender', 'Evoluir', 'Ver atendimento']);
        expect(links.map(a => a.getAttribute('href'))).toEqual([
          '/aulas/1/atendimento', '/aulas/2/atendimento', '/aulas/3/atendimento'
        ]);
        expect(links[0].getAttribute('aria-label')).toBe('Atender: aula de 05/05/2026 às 08:00');
        expect(links[1].getAttribute('aria-label')).toBe('Evoluir: aula de 06/05/2026');
      });

      it('should keep the pending actions next to the atendimento link', () => {
        carregarComo(['ADMIN']);

        const acoes = fixture.nativeElement.querySelector('tbody tr .acoes') as HTMLElement;
        expect(Array.from(acoes.children).map(e => e.textContent?.trim()))
          .toEqual(['Atender', 'Marcar como Realizada', 'Remarcar']);
      });

      it('should not offer the atendimento to RECEPCAO', () => {
        carregarComo(['RECEPCAO']);

        expect(linksAtender().length).toBe(0);
        // A aula realizada da recepção continua sem ações.
        const linhas = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>;
        expect(linhas[1].querySelector('.acoes')).toBeNull();
      });
    });

    describe('atribuir profissional (issue #266)', () => {
      function botaoAtribuir(): HTMLButtonElement | null {
        return fixture.nativeElement.querySelector('.atribuir-btn');
      }

      it('should offer to save only when the choice differs from the saved profissional', () => {
        expect(botaoAtribuir()).toBeNull();

        component.profissionalSelecionadoPorAula[1] = 5;
        fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
        fixture.detectChanges();

        expect(botaoAtribuir()?.textContent?.trim()).toBe('Atribuir');
      });

      it('should save the profissional without marking the class as done', fakeAsync(() => {
        serviceSpy.atribuirProfissional.and.returnValue(of({ ...mockAula, profissionalId: 5, profissionalNome: 'Paula Mendes' }));
        component.profissionalSelecionadoPorAula[1] = 5;
        component.atribuirProfissional(mockAula);

        expect(serviceSpy.atribuirProfissional).toHaveBeenCalledWith(1, 5);
        expect(serviceSpy.realizar).not.toHaveBeenCalled();
        expect(component.aulas[0].profissionalId).toBe(5);
        expect(component.profissionalAlterado(component.aulas[0])).toBeFalse();
        expect(component.atribuicaoFeedback).toEqual({ aulaId: 1, texto: 'Profissional atribuído.', erro: false });
        // Nada na faixa do topo: ela fica fora da tela com a lista rolada.
        expect(component.sucesso).toBeNull();
        tick(4000);
        expect(component.atribuicaoFeedback).toBeNull();
      }));

      it('should unlink when the choice goes back to none', fakeAsync(() => {
        const atribuida: AulaResponseDTO = { ...mockAula, profissionalId: 5, profissionalNome: 'Paula Mendes' };
        serviceSpy.atribuirProfissional.and.returnValue(of({ ...mockAula, profissionalId: null, profissionalNome: null }));
        component.aulas = [atribuida];
        component.profissionalSelecionadoPorAula[1] = null;
        component.atribuirProfissional(atribuida);

        expect(serviceSpy.atribuirProfissional).toHaveBeenCalledWith(1, null);
        expect(component.atribuicaoFeedback?.texto).toBe('Profissional desvinculado.');
        tick(4000);
      }));

      // O 409 diz que o horário do profissional está lotado; a escolha fica no
      // select para a recepção decidir ali mesmo.
      it('should show the capacity refusal and keep the choice', () => {
        serviceSpy.atribuirProfissional.and.returnValue(throwError(() => new HttpErrorResponse({
          status: 409,
          error: { detail: 'Profissional Paula Mendes já atende 3 aula(s) em 2026-05-05 às 08:00; a capacidade por horário é 3' }
        })));
        component.profissionalSelecionadoPorAula[1] = 5;
        component.atribuirProfissional(mockAula);

        expect(component.atribuicaoFeedback?.erro).toBeTrue();
        expect(component.atribuicaoFeedback?.texto).toContain('capacidade por horário é 3');
        expect(component.erro).toBeNull();
        expect(component.profissionalSelecionadoPorAula[1]).toBe(5);
        expect(component.acaoEmAndamento).toBeFalse();
      });

      // A recusa precisa estar ao lado do select, e não na faixa do topo, que
      // sai do viewport quando a lista está rolada até a aula.
      it('should render the refusal in the row, linked to the select', () => {
        serviceSpy.atribuirProfissional.and.returnValue(throwError(() => new HttpErrorResponse({
          status: 409,
          error: { detail: 'Profissional Paula Mendes já atende 3 aula(s) em 2026-05-05 às 08:00; a capacidade por horário é 3' }
        })));
        component.profissionalSelecionadoPorAula[1] = 5;
        component.atribuirProfissional(mockAula);
        fixture.detectChanges();

        const linha = fixture.nativeElement.querySelector('tbody tr') as HTMLElement;
        const feedback = linha.querySelector('#atribuicao-1') as HTMLElement;
        const select = linha.querySelector('select') as HTMLSelectElement;
        expect(feedback.getAttribute('role')).toBe('alert');
        expect(feedback.textContent).toContain('capacidade por horário é 3');
        expect(select.getAttribute('aria-describedby')).toBe('atribuicao-1');
        expect(select.getAttribute('aria-invalid')).toBe('true');
        expect(fixture.nativeElement.querySelector('.alert-danger')).toBeNull();
      });

      it('should clear the refusal when another profissional is chosen', () => {
        serviceSpy.atribuirProfissional.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'lotado' } })));
        component.profissionalSelecionadoPorAula[1] = 5;
        component.atribuirProfissional(mockAula);

        component.aoSelecionarProfissional(1);

        expect(component.atribuicaoFeedback).toBeNull();
      });

      it('should announce the success in the row as a status', fakeAsync(() => {
        serviceSpy.atribuirProfissional.and.returnValue(of({ ...mockAula, profissionalId: 5, profissionalNome: 'Paula Mendes' }));
        component.profissionalSelecionadoPorAula[1] = 5;
        component.atribuirProfissional(mockAula);
        fixture.detectChanges();

        const feedback = fixture.nativeElement.querySelector('#atribuicao-1') as HTMLElement;
        expect(feedback.getAttribute('role')).toBe('status');
        expect(feedback.textContent?.trim()).toBe('Profissional atribuído.');
        tick(4000);
      }));

      it('should not call the API when the choice is unchanged', () => {
        component.atribuirProfissional(mockAula);
        expect(serviceSpy.atribuirProfissional).not.toHaveBeenCalled();
      });
    });

    // Issue #333: o aviso pede confirmação, não bloqueia.
    describe('conflito com bloqueio do fisio', () => {
      const ocorrencia = (dados: Partial<BloqueioAgendaOcorrenciaDTO> = {}): BloqueioAgendaOcorrenciaDTO => ({
        bloqueioId: 7, data: '2026-05-12', horaInicio: null, horaFim: null, diaInteiro: true,
        profissionalId: 5, profissionalNome: 'Paula Mendes', motivo: 'Curso', tipo: 'OUTRO', recorrente: false,
        ...dados
      });
      const atribuida: AulaResponseDTO = { ...mockAula, profissionalId: 5, profissionalNome: 'Paula Mendes' };

      it('should warn on the first remarcar click and proceed on the second', fakeAsync(() => {
        bloqueioServiceSpy.listarOcorrencias.and.returnValue(of([ocorrencia()]));
        serviceSpy.remarcar.and.returnValue(of({ ...atribuida, data: '2026-05-12' }));
        component.aulas = [atribuida];
        component.solicitarRemarcar(atribuida);
        component.remarcarData = '2026-05-12';

        component.confirmarRemarcar();
        expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalledWith('2026-05-12', '2026-05-12', 5);
        expect(serviceSpy.remarcar).not.toHaveBeenCalled();
        expect(component.remarcarConflito)
          .toBe('Paula Mendes bloqueou este horário: Curso — 12/05/2026, dia inteiro.');

        component.confirmarRemarcar();
        expect(serviceSpy.remarcar).toHaveBeenCalledWith(1, '2026-05-12', null);
        tick(4000);
      }));

      it('should ignore the studio blocks and a time range off the class time', fakeAsync(() => {
        bloqueioServiceSpy.listarOcorrencias.and.returnValue(of([
          ocorrencia({ profissionalId: null, profissionalNome: null }),
          ocorrencia({ diaInteiro: false, horaInicio: '18:00:00', horaFim: '19:00:00' })
        ]));
        serviceSpy.remarcar.and.returnValue(of({ ...atribuida, data: '2026-05-12' }));
        component.aulas = [{ ...atribuida, horario: '08:00:00' }];
        component.solicitarRemarcar(component.aulas[0]);
        component.remarcarData = '2026-05-12';

        component.confirmarRemarcar();

        expect(component.remarcarConflito).toBeNull();
        expect(serviceSpy.remarcar).toHaveBeenCalledWith(1, '2026-05-12', '08:00');
        tick(4000);
      }));

      it('should ask before assigning a professional who blocked the class day', fakeAsync(() => {
        bloqueioServiceSpy.listarOcorrencias.and.returnValue(of([ocorrencia({ data: '2026-05-05' })]));
        serviceSpy.atribuirProfissional.and.returnValue(of(atribuida));
        component.profissionalSelecionadoPorAula[1] = 5;

        component.atribuirProfissional(mockAula);
        expect(serviceSpy.atribuirProfissional).not.toHaveBeenCalled();
        expect(component.conflitoAtribuicao?.texto).toBe('Curso — 05/05/2026, dia inteiro');
        expect(component.nomeDoConflitoAtribuicao).toBe('Paula Mendes');

        component.confirmarAtribuicaoComConflito();
        expect(serviceSpy.atribuirProfissional).toHaveBeenCalledWith(1, 5);
        expect(component.conflitoAtribuicao).toBeNull();
        tick(4000);
      }));

      it('should keep the choice unsaved when the warning is cancelled', () => {
        bloqueioServiceSpy.listarOcorrencias.and.returnValue(of([ocorrencia({ data: '2026-05-05' })]));
        component.profissionalSelecionadoPorAula[1] = 5;
        component.atribuirProfissional(mockAula);

        component.cancelarAtribuicaoComConflito();

        expect(serviceSpy.atribuirProfissional).not.toHaveBeenCalled();
        expect(component.conflitoAtribuicao).toBeNull();
      });

      it('should not block the assignment when the blocks request fails', fakeAsync(() => {
        bloqueioServiceSpy.listarOcorrencias.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        serviceSpy.atribuirProfissional.and.returnValue(of(atribuida));
        component.profissionalSelecionadoPorAula[1] = 5;

        component.atribuirProfissional(mockAula);

        expect(serviceSpy.atribuirProfissional).toHaveBeenCalledWith(1, 5);
        tick(4000);
      }));
    });

    it('should set an aria-label on the profissional select', () => {
      const select: HTMLSelectElement = fixture.nativeElement.querySelector('select.form-control-sm');
      expect(select.getAttribute('aria-label')).toBe('Profissional responsável pela aula de 05/05/2026');
    });

    it('should include the horário in the profissional select aria-label when the aula has one', () => {
      serviceSpy.listarPorPaciente.and.returnValue(of([{ ...mockAula, horario: '08:00:00' }]));
      component.carregar();
      fixture.detectChanges();
      const select: HTMLSelectElement = fixture.nativeElement.querySelector('select.form-control-sm');
      expect(select.getAttribute('aria-label')).toBe('Profissional responsável pela aula de 05/05/2026 às 08:00');
    });

    it('should show a hint explaining the disabled button when there are no profissionais', () => {
      component.profissionais = [];
      fixture.detectChanges();
      const hint = fixture.nativeElement.querySelector('.field-hint');
      expect(hint).toBeTruthy();
      expect(hint.textContent).toContain('Cadastre um profissional ativo para confirmar aulas');
      const button: HTMLButtonElement = fixture.nativeElement.querySelector('td .btn-secondary');
      expect(button.disabled).toBeTrue();
    });
  });

  describe('when route has pagamentoId', () => {
    let component: AulaListComponent;
    let fixture: ComponentFixture<AulaListComponent>;
    let serviceSpy: jasmine.SpyObj<AulaService>;
    let pagamentoServiceSpy: jasmine.SpyObj<PagamentoService>;
    let profissionalServiceSpy: jasmine.SpyObj<ProfissionalService>;
    let bloqueioServiceSpy: jasmine.SpyObj<BloqueioAgendaService>;

    beforeEach(async () => {
      serviceSpy = jasmine.createSpyObj('AulaService', ['listarPorPaciente', 'listarPorPagamento', 'realizar', 'remarcar', 'atribuirProfissional']);
      pagamentoServiceSpy = jasmine.createSpyObj('PagamentoService', ['buscar']);
      profissionalServiceSpy = jasmine.createSpyObj('ProfissionalService', ['listar']);
      bloqueioServiceSpy = jasmine.createSpyObj('BloqueioAgendaService', ['listarOcorrencias']);
      bloqueioServiceSpy.listarOcorrencias.and.returnValue(of([]));
      serviceSpy.listarPorPagamento.and.returnValue(of([mockAula]));
      pagamentoServiceSpy.buscar.and.returnValue(of(mockPagamento));
      profissionalServiceSpy.listar.and.returnValue(of(mockProfissionalPage));

      await TestBed.configureTestingModule({
        imports: [AulaListComponent, RouterTestingModule],
        providers: [
          provideLocalePtBr(),
          { provide: AulaService, useValue: serviceSpy },
          { provide: PagamentoService, useValue: pagamentoServiceSpy },
          { provide: ProfissionalService, useValue: profissionalServiceSpy },
          { provide: BloqueioAgendaService, useValue: bloqueioServiceSpy },
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: (key: string) => key === 'pagamentoId' ? '1' : null } } } }
        ]
      }).compileComponents();

      fixture = TestBed.createComponent(AulaListComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    });

    it('should fetch payment to resolve pacienteId then load aulas', () => {
      expect(pagamentoServiceSpy.buscar).toHaveBeenCalledWith(1);
      expect(serviceSpy.listarPorPagamento).toHaveBeenCalledWith(1);
      expect(profissionalServiceSpy.listar).toHaveBeenCalledWith(0, 100);
      expect(component.pacienteId).toBe(10);
      expect(component.titulo).toBe('Aulas do Pagamento');
    });

    it('should show the payment reference and paciente name as subtitle', () => {
      expect(component.subtitulo).toBe('Pagamento #1 · Ana Silva');
      const subtitle: HTMLElement = fixture.nativeElement.querySelector('.page-header .page-subtitle');
      expect(subtitle).toBeTruthy();
      expect(subtitle.textContent?.trim()).toBe('Pagamento #1 · Ana Silva');
    });

    function recarregar(pagamento: PagamentoResponseDTO, aulas: AulaResponseDTO[]): void {
      pagamentoServiceSpy.buscar.and.returnValue(of(pagamento));
      serviceSpy.listarPorPagamento.and.returnValue(of(aulas));
      component.ngOnInit();
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();
    }

    // Pacote do pagamento (carlessopilatesapi#243): realizadas contadas na lista.
    it('should show how many classes of the package were done', () => {
      recarregar({ ...mockPagamento, aulasPacote: 8, aulasRealizadas: 1 }, [
        { ...mockAula, id: 1, realizada: true, profissionalId: 5 },
        { ...mockAula, id: 2, realizada: true, feriado: true, profissionalId: 5 },
        { ...mockAula, id: 3 }
      ]);

      expect(fixture.nativeElement.querySelector('.pacote-resumo')?.textContent?.trim())
        .toBe('2 de 8 aulas realizadas no pacote deste pagamento.');
    });

    it('should not show the package summary with the older API', () => {
      expect(component.resumoPacote).toBeNull();
      expect(fixture.nativeElement.querySelector('.pacote-resumo')).toBeNull();
    });

    // Issue #300: aula gerada sem profissional por lotação ou indisponibilidade.
    it('should warn about the classes generated without a professional, counting the list', () => {
      recarregar({ ...mockPagamento, aulasSemProfissional: 2 }, [
        { ...mockAula, id: 1 },
        { ...mockAula, id: 2 },
        { ...mockAula, id: 3, profissionalId: 5, profissionalNome: 'Paula Mendes' }
      ]);

      const aviso = fixture.nativeElement.querySelector('.alert-warning') as HTMLElement;
      expect(aviso.textContent).toContain('2 aulas deste pagamento ficaram sem profissional');

      // Atribuir na própria tela faz o aviso diminuir sem buscar o pagamento de novo.
      component.aulas = component.aulas.map(aula => aula.id === 1 ? { ...aula, profissionalId: 5 } : aula);
      expect(component.aulasSemProfissional).toBe(1);
      component.aulas = component.aulas.map(aula => ({ ...aula, profissionalId: 5 }));
      expect(component.aulasSemProfissional).toBe(0);
    });

    // carlessopilatesapi#244: a aula de feriado é realizada, mas o profissional
    // só define o repasse, então ela aceita a atribuição e entra no aviso.
    it('should let a holiday class without a professional be assigned, unlike a regular done class', () => {
      recarregar({ ...mockPagamento, aulasSemProfissional: 1 }, [
        { ...mockAula, id: 1, realizada: true, feriado: true },
        { ...mockAula, id: 2, realizada: true, feriado: false, profissionalNome: 'Paula Mendes', profissionalId: 5 }
      ]);

      expect(component.aulasSemProfissional).toBe(1);
      const linhas = fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLElement>;
      expect(linhas[0].querySelector('td[data-label="Profissional"] select')).not.toBeNull();
      expect(linhas[1].querySelector('td[data-label="Profissional"] select')).toBeNull();
      expect(linhas[1].querySelector('td[data-label="Profissional"]')?.textContent?.trim()).toBe('Paula Mendes');
      // Sem as ações da aula pendente: a de feriado não é remarcada nem realizada de novo.
      expect(linhas[0].querySelector('.acoes')).toBeNull();
    });

    // Pagamento anterior ao fisioterapeuta padrão: todas as aulas nasceram sem
    // profissional, e isso não é sobra de lotação.
    it('should not warn when the API does not report classes without a professional', () => {
      recarregar({ ...mockPagamento, aulasSemProfissional: 0 }, [{ ...mockAula, id: 1 }]);

      expect(component.aulasSemProfissional).toBe(0);
      expect(fixture.nativeElement.querySelector('.alert-warning')).toBeNull();
    });

    it('should explain that changing the professional of a class does not change the default', () => {
      expect(fixture.nativeElement.querySelector('.aviso-troca-profissional')?.textContent)
        .toContain('o fisioterapeuta padrão do paciente não muda');
    });

    it('should set erro when buscar payment fails', () => {
      pagamentoServiceSpy.buscar.and.returnValue(throwError(() => new Error('fail')));
      component.ngOnInit();
      expect(component.erro).toBe('Erro ao carregar dados do pagamento.');
      expect(component.loading).toBeFalse();
    });

    it('should show loading while fetching payment before loading aulas', () => {
      const pagamentoSubject = new Subject<PagamentoResponseDTO>();
      pagamentoServiceSpy.buscar.and.returnValue(pagamentoSubject.asObservable());
      serviceSpy.listarPorPagamento.calls.reset();

      component.ngOnInit();

      expect(component.loading).toBeTrue();
      expect(serviceSpy.listarPorPagamento).not.toHaveBeenCalled();

      pagamentoSubject.next(mockPagamento);
      pagamentoSubject.complete();

      expect(serviceSpy.listarPorPagamento).toHaveBeenCalledWith(1);
      expect(component.loading).toBeFalse();
    });
  });

  it('should not load aulas when route param is invalid', () => {
    const serviceSpy = jasmine.createSpyObj('AulaService', ['listarPorPaciente', 'listarPorPagamento', 'realizar', 'remarcar', 'atribuirProfissional']);
    const pagamentoServiceSpy = jasmine.createSpyObj('PagamentoService', ['buscar']);
    const profissionalServiceSpy = jasmine.createSpyObj('ProfissionalService', ['listar']);
    const invalidRoute = { snapshot: { paramMap: convertToParamMap({ pacienteId: 'abc' }) } } as ActivatedRoute;
    const component = new AulaListComponent(serviceSpy, pagamentoServiceSpy, profissionalServiceSpy, { hasAnyRole: () => false } as unknown as AuthService, jasmine.createSpyObj('BloqueioAgendaService', ['listarOcorrencias']), invalidRoute, { markForCheck: () => {} } as ChangeDetectorRef, { onDestroy: () => () => {} } as unknown as DestroyRef);

    component.ngOnInit();

    expect(component.erro).toBe('Identificador inválido.');
    expect(serviceSpy.listarPorPaciente).not.toHaveBeenCalled();
    expect(serviceSpy.listarPorPagamento).not.toHaveBeenCalled();
    expect(pagamentoServiceSpy.buscar).not.toHaveBeenCalled();
    expect(profissionalServiceSpy.listar).not.toHaveBeenCalled();
  });

  describe('confirmação e reposição (issue #334)', () => {
    let fixture: ComponentFixture<AulaListComponent>;
    let serviceSpy: jasmine.SpyObj<AulaService>;

    async function setup(aulas: AulaResponseDTO[], remarcar: string | null): Promise<void> {
      serviceSpy = jasmine.createSpyObj('AulaService', ['listarPorPaciente', 'remarcar']);
      serviceSpy.listarPorPaciente.and.returnValue(of(aulas));
      const profissionalServiceSpy = jasmine.createSpyObj('ProfissionalService', ['listar']);
      profissionalServiceSpy.listar.and.returnValue(of(mockProfissionalPage));
      const bloqueioServiceSpy = jasmine.createSpyObj('BloqueioAgendaService', ['listarOcorrencias']);
      bloqueioServiceSpy.listarOcorrencias.and.returnValue(of([]));
      await TestBed.configureTestingModule({
        imports: [AulaListComponent, RouterTestingModule],
        providers: [
          provideLocalePtBr(),
          { provide: AulaService, useValue: serviceSpy },
          { provide: PagamentoService, useValue: jasmine.createSpyObj('PagamentoService', ['buscar']) },
          { provide: ProfissionalService, useValue: profissionalServiceSpy },
          { provide: BloqueioAgendaService, useValue: bloqueioServiceSpy },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                paramMap: convertToParamMap({ pacienteId: '10' }),
                queryParamMap: convertToParamMap(remarcar === null ? {} : { remarcar })
              }
            }
          }
        ]
      }).compileComponents();
      fixture = TestBed.createComponent(AulaListComponent);
      fixture.detectChanges();
    }

    const el = () => fixture.nativeElement as HTMLElement;
    const pendenteDeReposicao: AulaResponseDTO = {
      ...mockAula, id: 7, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO'
    };

    it('should open the reschedule dialog of the class given in ?remarcar=', async () => {
      await setup([mockAula, pendenteDeReposicao], '7');
      expect(fixture.componentInstance.remarcarAulaId).toBe(7);
      expect(el().querySelector('.dialog-title')?.textContent?.trim()).toBe('Remarcar aula');
    });

    it('should ignore ?remarcar= for an unknown, invalid or already done class', async () => {
      await setup([mockAula, { ...mockAula, id: 8, realizada: true }], '8');
      expect(fixture.componentInstance.remarcarAulaId).toBeNull();
      TestBed.resetTestingModule();
      await setup([mockAula], '99');
      expect(fixture.componentInstance.remarcarAulaId).toBeNull();
      TestBed.resetTestingModule();
      await setup([mockAula], 'abc');
      expect(fixture.componentInstance.remarcarAulaId).toBeNull();
    });

    it('should drop ?remarcar= from the address once handled', async () => {
      const location = jasmine.createSpyObj('Location', ['path', 'replaceState']);
      location.path.and.returnValue('/aulas/paciente/10?remarcar=7');
      TestBed.overrideProvider(Location, { useValue: location });
      await setup([pendenteDeReposicao], '7');
      expect(location.replaceState).toHaveBeenCalledOnceWith('/aulas/paciente/10');
      expect(fixture.componentInstance.remarcarAulaId).toBe(7);
    });

    it('should open the dialog only once, not again after the reload', async () => {
      await setup([pendenteDeReposicao], '7');
      fixture.componentInstance.cancelarRemarcar();
      fixture.componentInstance.carregar();
      expect(fixture.componentInstance.remarcarAulaId).toBeNull();
    });

    it('should show the absence, the confirmation and the replacement seal, and hide "Marcar como Realizada" on an absence', async () => {
      await setup([
        pendenteDeReposicao,
        { ...mockAula, id: 9, data: '2026-05-06', statusConfirmacao: 'CONFIRMADA' },
        { ...mockAula, id: 10, data: '2026-05-07', reposicao: true }
      ], null);
      const linhas = Array.from(el().querySelectorAll('tbody tr'));
      expect(linhas[0].querySelector('.badge-nao-vem')?.textContent?.trim()).toBe('Não vem · reposição pendente');
      expect(linhas[0].textContent).not.toContain('Marcar como Realizada');
      expect(linhas[0].textContent).toContain('Remarcar');
      expect(linhas[1].querySelector('.badge-confirmada')?.textContent?.trim()).toBe('Confirmada');
      expect(linhas[1].textContent).toContain('Marcar como Realizada');
      expect(linhas[2].querySelector('.badge-reposicao')?.textContent?.trim()).toBe('Reposição');
    });
  });
});
