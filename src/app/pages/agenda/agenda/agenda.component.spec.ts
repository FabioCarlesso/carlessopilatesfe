import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, ParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { BloqueioAgendaResponseDTO } from '../../../core/models/bloqueio-agenda';
import { ListaEsperaResponseDTO } from '../../../core/models/lista-espera';
import { AulaResponseDTO } from '../../../core/models/plano';
import { ProfissionalPage, ProfissionalResponseDTO } from '../../../core/models/profissional';
import { SessaoResponseDTO } from '../../../core/models/sessao';
import { UserRole } from '../../../core/models/auth';
import { AulaService } from '../../../core/services/aula.service';
import { AuthService } from '../../../core/services/auth.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { ListaEsperaService } from '../../../core/services/lista-espera.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { SessaoService } from '../../../core/services/sessao.service';
import { CHAVE_QUADRO_ABERTO } from '../../../shared/components/quadro-recados/quadro-recados.component';
import { isOnPush } from '../../../../testing/onpush';
import { ocorrenciasDe } from '../../../../testing/bloqueios';
import { RelatorioOcupacaoDTO } from '../../../core/models/relatorio-ocupacao';
import { RelatorioService } from '../../../core/services/relatorio.service';
import { RecadoService } from '../../../core/services/recado.service';
import { AgendaRecepcaoComponent } from '../agenda-recepcao/agenda-recepcao.component';
import {
  AgendaComponent,
  CHAVE_VISAO_AGENDA,
  CLASSE_BODY_IMPRIMIVEL,
  ID_ESTILO_PAGINA,
  visaoSalva
} from './agenda.component';

/** Quarta-feira, 20/05/2026 — o dia âncora de todos os cenários. */
const HOJE = new Date(2026, 4, 20, 9, 0);

function sessao(dados: Partial<SessaoResponseDTO> & { id: number; dataHora: string }): SessaoResponseDTO {
  return {
    version: 0,
    pacienteId: 10,
    nomePaciente: 'Ana Silva',
    tipo: 'PILATES',
    duracao: 50,
    profissionalId: 3,
    nomeProfissional: 'Carla Fisio',
    status: 'AGENDADA',
    observacoes: null,
    dataCriacao: '2026-05-01T09:00:00',
    dataAtualizacao: null,
    ...dados
  };
}

function aula(dados: Partial<AulaResponseDTO> & { id: number; data: string }): AulaResponseDTO {
  return {
    pacienteId: 20,
    pacienteNome: 'Bruno Costa',
    pagamentoId: 1,
    horario: null,
    realizada: false,
    profissionalId: null,
    profissionalNome: null,
    ...dados
  };
}

const profissionais: ProfissionalResponseDTO[] = [
  {
    version: 0,
    id: 3,
    nome: 'Carla Fisio',
    email: 'carla@email.com',
    cpf: '111.111.111-11',
    telefone: null,
    numeroRegistro: null,
    tipoContrato: 'PJ',
    percentualPagamentoAula: 50,
    dataInicio: '2024-01-01',
    ativo: true
  },
  {
    version: 0,
    id: 5,
    nome: 'Diego Pilates',
    email: 'diego@email.com',
    cpf: '222.222.222-22',
    telefone: null,
    numeroRegistro: null,
    tipoContrato: 'CLT',
    percentualPagamentoAula: 40,
    dataInicio: '2024-01-01',
    ativo: true
  }
];

const paginaProfissionais: ProfissionalPage = {
  content: profissionais,
  page: { totalElements: 2, totalPages: 1, size: 100, number: 0 }
};

/** Sessão de Ana na quarta, aula de Bruno na quinta, sessão cancelada na sexta. */
const sessaoDoDia = sessao({ id: 7, dataHora: '2026-05-20T14:00' });
const sessaoCancelada = sessao({
  id: 8,
  dataHora: '2026-05-22T09:00',
  status: 'CANCELADA',
  tipo: 'FISIOTERAPIA',
  pacienteId: 30,
  nomePaciente: 'Célia Dias',
  profissionalId: 5,
  nomeProfissional: 'Diego Pilates'
});
const aulaPendente = aula({ id: 3, data: '2026-05-21' });

function bloqueio(
  dados: Partial<BloqueioAgendaResponseDTO> & { id: number; dataInicio: string }
): BloqueioAgendaResponseDTO {
  const horaInicio = dados.horaInicio ?? null;
  const horaFim = dados.horaFim ?? null;
  return {
    dataFim: dados.dataInicio,
    horaInicio,
    horaFim,
    diaInteiro: horaInicio === null && horaFim === null,
    motivo: 'Feriado municipal',
    dataCriacao: '2026-01-02T09:00:00',
    dataAtualizacao: null,
    ...dados
  };
}

/** Quinta (21/05/2026) bloqueada o dia inteiro. */
const bloqueioDaQuinta = bloqueio({ id: 1, dataInicio: '2026-05-21', motivo: 'Feriado municipal' });

describe('AgendaComponent', () => {
  let component: AgendaComponent;
  let fixture: ComponentFixture<AgendaComponent>;
  let sessaoServiceSpy: jasmine.SpyObj<SessaoService>;
  let aulaServiceSpy: jasmine.SpyObj<AulaService>;
  let profissionalServiceSpy: jasmine.SpyObj<ProfissionalService>;
  let bloqueioServiceSpy: jasmine.SpyObj<BloqueioAgendaService>;
  let listaEsperaServiceSpy: jasmine.SpyObj<ListaEsperaService>;
  let recadoServiceSpy: jasmine.SpyObj<RecadoService>;

  async function setup(opcoes: {
    sessoes?: SessaoResponseDTO[];
    aulas?: AulaResponseDTO[];
    bloqueios?: BloqueioAgendaResponseDTO[];
    fila?: ListaEsperaResponseDTO[];
    erroSessoes?: HttpErrorResponse;
    erroProfissionais?: HttpErrorResponse;
    erroBloqueios?: HttpErrorResponse;
    profissionais?: ProfissionalResponseDTO[];
    papeis?: UserRole[];
    profissionalVinculadoId?: number | null;
    /** Visão gravada no `localStorage` antes de abrir a tela. */
    visaoGravada?: string;
    /** Query params da rota; sem eles, vale a rota do `RouterTestingModule`. */
    query$?: BehaviorSubject<ParamMap>;
  } = {}) {
    const papeis = opcoes.papeis ?? [];
    localStorage.removeItem(CHAVE_VISAO_AGENDA);
    if (opcoes.visaoGravada !== undefined) localStorage.setItem(CHAVE_VISAO_AGENDA, opcoes.visaoGravada);
    sessaoServiceSpy = jasmine.createSpyObj('SessaoService', ['listarPorPeriodo', 'realizar', 'cancelar']);
    aulaServiceSpy = jasmine.createSpyObj('AulaService', ['listarPorPeriodo', 'realizar', 'confirmar', 'remarcar', 'atualizarDetalhes']);
    recadoServiceSpy = jasmine.createSpyObj('RecadoService', ['listar']);
    recadoServiceSpy.listar.and.returnValue(of([]));
    profissionalServiceSpy = jasmine.createSpyObj('ProfissionalService', ['listar']);
    bloqueioServiceSpy = jasmine.createSpyObj('BloqueioAgendaService', ['listarPorPeriodo', 'listarOcorrencias']);
    listaEsperaServiceSpy = jasmine.createSpyObj('ListaEsperaService', ['listar']);

    listaEsperaServiceSpy.listar.and.returnValue(of(opcoes.fila ?? []));
    bloqueioServiceSpy.listarPorPeriodo.and.returnValue(
      opcoes.erroBloqueios ? throwError(() => opcoes.erroBloqueios) : of(opcoes.bloqueios ?? []));
    bloqueioServiceSpy.listarOcorrencias.and.returnValue(
      opcoes.erroBloqueios ? throwError(() => opcoes.erroBloqueios) : of(ocorrenciasDe(opcoes.bloqueios ?? [])));

    sessaoServiceSpy.listarPorPeriodo.and.returnValue(
      opcoes.erroSessoes ? throwError(() => opcoes.erroSessoes) : of(opcoes.sessoes ?? [sessaoDoDia, sessaoCancelada]));
    aulaServiceSpy.listarPorPeriodo.and.returnValue(of(opcoes.aulas ?? [aulaPendente]));
    sessaoServiceSpy.realizar.and.returnValue(of(sessao({ id: 7, dataHora: '2026-05-20T14:00', status: 'REALIZADA' })));
    sessaoServiceSpy.cancelar.and.returnValue(of(sessao({ id: 7, dataHora: '2026-05-20T14:00', status: 'CANCELADA' })));
    aulaServiceSpy.realizar.and.returnValue(of(aula({ id: 3, data: '2026-05-21', realizada: true })));
    profissionalServiceSpy.listar.and.returnValue(
      opcoes.erroProfissionais
        ? throwError(() => opcoes.erroProfissionais)
        : of(opcoes.profissionais
          ? { ...paginaProfissionais, content: opcoes.profissionais }
          : paginaProfissionais));

    await TestBed.configureTestingModule({
      imports: [AgendaComponent, RouterTestingModule],
      providers: [
        { provide: SessaoService, useValue: sessaoServiceSpy },
        { provide: AulaService, useValue: aulaServiceSpy },
        { provide: ProfissionalService, useValue: profissionalServiceSpy },
        { provide: BloqueioAgendaService, useValue: bloqueioServiceSpy },
        { provide: ListaEsperaService, useValue: listaEsperaServiceSpy },
        // O quadro de recados (issue #336) vive dentro da agenda.
        { provide: RecadoService, useValue: recadoServiceSpy },
        {
          provide: RelatorioService,
          useValue: { relatorioOcupacao: () => of({ capacidadePorHorario: 3 } as RelatorioOcupacaoDTO) }
        },
        {
          provide: AuthService,
          useValue: {
            hasAnyRole: (aceitos: readonly UserRole[]) => aceitos.some(papel => papeis.includes(papel)),
            getCurrentUserRoles: () => papeis,
            getProfissionalVinculadoId: () => opcoes.profissionalVinculadoId ?? null,
            getCurrentUser: () => ({ id: 1, name: 'Teste', email: 'teste@x.com', roles: papeis })
          }
        },
        ...(opcoes.query$ ? [{ provide: ActivatedRoute, useValue: { queryParamMap: opcoes.query$ } }] : [])
      ]
    }).compileComponents();

    // O componente resolve `hoje` na construção. O relógio é fixado apenas em
    // volta da criação — os spies devolvem `of(...)`, então a carga inteira
    // acontece de forma síncrona dentro deste trecho — e desinstalado logo em
    // seguida, para não substituir os timers do resto da suíte.
    jasmine.clock().install();
    jasmine.clock().mockDate(HOJE);
    try {
      fixture = TestBed.createComponent(AgendaComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
    } finally {
      jasmine.clock().uninstall();
    }
  }

  function texto(seletor: string): string {
    return (fixture.nativeElement as HTMLElement).querySelector(seletor)?.textContent?.trim() ?? '';
  }

  function todos(seletor: string): HTMLElement[] {
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll(seletor));
  }

  /**
   * As ações são disparadas pelos botões, e não pelos métodos do componente:
   * com `OnPush`, quem marca a view suja é o próprio evento de clique — chamar
   * o método direto mudaria o estado sem que a tela fosse reavaliada, e o teste
   * passaria a medir algo que o usuário não vê.
   */
  function clicar(seletor: string): void {
    ((fixture.nativeElement as HTMLElement).querySelector(seletor) as HTMLElement).click();
    fixture.detectChanges();
  }

  afterEach(() => {
    localStorage.removeItem(CHAVE_VISAO_AGENDA);
    TestBed.resetTestingModule();
  });

  it('should use OnPush change detection', () => {
    expect(isOnPush(AgendaComponent)).toBeTrue();
  });

  // 20/05/2026 é quarta: a semana da tela vai de domingo (17) a sábado (23), e
  // é exatamente esse o período pedido à API.
  it('should open on the current week and request that period', async () => {
    await setup();

    expect(component.visao).toBe('semanal');
    expect(component.referencia).toBe('2026-05-20');
    expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-17', '2026-05-23');
    expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-17', '2026-05-23');
    expect(texto('.calendario-titulo')).toBe('17 a 23 de maio de 2026');
    expect(component.loading).toBeFalse();
    expect(component.erro).toBeNull();
  });

  describe('data na URL (issue #356)', () => {
    const query = (data?: string) => new BehaviorSubject(convertToParamMap(data === undefined ? {} : { data }));

    it('should open on the week of the date of the URL, loading once', async () => {
      await setup({ query$: query('2026-04-08') });

      expect(component.referencia).toBe('2026-04-08');
      expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledOnceWith('2026-04-05', '2026-04-11');
    });

    it('should open on that day when the saved view is the daily one', async () => {
      await setup({ query$: query('2026-04-08'), visaoGravada: 'diaria' });

      expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledOnceWith('2026-04-08', '2026-04-08');
    });

    for (const invalida of ['2026-02-30', '08/04/2026', 'abc', '']) {
      it(`should open on the current week for the invalid date "${invalida}"`, async () => {
        await setup({ query$: query(invalida) });

        expect(component.referencia).toBe('2026-05-20');
        expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledOnceWith('2026-05-17', '2026-05-23');
      });
    }

    it('should go back to the current week when the date leaves the URL, as in the menu link', async () => {
      const query$ = query('2026-04-08');
      await setup({ query$ });

      query$.next(convertToParamMap({}));

      expect(component.referencia).toBe('2026-05-20');
      expect(aulaServiceSpy.listarPorPeriodo.calls.mostRecent().args).toEqual(['2026-05-17', '2026-05-23']);
    });
  });

  it('should render the weekday header and one cell per day of the week', async () => {
    await setup();

    expect(todos('.calendario-coluna').map(coluna => coluna.textContent?.trim()))
      .toEqual(['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);
    expect(todos('.calendario-celula').length).toBe(7);
  });

  // O que a recepção procura na grade é o nome do paciente, não o tipo — que
  // se repete a tarde inteira.
  it('should title each event with the patient name', async () => {
    await setup();

    expect(todos('.calendario-grade .evento-titulo').map(chip => chip.textContent?.trim()))
      .toEqual(['Ana Silva', 'Bruno Costa', 'Célia Dias']);
  });

  it('should distinguish the events by origin and status', async () => {
    await setup();

    const eventos = todos('.calendario-grade .evento');
    expect(eventos.length).toBe(3);
    expect(eventos[0].classList).toContain('evento-sessao');
    expect(eventos[0].classList).toContain('evento-agendada');
    expect(eventos[1].classList).toContain('evento-aula');
    expect(eventos[1].classList).toContain('evento-agendada');
    expect(eventos[2].classList).toContain('evento-sessao');
    expect(eventos[2].classList).toContain('evento-cancelada');
  });

  // `table`, e não `grid`: a ARIA APG define `grid` como widget interativo com
  // navegação por setas, que esta tela não implementa.
  it('should expose the grid as static tabular data', async () => {
    await setup();

    expect(todos('.calendario-grade')[0].getAttribute('role')).toBe('table');
    expect(todos('.calendario-celula')[0].getAttribute('role')).toBe('cell');
  });

  it('should announce the period and the event count in a live region', async () => {
    await setup();

    const resumo = (fixture.nativeElement as HTMLElement).querySelector('.calendario-resumo') as HTMLElement;
    expect(resumo.getAttribute('role')).toBe('status');
    expect(resumo.textContent?.trim()).toBe('17 a 23 de maio de 2026: 3 eventos no período.');
  });

  describe('navegação e visões', () => {
    it('should fetch the next week when navigating forward', async () => {
      await setup();
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      component.navegar(1);
      fixture.detectChanges();

      expect(component.referencia).toBe('2026-05-27');
      expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-24', '2026-05-30');
      expect(texto('.calendario-titulo')).toBe('24 a 30 de maio de 2026');
    });

    // Trocar de visão preserva o dia âncora e busca de novo: o período mudou de
    // tamanho, e a coleção é do período.
    it('should switch to the daily view keeping the anchor day', async () => {
      await setup();
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      component.alterarVisao('diaria');
      fixture.detectChanges();

      expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-20', '2026-05-20');
      expect(texto('.calendario-titulo')).toBe('Quarta-feira, 20 de maio de 2026');
      // Sem grade de 7 colunas: um dia é uma coluna só, e vale a lista.
      expect(todos('.calendario-grade').length).toBe(0);
      expect(todos('.calendario-lista .agenda-evento').length).toBe(1);
    });

    describe('open payment (issue #347)', () => {
      const aulas = [
        aula({ id: 31, data: '2026-05-20', statusPagamento: 'PENDENTE' }),
        aula({ id: 32, data: '2026-05-20', statusPagamento: 'VENCIDO' }),
        aula({ id: 33, data: '2026-05-20', statusPagamento: 'PAGO' }),
        aula({ id: 34, data: '2026-05-20' })
      ];
      const selos = (seletor: string) => todos(seletor).map(e => e.textContent?.trim());

      it('should mark the classes in the weekly and daily views and in the panel', async () => {
        await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });
        expect(selos('.calendario-grade .evento-pagamento')).toEqual(['Pgto. pendente', 'Pgto. vencido']);

        component.alterarVisao('diaria');
        fixture.detectChanges();
        expect(selos('.calendario-lista .badge-pagamento')).toEqual(['Pagamento pendente', 'Pagamento vencido']);

        clicar('.calendario-lista .agenda-evento');
        expect(texto('[data-testid="detalhe-pagamento"] .badge')).toBe('Pagamento pendente');
      });

      it('should not mark anything for a PROFISSIONAL without another role', async () => {
        await setup({ sessoes: [], aulas, papeis: ['PROFISSIONAL'] });
        expect(todos('.evento-pagamento, .badge-pagamento').length).toBe(0);
        expect(todos('.calendario-grade .evento').length).toBe(4);
      });
    });

    it('should move by day in the daily view', async () => {
      await setup();
      component.alterarVisao('diaria');
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      component.navegar(1);
      fixture.detectChanges();

      expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-21', '2026-05-21');
    });

    // Visão Recepção (issue #332): o mesmo período da semanal, com outra leitura.
    it('should switch to the reception view without fetching the week again', async () => {
      await setup({ papeis: ['RECEPCAO'] });
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      clicar('.calendario-visoes button:nth-child(3)');

      expect(component.visao).toBe('recepcao');
      expect(sessaoServiceSpy.listarPorPeriodo).not.toHaveBeenCalled();
      expect(todos('app-agenda-recepcao').length).toBe(1);
      expect(todos('.calendario-grade').length).toBe(0);
      expect(todos('.calendario-lista').length).toBe(0);
      expect(todos('.calendario-legenda').length).toBe(0);
      expect(texto('.calendario-titulo')).toBe('17 a 23 de maio de 2026');
      expect(localStorage.getItem(CHAVE_VISAO_AGENDA)).toBe('recepcao');
      expect(todos('.calendario-visoes button')[2].getAttribute('aria-pressed')).toBe('true');
    });

    it('should open the action panel from a chip of the reception view', async () => {
      await setup({ visaoGravada: 'recepcao' });

      clicar('app-agenda-recepcao .rc-grade .rc-chip');

      expect(component.eventoSelecionado?.paciente).toBe('Célia Dias');
      expect(todos('.detalhe-painel').length).toBe(1);
    });

    it('should reopen on the saved view and move by week in the reception view', async () => {
      await setup({ visaoGravada: 'recepcao' });

      expect(component.visao).toBe('recepcao');
      expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-17', '2026-05-23');
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      component.navegar(1);

      expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-24', '2026-05-30');
      expect(component.rotuloProximo).toBe('Próxima semana');
    });

    it('should fetch again when going from the reception view to the daily one', async () => {
      await setup({ visaoGravada: 'recepcao' });
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      component.alterarVisao('diaria');

      expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-20', '2026-05-20');
    });

    it('should ignore an unknown saved view', async () => {
      await setup({ visaoGravada: 'mensal' });

      expect(component.visao).toBe('semanal');
    });

    it('should fall back to the weekly view when the storage fails', () => {
      expect(visaoSalva(null)).toBe('semanal');
      expect(visaoSalva({ getItem: () => { throw new Error('bloqueado'); } })).toBe('semanal');
      expect(visaoSalva({ getItem: () => 'diaria' })).toBe('diaria');
    });

    it('should disable "Hoje" while the current period is on screen', async () => {
      await setup();

      const hoje = todos('.calendario-navegacao .btn-secondary')[0] as HTMLButtonElement;
      expect(hoje.disabled).toBeTrue();

      component.navegar(1);
      fixture.detectChanges();
      expect((todos('.calendario-navegacao .btn-secondary')[0] as HTMLButtonElement).disabled).toBeFalse();
    });
  });

  describe('filtros', () => {
    describe('agenda do profissional logado (issue #312)', () => {
      it('should open filtered on the linked professional for a PROFISSIONAL-only user', async () => {
        await setup({ papeis: ['PROFISSIONAL'], profissionalVinculadoId: 5 });

        expect(component.filtro.profissionalId).toBe(5);
        expect(component.filtrosAtivos).toBe(1);
        expect(todos('.calendario-grade .evento-titulo').map(chip => chip.textContent?.trim()))
          .toEqual(['Célia Dias']);
      });

      it('should open with all professionals when the PROFISSIONAL user has no link', async () => {
        await setup({ papeis: ['PROFISSIONAL'], profissionalVinculadoId: null });

        expect(component.filtro.profissionalId).toBe('todos');
      });

      it('should not filter for an admin who also attends', async () => {
        await setup({ papeis: ['ADMIN', 'PROFISSIONAL'], profissionalVinculadoId: 5 });

        expect(component.filtro.profissionalId).toBe('todos');
      });

      it('should let the professional clear the filter to see the whole studio', async () => {
        await setup({ papeis: ['PROFISSIONAL'], profissionalVinculadoId: 5 });

        component.limparFiltros();
        fixture.detectChanges();

        expect(component.filtro.profissionalId).toBe('todos');
        expect(todos('.calendario-grade .evento-titulo').length).toBeGreaterThan(1);
      });
    });

    it('should filter by professional without touching the API', async () => {
      await setup();
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      component.filtro.profissionalId = 5;
      component.aplicarFiltros();
      fixture.detectChanges();

      expect(sessaoServiceSpy.listarPorPeriodo).not.toHaveBeenCalled();
      expect(todos('.calendario-grade .evento-titulo').map(chip => chip.textContent?.trim()))
        .toEqual(['Célia Dias']);
    });

    // "Aula" é a origem, e não um tipo de sessão: nenhum par de parâmetros do
    // servidor expressa esse recorte, e é por isso que ele mora no cliente.
    it('should filter classes apart from the session types', async () => {
      await setup();

      component.filtro.tipo = 'AULA';
      component.aplicarFiltros();
      fixture.detectChanges();
      expect(todos('.calendario-grade .evento-titulo').map(chip => chip.textContent?.trim()))
        .toEqual(['Bruno Costa']);

      component.filtro.tipo = 'FISIOTERAPIA';
      component.aplicarFiltros();
      fixture.detectChanges();
      expect(todos('.calendario-grade .evento-titulo').map(chip => chip.textContent?.trim()))
        .toEqual(['Célia Dias']);
    });

    it('should filter by status', async () => {
      await setup();

      component.filtro.status = 'CANCELADA';
      component.aplicarFiltros();
      fixture.detectChanges();

      expect(todos('.calendario-grade .evento').length).toBe(1);
      expect(component.filtrosAtivos).toBe(1);
    });

    it('should say the empty period is a consequence of the filters', async () => {
      await setup();

      component.filtro.status = 'REALIZADA';
      component.aplicarFiltros();
      fixture.detectChanges();

      expect(texto('.empty-state')).toBe('Nenhuma sessão ou aula neste período com os filtros aplicados.');
      expect(texto('.calendario-resumo'))
        .toBe('17 a 23 de maio de 2026: nenhuma sessão ou aula no período (com filtros).');
    });

    it('should restore every event when the filters are cleared', async () => {
      await setup();
      component.filtro.status = 'CANCELADA';
      component.aplicarFiltros();

      component.limparFiltros();
      fixture.detectChanges();

      expect(component.filtrosAtivos).toBe(0);
      expect(todos('.calendario-grade .evento').length).toBe(3);
    });
  });

  describe('estados de carga', () => {
    it('should show the empty state for a period without events', async () => {
      await setup({ sessoes: [], aulas: [] });

      expect(texto('.empty-state')).toBe('Nenhuma sessão ou aula neste período.');
      expect(texto('.calendario-resumo'))
        .toBe('17 a 23 de maio de 2026: nenhuma sessão ou aula no período.');
    });

    it('should show a single error banner when the period fails to load', async () => {
      await setup({ erroSessoes: new HttpErrorResponse({ status: 500 }) });

      expect(texto('.alert-danger')).toBe('Não foi possível carregar a agenda.');
      expect(todos('.calendario-grade').length).toBe(0);
      // A barra de período continua na tela: navegar para outro período é a
      // saída natural de uma carga que falhou.
      expect(todos('.calendario-barra').length).toBe(1);
    });

    // O filtro por profissional é acessório: sem ele ainda dá para ler a agenda,
    // então a falha não acende a faixa de erro da tela.
    it('should keep the agenda readable when the professional list fails', async () => {
      await setup({ erroProfissionais: new HttpErrorResponse({ status: 500 }) });

      expect(component.profissionais).toEqual([]);
      expect(component.erro).toBeNull();
      expect(todos('.calendario-grade .evento').length).toBe(3);
    });
  });

  describe('detalhe e ações rápidas', () => {
    function abrirPrimeiroEvento(): void {
      clicar('.calendario-grade .evento');
    }

    it('should open the detail panel with the event data', async () => {
      await setup();

      abrirPrimeiroEvento();

      expect(component.eventoSelecionado?.chave).toBe('sessao-7');
      expect(texto('.detalhe-titulo')).toBe('Ana Silva');
      expect(todos('.detalhe-painel .detail-item span:not(.label)').map(item => item.textContent?.trim()))
        .toEqual(['Sessão: Pilates', '20 de maio de 2026 às 14:00', 'Agendada', 'Carla Fisio']);
    });

    it('should say that choosing the professional of a class does not change the default (issue #300)', async () => {
      await setup({ sessoes: [], aulas: [aula({ id: 3, data: '2026-05-21' })] });

      clicar('.calendario-grade .evento');

      expect(texto('#profissionalDaAcaoDica')).toContain('o fisioterapeuta padrão do paciente não muda');
      expect(document.getElementById('profissionalDaAcao')?.getAttribute('aria-describedby')).toBe('profissionalDaAcaoDica');
    });

    it('should close the detail panel', async () => {
      await setup();
      abrirPrimeiroEvento();

      clicar('.detalhe-fechar');

      expect(component.eventoSelecionado).toBeNull();
      expect(todos('.detalhe-painel').length).toBe(0);
    });

    it('should confirm before marking a session as done and reload the period', async () => {
      await setup();
      abrirPrimeiroEvento();
      sessaoServiceSpy.listarPorPeriodo.calls.reset();

      clicar('.detalhe-acoes .btn-primary');
      expect(todos('app-confirmar-dialog').length).toBe(1);

      clicar('.dialog-actions .btn');

      expect(sessaoServiceSpy.realizar).toHaveBeenCalledWith(7);
      expect(sessaoServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-17', '2026-05-23');
      expect(component.acaoPendente).toBeNull();
      expect(texto('.alert-success')).toBe('Evento marcado como realizado.');
    });

    it('should cancel a session through the danger confirmation', async () => {
      await setup();
      abrirPrimeiroEvento();

      clicar('.detalhe-acoes .btn-danger');
      expect(component.tituloConfirmacao).toBe('Cancelar sessão');
      expect(component.mensagemConfirmacao)
        .toBe('Cancelar Sessão: Pilates de Ana Silva em 20 de maio de 2026? '
          + 'O cancelamento não pode ser desfeito pela agenda.');

      clicar('.dialog-actions .btn');

      expect(sessaoServiceSpy.cancelar).toHaveBeenCalledWith(7);
      expect(texto('.alert-success')).toBe('Sessão cancelada.');
    });

    // Aviso da lista de espera no cancelamento (issue #137).
    describe('aviso da lista de espera', () => {
      const interessado: ListaEsperaResponseDTO = {
        id: 5,
        pacienteId: 20,
        pacienteNome: 'Bruno Lima',
        diaSemana: 'WEDNESDAY',
        horaInicio: '13:30:00',
        horaFim: '15:00:00',
        dataEntrada: '2026-05-01T08:00:00',
        observacao: null
      };

      // A sessão âncora é quarta, 14:00, com 50 minutos de duração — a faixa
      // consultada é a dela, e não só o instante inicial.
      it('should ask the queue for the slot the cancellation frees', async () => {
        await setup({ fila: [interessado] });
        abrirPrimeiroEvento();

        clicar('.detalhe-acoes .btn-danger');

        expect(listaEsperaServiceSpy.listar).toHaveBeenCalledWith({
          diaSemana: 'WEDNESDAY',
          horaInicio: '14:00',
          horaFim: '14:50'
        });
      });

      it('should name the interested patients in the confirmation', async () => {
        await setup({ fila: [interessado] });
        abrirPrimeiroEvento();

        clicar('.detalhe-acoes .btn-danger');

        expect(texto('.dialog .alert-warning'))
          .toBe('1 pessoa na lista de espera para este horário: Bruno Lima — Quarta, das 13:30 às 15:00.');
      });

      it('should not consult the queue when marking an event as done', async () => {
        await setup({ fila: [interessado] });
        abrirPrimeiroEvento();

        clicar('.detalhe-acoes .btn-primary');

        expect(listaEsperaServiceSpy.listar).not.toHaveBeenCalled();
      });

      // O aviso é um extra: derrubar o cancelamento porque a fila não carregou
      // trocaria a ação principal pela acessória.
      it('should stay silent when the queue fails to load', async () => {
        await setup();
        listaEsperaServiceSpy.listar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
        abrirPrimeiroEvento();

        clicar('.detalhe-acoes .btn-danger');

        expect(component.avisoListaEspera).toBeNull();
        expect(component.erroAcao).toBeNull();
        expect(component.acaoPendente).toBe('cancelar');
      });

      it('should drop the queue when the confirmation is dismissed', async () => {
        await setup({ fila: [interessado] });
        abrirPrimeiroEvento();
        clicar('.detalhe-acoes .btn-danger');

        clicar('.dialog-actions .btn-outline');

        expect(component.interessados).toEqual([]);
      });
    });

    // A aula não tem cancelamento na API: só o booleano `realizada`.
    it('should not offer cancellation for a class', async () => {
      await setup();
      clicar('.calendario-grade .evento-aula');

      expect(component.podeRealizar).toBeTrue();
      expect(component.podeCancelar).toBeFalse();
    });

    // O `PATCH /aulas/{id}/realizar` exige o profissional, e a aula pode chegar
    // sem nenhum atribuído.
    it('should require a professional before completing a class', async () => {
      await setup();
      clicar('.calendario-grade .evento-aula');

      clicar('.detalhe-acoes .btn-primary');

      expect(aulaServiceSpy.realizar).not.toHaveBeenCalled();
      expect(component.acaoPendente).toBeNull();
      expect(component.profissionalInvalido).toBeTrue();
      expect(texto('.detalhe-painel .alert-danger'))
        .toBe('Selecione um profissional para marcar a aula como realizada.');
    });

    it('should complete a class with the chosen professional', async () => {
      await setup();
      clicar('.calendario-grade .evento-aula');

      component.profissionalDaAcao = 5;
      clicar('.detalhe-acoes .btn-primary');
      clicar('.dialog-actions .btn');

      expect(aulaServiceSpy.realizar).toHaveBeenCalledWith(3, 5);
    });

    // Regressão da revisão da PR: a resposta do `PATCH` chega fora de qualquer
    // evento de template, então sem `markForCheck` nada do que o ramo de
    // sucesso muda chega ao DOM — o diálogo continuaria na tela, com o scroll
    // do fundo travado, até a recarga do período responder. O `Subject` separa
    // as duas respostas; com `of(...)` síncrono o defeito é invisível.
    it('should render the outcome as soon as the action responds, before the reload', async () => {
      await setup();
      const acao = new Subject<SessaoResponseDTO>();
      sessaoServiceSpy.realizar.and.returnValue(acao);
      const recarga = new Subject<SessaoResponseDTO[]>();
      abrirPrimeiroEvento();

      clicar('.detalhe-acoes .btn-primary');
      clicar('.dialog-actions .btn');
      expect(todos('app-confirmar-dialog').length).toBe(1);

      // A recarga do período fica pendente de propósito.
      sessaoServiceSpy.listarPorPeriodo.and.returnValue(recarga);
      acao.next(sessao({ id: 7, dataHora: '2026-05-20T14:00', status: 'REALIZADA' }));
      fixture.detectChanges();

      expect(todos('app-confirmar-dialog').length).toBe(0);
      expect(todos('.detalhe-painel').length).toBe(0);
      expect(texto('.alert-success')).toBe('Evento marcado como realizado.');
      expect(texto('.loading')).toBe('Carregando...');
    });

    // O painel some ao fechar; sem devolver o foco, o Tab seguinte recomeçaria
    // do topo da página. É o contrato que o `ConfirmarDialogComponent` já segue.
    // Pela linha da lista, e não pelo chip da grade: a janela do Karma tem
    // 765px, dentro do `@media (max-width: 768px)` que esconde a grade, e
    // elemento com `display: none` não recebe foco.
    it('should return focus to the element that opened the panel', async () => {
      await setup();
      document.body.appendChild(fixture.nativeElement);

      try {
        const linha = (fixture.nativeElement as HTMLElement)
          .querySelector('.calendario-lista .agenda-evento') as HTMLButtonElement;
        linha.focus();
        linha.click();
        fixture.detectChanges();
        expect(document.activeElement).toBe(
          (fixture.nativeElement as HTMLElement).querySelector('.detalhe-painel'));

        clicar('.detalhe-fechar');

        expect(document.activeElement).toBe(linha);
      } finally {
        document.body.removeChild(fixture.nativeElement);
      }
    });

    // Com o painel aberto e focado, trocar de evento não pode eleger o próprio
    // painel como destino do foco: ele é o elemento que vai sumir ao fechar.
    it('should keep the original trigger when the panel swaps events', async () => {
      await setup();
      document.body.appendChild(fixture.nativeElement);

      try {
        const linhas = todos('.calendario-lista .agenda-evento') as HTMLButtonElement[];
        linhas[0].focus();
        linhas[0].click();
        fixture.detectChanges();
        // Foco está no painel; a troca de evento parte de dentro dele.
        linhas[1].click();
        fixture.detectChanges();

        clicar('.detalhe-fechar');

        expect(document.activeElement).toBe(linhas[0]);
      } finally {
        document.body.removeChild(fixture.nativeElement);
      }
    });

    // Trocar de evento com o painel aberto reaproveita a view: o setter do
    // `@ViewChild` não dispara, o foco fica no chip e só a região viva conta ao
    // leitor de tela que o painel passou a descrever outro evento.
    it('should announce the panel content when it swaps to another event', async () => {
      await setup();
      abrirPrimeiroEvento();
      const painel = (fixture.nativeElement as HTMLElement).querySelector('.detalhe-painel') as HTMLElement;
      expect(painel.getAttribute('aria-live')).toBe('polite');

      clicar('.calendario-grade .evento-aula');

      expect(texto('.detalhe-titulo')).toBe('Bruno Costa');
      // Mesmo elemento, conteúdo novo: é isso que a região viva anuncia.
      expect((fixture.nativeElement as HTMLElement).querySelector('.detalhe-painel')).toBe(painel);
    });

    // `!valor` barraria o profissional de id 0 exibindo "selecione um
    // profissional" com o nome dele visível no select.
    it('should accept a professional whose id is zero', async () => {
      await setup({ profissionais: [{ ...profissionais[0], id: 0, nome: 'Zero Fisio' }] });
      clicar('.calendario-grade .evento-aula');

      component.profissionalDaAcao = 0;
      clicar('.detalhe-acoes .btn-primary');
      clicar('.dialog-actions .btn');

      expect(component.profissionalInvalido).toBeFalse();
      expect(aulaServiceSpy.realizar).toHaveBeenCalledWith(3, 0);
    });

    // Uma ação que falha não pode apagar da tela a agenda que continua válida.
    it('should keep the grid on screen when an action fails', async () => {
      await setup();
      sessaoServiceSpy.realizar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      abrirPrimeiroEvento();

      clicar('.detalhe-acoes .btn-primary');
      clicar('.dialog-actions .btn');

      expect(component.erroAcao).toBe('Erro ao marcar o evento como realizado.');
      expect(component.erro).toBeNull();
      expect(todos('.calendario-grade .evento').length).toBe(3);
    });
  });

  // Bloqueios de agenda (issue #135): feriados, manutenções e eventos em que o
  // estúdio não funciona. Aparecem na grade sem virar evento — não abrem painel,
  // não entram nos filtros e não têm ação.
  describe('bloqueios de agenda', () => {
    /** Quinta-feira, 21/05/2026: a quinta célula da semana que abre em 17/05. */
    const INDICE_QUINTA = 4;

    it('should request the blocks for the same period as the events', async () => {
      await setup();

      expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalledWith('2026-05-17', '2026-05-23');
    });

    it('should refetch the blocks when navigating to another period', async () => {
      await setup();
      bloqueioServiceSpy.listarOcorrencias.calls.reset();

      component.navegar(1);
      fixture.detectChanges();

      expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalledWith('2026-05-24', '2026-05-30');
    });

    it('should mark only the blocked cell, with the reason visible', async () => {
      await setup({ bloqueios: [bloqueioDaQuinta] });

      const celulas = todos('.calendario-celula');
      const marcas = todos('.calendario-celula .celula-bloqueio');
      expect(marcas.length).toBe(1);
      expect(marcas[0].textContent?.trim()).toBe('Feriado municipal');
      expect(celulas[INDICE_QUINTA].classList).toContain('celula-bloqueada');
      expect(celulas[0].classList).not.toContain('celula-bloqueada');
    });

    // A cor sozinha não distingue o dia bloqueado para quem usa leitor de tela:
    // a frase completa entra no rótulo da célula.
    it('should describe the block in the cell accessible label', async () => {
      await setup({ bloqueios: [bloqueioDaQuinta] });

      expect(todos('.calendario-celula')[INDICE_QUINTA].getAttribute('aria-label'))
        .toBe('21 de maio de 2026. Estúdio bloqueado: Feriado municipal — 21/05/2026, dia inteiro');
    });

    it('should render a block with a time range with its hours', async () => {
      const manutencao = bloqueio({
        id: 2,
        dataInicio: '2026-05-21',
        horaInicio: '08:00:00',
        horaFim: '12:00:00',
        motivo: 'Manutenção'
      });
      await setup({ bloqueios: [manutencao] });

      expect(todos('.calendario-celula')[INDICE_QUINTA].getAttribute('aria-label'))
        .toBe('21 de maio de 2026. Estúdio bloqueado: Manutenção — 21/05/2026, das 08:00 às 12:00');
    });

    // O bloqueio é uma condição do dia, não um evento dele: não pode entrar na
    // contagem do resumo nem abrir o painel de detalhe.
    it('should not turn the block into an event', async () => {
      await setup({ sessoes: [], aulas: [], bloqueios: [bloqueioDaQuinta] });

      expect(todos('.calendario-grade .evento').length).toBe(0);
      expect(component.grade.totalEventos).toBe(0);
      expect(component.eventoSelecionado).toBeNull();
    });

    it('should announce the blocked days in the live region', async () => {
      await setup({ sessoes: [], aulas: [], bloqueios: [bloqueioDaQuinta] });

      expect(texto('.calendario-resumo'))
        .toBe('17 a 23 de maio de 2026: nenhuma sessão ou aula no período. 1 dia bloqueado no período.');
    });

    // Um feriado sem nenhuma aula marcada é justamente o que precisa aparecer:
    // na visão diária ele seria a única coisa a mostrar.
    it('should list a blocked day that has no events', async () => {
      await setup({ sessoes: [], aulas: [], bloqueios: [bloqueioDaQuinta] });
      component.alterarVisao('diaria');
      component.navegar(1);
      fixture.detectChanges();

      expect(component.diasDaLista.map(dia => dia.dia)).toEqual(['2026-05-21']);
      expect(texto('.calendario-lista .agenda-bloqueio'))
        .toBe('Estúdio bloqueado: Feriado municipal — 21/05/2026, dia inteiro');
      expect((fixture.nativeElement as HTMLElement).querySelector('.calendario-lista .empty-state')).toBeNull();
    });

    // O bloqueio é um aviso sobre a agenda: derrubar a grade porque o feriado
    // não carregou trocaria a informação principal pela acessória.
    it('should keep the agenda when the blocks request fails', async () => {
      await setup({ erroBloqueios: new HttpErrorResponse({ status: 500 }) });

      expect(component.erro).toBeNull();
      expect(component.bloqueios).toEqual([]);
      expect(todos('.calendario-grade .evento').length).toBe(3);
      expect(todos('.celula-bloqueio').length).toBe(0);
    });

    // Os filtros recortam eventos; o bloqueio é do dia e continua marcado.
    it('should keep the block visible under an active filter', async () => {
      await setup({ bloqueios: [bloqueioDaQuinta] });

      component.filtro.tipo = 'FISIOTERAPIA';
      component.aplicarFiltros();
      fixture.detectChanges();

      expect(todos('.calendario-grade .evento').length).toBe(1);
      expect(todos('.calendario-celula .celula-bloqueio').length).toBe(1);
    });
    // Issue #333: o bloqueio da agenda de um fisio não é o estúdio fechado.
    describe('bloqueio do fisio', () => {
      const daCamila = bloqueio({
        id: 3, dataInicio: '2026-05-21', horaInicio: '07:00:00', horaFim: '08:00:00', motivo: null,
        profissionalId: 5, profissionalNome: 'Camila'
      });

      it('should not mark the studio day without a professional filter', async () => {
        await setup({ bloqueios: [daCamila] });

        expect(todos('.calendario-celula .celula-bloqueio').length).toBe(0);
        expect(component.diasBloqueados).toBe(0);
      });

      it('should mark the day when the agenda is filtered on that professional', async () => {
        await setup({ bloqueios: [daCamila] });

        component.filtro.profissionalId = 5;
        component.aplicarFiltros();
        fixture.detectChanges();

        expect(todos('.calendario-celula .celula-bloqueio').map(m => m.textContent?.trim())).toEqual(['Camila: bloqueado']);
        expect(todos('.calendario-celula')[INDICE_QUINTA].getAttribute('aria-label'))
          .toBe('21 de maio de 2026. Bloqueado: Camila: Bloqueado — 21/05/2026, das 07:00 às 08:00');
      });

      it('should fall back to the old listing when the API has no occurrences route', async () => {
        await setup({ bloqueios: [bloqueioDaQuinta] });
        bloqueioServiceSpy.listarOcorrencias.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));

        component.navegar(1);
        component.navegar(-1);
        fixture.detectChanges();

        expect(bloqueioServiceSpy.listarPorPeriodo).toHaveBeenCalledWith('2026-05-17', '2026-05-23');
        expect(todos('.calendario-celula .celula-bloqueio').length).toBe(1);
      });
    });

    describe('Bloquear horário', () => {
      it('should offer the button to the reception and open the dialog on the anchor day', async () => {
        await setup({ papeis: ['RECEPCAO'] });

        const botao = todos('.cabecalho-acoes button').find(b => b.textContent?.trim() === 'Bloquear horário');
        expect(botao).toBeDefined();
        botao?.click();
        fixture.detectChanges();

        expect(component.bloqueioDialog).toEqual({
          id: null, inicial: { profissionalId: null, data: '2026-05-20' }, data: null
        });
        expect((fixture.nativeElement as HTMLElement).querySelector('app-bloqueio-dialog')).not.toBeNull();
      });

      it('should start on the logged professional own agenda', async () => {
        await setup({ papeis: ['PROFISSIONAL'], profissionalVinculadoId: 5 });

        component.filtro.profissionalId = 'todos';
        component.abrirNovoBloqueio();

        expect(component.bloqueioDialog?.inicial?.profissionalId).toBe(5);
      });

      it('should hide the button from a professional without a linked user and from finance', async () => {
        await setup({ papeis: ['PROFISSIONAL'] });
        expect(component.podeBloquear).toBeFalse();
      });

      it('should reload the period after the dialog concludes', async () => {
        await setup({ papeis: ['ADMIN'] });
        component.abrirNovoBloqueio();
        bloqueioServiceSpy.listarOcorrencias.calls.reset();

        component.aoConcluirBloqueio('Horário bloqueado.');
        fixture.detectChanges();

        expect(component.bloqueioDialog).toBeNull();
        expect(component.sucesso).toBe('Horário bloqueado.');
        expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalled();
      });
    });
  });
  describe('reserved classes (issue #321)', () => {
    const aulaReservada = aula({
      id: 21,
      data: '2026-05-20',
      horario: '08:00:00',
      realizada: true,
      reservada: true,
      profissionalId: 3,
      profissionalNome: 'Carla Fisio'
    });

    it('should mark the reserved class in the grid, the list and the panel, without atendimento', async () => {
      await setup({ sessoes: [], aulas: [aulaReservada] });

      const chips = todos('.calendario-grade .evento');
      expect(chips[0].querySelector('.evento-reservada')?.textContent?.trim()).toBe('Reservada');
      expect(chips[0].getAttribute('aria-label')).toContain('reservada (ausência do paciente)');
      expect(todos('.calendario-lista .badge-reservada').map(b => b.textContent?.trim())).toEqual(['Reservada']);

      clicar('.calendario-grade .evento');

      expect(texto('.detalhe-painel .badge-reservada')).toBe('Reservada');
      expect(texto('[data-testid="dica-reservada"]')).toContain('converta a aula');
      expect(component.podeAtender).toBeFalse();
      expect(todos('.detalhe-acoes .btn-primary').length).toBe(0);
    });
  });

  describe('holiday classes (issue #299)', () => {
    const aulaDeFeriado = aula({
      id: 11,
      data: '2026-05-20',
      horario: '08:00:00',
      realizada: true,
      feriado: true,
      profissionalId: 3,
      profissionalNome: 'Carla Fisio'
    });

    it('should mark the holiday class in the weekly grid and keep the done status', async () => {
      await setup({ sessoes: [], aulas: [aulaDeFeriado, aula({ id: 12, data: '2026-05-21', realizada: true })] });

      const chips = todos('.calendario-grade .evento');
      expect(chips[0].classList).toContain('evento-realizada');
      expect(chips[0].querySelector('.evento-feriado')?.textContent?.trim()).toBe('Feriado');
      expect(chips[0].getAttribute('aria-label')).toContain('realizada (feriado)');
      expect(chips[1].querySelector('.evento-feriado')).toBeNull();
    });

    it('should show the holiday badge in the list and in the detail panel', async () => {
      await setup({ sessoes: [], aulas: [aulaDeFeriado] });

      expect(todos('.calendario-lista .badge-feriado').map(b => b.textContent?.trim())).toEqual(['Feriado']);

      clicar('.calendario-grade .evento');

      expect(texto('.detalhe-painel .badge-feriado')).toBe('Feriado');
      // Realizada: o painel não oferece "Marcar como realizada".
      expect(todos('.detalhe-acoes .btn-primary').length).toBe(0);
    });

    it('should print the holiday mark in the week grid and in the day list', async () => {
      await setup({ sessoes: [], aulas: [aulaDeFeriado] });

      expect(todos('.impressao-grade .impressao-feriado').map(e => e.textContent?.trim())).toEqual(['Feriado']);

      clicar('.calendario-visoes button:nth-child(2)');

      expect(todos('.impressao-lista .impressao-feriado').map(e => e.textContent?.trim())).toEqual(['(Feriado)']);
    });

    it('should flag a holiday block in the day description', async () => {
      await setup({ bloqueios: [{ ...bloqueioDaQuinta, tipo: 'FERIADO' }] });

      expect(component.rotuloBloqueios(component.grade.dias[4])).toContain('Feriado municipal (feriado)');
    });
  });

  describe('atendimento da aula (issue #303)', () => {
    const aulaSemAtendimento = aula({ id: 21, data: '2026-05-20', horario: '08:00:00', sessaoId: null, temEvolucao: false });
    const aulaSemEvolucao = aula({ id: 22, data: '2026-05-21', horario: '09:00:00', realizada: true, sessaoId: 40, temEvolucao: false });
    const aulaEvoluida = aula({ id: 23, data: '2026-05-22', horario: '10:00:00', realizada: true, sessaoId: 41, temEvolucao: true });
    const aulaDeFeriado = aula({ id: 24, data: '2026-05-19', realizada: true, feriado: true, sessaoId: null, temEvolucao: false });
    const aulas = [aulaSemAtendimento, aulaSemEvolucao, aulaEvoluida, aulaDeFeriado];

    function abrir(aulaId: number): void {
      const indice = component.eventos.filter(e => e.origem === 'AULA')
        .findIndex(e => e.id === aulaId);
      expect(indice).toBeGreaterThanOrEqual(0);
      todos('.calendario-grade .evento-aula')[indice].click();
      fixture.detectChanges();
    }

    function linkAtender(): HTMLAnchorElement | null {
      return (fixture.nativeElement as HTMLElement).querySelector('.detalhe-acoes a[href*="/atendimento"]');
    }

    it('should mark only the done classes in the chip and describe every state in its name', async () => {
      await setup({ sessoes: [], aulas });

      const chips = todos('.calendario-grade .evento-aula');
      // Ordem do período: feriado (19), sem atendimento (20), sem evolução (21), evoluída (22).
      expect(chips.map(chip => chip.querySelector('.evento-atendimento')?.textContent?.trim() ?? null))
        .toEqual([null, null, '!', '✓']);
      expect(chips[0].getAttribute('aria-label')).not.toContain('atendimento');
      expect(chips[1].getAttribute('aria-label')).toContain('sem atendimento');
      expect(chips[2].getAttribute('aria-label')).toContain('sem evolução');
      expect(chips[3].getAttribute('aria-label')).toContain('evoluída');
      expect(todos('.legenda-atendimento').map(e => e.textContent?.trim())).toEqual(['✓', '!']);
    });

    it('should show the atendimento badge in the list', async () => {
      await setup({ sessoes: [], aulas });

      const badges = todos('.calendario-lista .badge-atendimento');
      expect(badges.map(b => b.textContent?.trim())).toEqual(['Sem atendimento', 'Sem evolução', 'Evoluída']);
      expect(badges[1].classList).toContain('badge--warning');
      expect(badges[2].classList).toContain('badge--success');
    });

    it('should print the atendimento of the done classes in the day list', async () => {
      await setup({ sessoes: [], aulas: [aulaSemEvolucao] });
      component.referencia = '2026-05-21';
      clicar('.calendario-visoes button:nth-child(2)');

      expect(todos('.impressao-lista .impressao-atendimento').map(e => e.textContent?.trim()))
        .toEqual(['(Sem evolução)']);
    });

    it('should offer the atendimento of the class to ADMIN and PROFISSIONAL, labelled by what is missing', async () => {
      await setup({ sessoes: [], aulas, papeis: ['PROFISSIONAL'] });

      abrir(21);
      expect(linkAtender()?.textContent?.trim()).toBe('Atender');
      expect(linkAtender()?.getAttribute('href')).toBe('/aulas/21/atendimento');
      expect(texto('.detalhe-painel .badge-atendimento')).toBe('Sem atendimento');

      abrir(22);
      expect(linkAtender()?.textContent?.trim()).toBe('Evoluir');

      abrir(23);
      expect(linkAtender()?.textContent?.trim()).toBe('Ver atendimento');
      expect(linkAtender()?.getAttribute('href')).toBe('/aulas/23/atendimento');
    });

    it('should not offer the atendimento on a holiday class', async () => {
      await setup({ sessoes: [], aulas, papeis: ['ADMIN'] });

      abrir(24);
      expect(linkAtender()).toBeNull();
      expect(todos('.detalhe-painel .badge-atendimento').length).toBe(0);
    });

    it('should not offer the atendimento to RECEPCAO, who keeps "Marcar como realizada"', async () => {
      await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });

      abrir(21);
      expect(linkAtender()).toBeNull();
      expect(texto('.detalhe-acoes .btn-primary')).toBe('Marcar como realizada');
    });

    it('should not offer the atendimento on a session', async () => {
      await setup({ papeis: ['ADMIN'] });

      clicar('.calendario-grade .evento-sessao');
      expect(linkAtender()).toBeNull();
    });
  });

  describe('print (issue #291)', () => {
    function botaoImprimir(): HTMLButtonElement {
      return todos('.page-header button').find(b => b.textContent?.trim() === 'Imprimir') as HTMLButtonElement;
    }

    function linhasDaGrade(): string[][] {
      return todos('.impressao-grade tbody tr').map(tr =>
        Array.from(tr.querySelectorAll('th, td')).map(c => (c.textContent ?? '').replace(/\s+/g, ' ').trim()));
    }

    it('should open the browser print dialog only when the button is clicked', async () => {
      await setup();
      const print = spyOn(window, 'print');
      expect(print).not.toHaveBeenCalled();

      botaoImprimir().click();

      expect(print).toHaveBeenCalledTimes(1);
      expect(texto('.impressao-meta')).toContain('Gerado em');
    });

    it('should not print while the period failed to load', async () => {
      await setup({ erroSessoes: new HttpErrorResponse({ status: 500 }) });
      const print = spyOn(window, 'print');

      expect(botaoImprimir().disabled).toBeTrue();
      component.imprimir();
      expect(print).not.toHaveBeenCalled();
    });

    it('should mark the body and inject the A4 page rule of the view, cleaning up on destroy', async () => {
      await setup();
      const estilo = () => document.getElementById(ID_ESTILO_PAGINA);

      expect(document.body.classList).toContain(CLASSE_BODY_IMPRIMIVEL);
      expect(estilo()?.textContent).toContain('A4 landscape');

      clicar('.calendario-visoes button:nth-child(2)');
      expect(estilo()?.textContent).toContain('A4 portrait');

      fixture.destroy();
      expect(document.body.classList).not.toContain(CLASSE_BODY_IMPRIMIVEL);
      expect(estilo()).toBeNull();
    });

    it('should print the week as a time x day grid, with the professional and cancelled marks', async () => {
      await setup();

      expect(texto('.impressao-titulo')).toContain('Agenda semanal');
      expect(texto('.impressao-titulo')).toContain(component.grade.titulo);
      expect(texto('.impressao-meta')).toContain('Todos os profissionais');
      // O domingo (17) não tem evento nem bloqueio e fica fora (issue #358).
      expect(todos('.impressao-grade thead th').map(th => th.textContent?.trim()))
        .toEqual(['Horário', 'Seg 18', 'Ter 19', 'Qua 20', 'Qui 21', 'Sex 22', 'Sáb 23']);

      const linhas = linhasDaGrade();
      expect(linhas.map(l => l[0])).toEqual(['09:00', '14:00', 'Sem horário']);
      // Colunas: horário, seg(18) … sáb(23). Ana na quarta às 14h, Bruno na
      // quinta sem horário e a sessão cancelada de Célia na sexta às 9h. No
      // lugar do nome da fisio vai a sigla (issue #358).
      expect(linhas[1][3]).toContain('Ana Silva');
      expect(linhas[1][3]).toContain('CF');
      expect(linhas[1][3]).not.toContain('Carla Fisio');
      expect(linhas[2][4]).toContain('Bruno Costa');
      expect(linhas[0][5]).toContain('Célia Dias');
      expect(linhas[0][5]).toContain('Cancelada');
      expect(todos('.impressao-grade .impressao-cancelado').length).toBe(1);
    });

    it('should print only the selected professional', async () => {
      await setup();
      component.filtro.profissionalId = 5;
      component.aplicarFiltros();
      fixture.detectChanges();

      expect(texto('.impressao-meta')).toContain('Diego Pilates');
      const pacientes = todos('.impressao-grade .impressao-paciente').map(e => e.textContent?.trim());
      expect(pacientes).toEqual(['Célia Dias']);
      // Com um profissional só, repetir o nome dele em cada célula seria ruído.
      expect(todos('.impressao-grade .impressao-detalhe').map(e => e.textContent?.trim())).toEqual(['Cancelada']);
    });

    it('should print the day as a list in time order', async () => {
      await setup({
        sessoes: [
          sessaoDoDia,
          sessao({ id: 9, dataHora: '2026-05-20T08:00', pacienteId: 40, nomePaciente: 'Davi Lima' })
        ],
        aulas: []
      });

      clicar('.calendario-visoes button:nth-child(2)');

      expect(texto('.impressao-titulo')).toContain('Agenda do dia');
      expect(todos('.impressao-grade').length).toBe(0);
      const linhas = todos('.impressao-lista tbody tr').map(tr => tr.querySelectorAll('td')[1].textContent?.trim());
      expect(linhas).toEqual(['Davi Lima', 'Ana Silva']);
    });

    describe('folha da issue #358', () => {
      afterEach(() => (document.title = 'Carlesso Pilates'));

      it('should list the professionals of the sheet with sigla and the reception color', async () => {
        await setup();

        const itens = todos('.impressao-legenda-item');
        expect(itens.map(i => i.textContent?.replace(/\s+/g, ' ').trim()))
          .toEqual(['CF Carla Fisio', 'DP Diego Pilates', 'S/P Sem profissional']);
        // Sem cor no cadastro, a automática pela ordem do id: rosa e azul.
        expect(itens[0].style.getPropertyValue('--imp-destaque')).toBe('#be185d');
        expect(itens[1].style.getPropertyValue('--imp-destaque')).toBe('#1d4ed8');
        const ana = todos('.impressao-grade .impressao-evento').find(e => e.textContent?.includes('Ana Silva')) as HTMLElement;
        expect(ana.style.getPropertyValue('--imp-fundo')).toBe('#fce7f3');
      });

      it('should print a sunday that only has a block', async () => {
        await setup({ bloqueios: [bloqueio({ id: 9, dataInicio: '2026-05-17', motivo: 'Mutirão' })] });

        const cabecalho = todos('.impressao-grade thead th').map(th => th.textContent?.replace(/\s+/g, ' ').trim());
        expect(cabecalho.length).toBe(8);
        expect(cabecalho[7]).toContain('Dom 17');
      });

      it('should print capitalised names as "Nome Sobrenome" only on the sheet', async () => {
        await setup({ sessoes: [sessao({ id: 7, dataHora: '2026-05-20T14:00', nomePaciente: 'MARIA DA SILVA' })], aulas: [] });

        expect(todos('.impressao-grade .impressao-paciente').map(e => e.textContent?.trim())).toEqual(['Maria da Silva']);
      });

      it('should name the PDF after the period while printing and restore the tab title afterwards', async () => {
        await setup();
        document.title = 'Carlesso Pilates';

        window.dispatchEvent(new Event('beforeprint'));
        expect(document.title).toBe('Agenda Carlesso Pilates - 17 a 23-05-2026');

        window.dispatchEvent(new Event('afterprint'));
        expect(document.title).toBe('Carlesso Pilates');
      });

      it('should add the filtered professional and the day to the name', async () => {
        await setup();
        document.title = 'Carlesso Pilates';
        component.filtro.profissionalId = 5;
        component.aplicarFiltros();
        clicar('.calendario-visoes button:nth-child(2)');

        window.dispatchEvent(new Event('beforeprint'));
        expect(document.title).toBe('Agenda Carlesso Pilates - 20-05-2026 - Diego');
        window.dispatchEvent(new Event('afterprint'));
      });

      it('should renew the generation time on Ctrl+P too', async () => {
        await setup();
        component.geradoEm = 'antigo';

        window.dispatchEvent(new Event('beforeprint'));
        window.dispatchEvent(new Event('afterprint'));

        expect(component.geradoEm).not.toBe('antigo');
      });

      it('should stop listening to the print events after leaving the screen', async () => {
        await setup();
        document.title = 'Carlesso Pilates';
        window.dispatchEvent(new Event('beforeprint'));

        fixture.destroy();
        expect(document.title).toBe('Carlesso Pilates');
        window.dispatchEvent(new Event('beforeprint'));
        expect(document.title).toBe('Carlesso Pilates');
      });

      it('should color the rows of the day list and show the sigla with the name', async () => {
        await setup();
        clicar('.calendario-visoes button:nth-child(2)');

        const [linha] = todos('.impressao-lista tbody tr') as HTMLElement[];
        expect(linha.style.getPropertyValue('--imp-destaque')).toBe('#be185d');
        expect(linha.querySelectorAll('td')[3].textContent?.replace(/\s+/g, ' ').trim()).toBe('CF Carla Fisio');
      });
    });

    it('should keep the sheet out of the screen', async () => {
      await setup();
      const folha = (fixture.nativeElement as HTMLElement).querySelector('.agenda-impressao') as HTMLElement;

      expect(folha.getAttribute('aria-hidden')).toBe('true');
      expect(getComputedStyle(folha).display).toBe('none');
    });
  });

  describe('confirmação e ausência (issue #334)', () => {
    const confirmada = aula({
      id: 31, data: '2026-05-20', horario: '08:00:00', pacienteNome: 'Ana Confirmada', statusConfirmacao: 'CONFIRMADA',
      confirmacaoPor: 'recepcao@x.com', confirmacaoEm: '2026-05-19T17:30:00', numeroNoPacote: 1, aulasPacote: 4
    });
    const naoVem = aula({
      id: 32, data: '2026-05-21', horario: '09:00:00', pacienteNome: 'Vagner', statusConfirmacao: 'NAO_VEM',
      desfechoAusencia: 'REPOSICAO', confirmacaoObservacao: 'Filho doente'
    });
    // `sessaoId`/`temEvolucao` como a API manda: a pendente sem atendimento é `SEM_ATENDIMENTO`.
    const pendente = aula({
      id: 33, data: '2026-05-22', horario: '10:00:00', pacienteNome: 'Paula', reposicao: true, sessaoId: null, temEvolucao: false
    });
    const comSessao = aula({
      id: 34, data: '2026-05-23', horario: '10:00:00', pacienteNome: 'Rui', sessaoId: 80, temEvolucao: false
    });
    const aulas = [confirmada, naoVem, pendente, comSessao];

    function abrir(aulaId: number): void {
      const indice = component.eventos.filter(e => e.origem === 'AULA').findIndex(e => e.id === aulaId);
      todos('.calendario-grade .evento-aula')[indice].click();
      fixture.detectChanges();
    }

    function botaoConfirmacao(rotulo: string): HTMLButtonElement | null {
      return todos('.detalhe-acoes-confirmacao button').find(b => b.textContent?.trim() === rotulo) as HTMLButtonElement ?? null;
    }

    it('should paint the ✓, the strike-through, the package position and the replacement seal in the week grid', async () => {
      await setup({ sessoes: [], aulas });
      const chips = todos('.calendario-grade .evento-aula');
      expect(chips[0].querySelector('.evento-confirmada')?.textContent?.trim()).toBe('✓');
      expect(chips[0].querySelector('.evento-posicao')?.textContent?.trim()).toBe('1/4');
      expect(chips[0].getAttribute('aria-label')).toContain('confirmada');
      expect(chips[0].getAttribute('aria-label')).toContain('aula 1 de 4 do pacote');
      expect(chips[1].classList).toContain('evento-nao-vem');
      expect(chips[1].getAttribute('aria-label')).toContain('não vem (reposição)');
      expect(chips[2].querySelector('.evento-reposicao')?.textContent?.trim()).toBe('Reposição');
      expect(chips[2].classList).not.toContain('evento-nao-vem');
      expect(todos('.legenda-confirmada').length).toBe(1);
    });

    it('should show the same marks in the day list and on the printed sheets', async () => {
      await setup({ sessoes: [], aulas });
      expect(todos('.calendario-lista .evento-confirmada').length).toBe(1);
      expect(todos('.calendario-lista .badge-reposicao').length).toBe(1);
      expect(todos('.impressao-grade .impressao-confirmada').length).toBe(1);
      expect(todos('.impressao-grade .impressao-nao-vem').length).toBe(1);
      expect(todos('.impressao-grade .impressao-posicao').map(e => e.textContent?.trim())).toEqual(['1/4']);

      clicar('.calendario-visoes button:nth-child(2)');
      clicar('[aria-label="Próximo dia"]');
      expect(todos('.impressao-lista tr.impressao-nao-vem').length).toBe(1);
      expect(texto('.impressao-lista tr.impressao-nao-vem')).toContain('(Não vem)');
    });

    it('should let RECEPCAO confirm from the panel and reload the period', async () => {
      await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });
      aulaServiceSpy.confirmar.and.returnValue(of({ ...pendente, statusConfirmacao: 'CONFIRMADA' }));
      abrir(33);
      expect(texto('[data-testid="detalhe-confirmacao"]')).toContain('Pendente');
      expect(botaoConfirmacao('Desfazer')).toBeNull();
      botaoConfirmacao('Confirmar')!.click();
      fixture.detectChanges();

      expect(aulaServiceSpy.confirmar).toHaveBeenCalledOnceWith(33, { status: 'CONFIRMADA' });
      expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledTimes(2);
      expect(texto('.alert-success')).toBe('Aula confirmada.');
    });

    it('should show who marked it and offer only "Desfazer" on an absence', async () => {
      await setup({ sessoes: [], aulas, papeis: ['ADMIN'] });
      abrir(32);
      const detalhe = texto('[data-testid="detalhe-confirmacao"]');
      expect(detalhe).toContain('Não vem');
      expect(detalhe).toContain('Direito a reposição');
      expect(detalhe).toContain('Filho doente');
      expect(botaoConfirmacao('Confirmar')).toBeNull();
      expect(botaoConfirmacao('Não vem')).toBeNull();
      // A aula "Não vem" não aceita "Marcar como realizada" nem atendimento.
      expect(todos('.detalhe-acoes .btn-primary').map(b => b.textContent?.trim())).toEqual([]);

      aulaServiceSpy.confirmar.and.returnValue(of({ ...naoVem, statusConfirmacao: 'PENDENTE', desfechoAusencia: null }));
      botaoConfirmacao('Desfazer')!.click();
      fixture.detectChanges();
      expect(aulaServiceSpy.confirmar).toHaveBeenCalledOnceWith(32, { status: 'PENDENTE' });
    });

    it('should describe the confirmation author and time', async () => {
      await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });
      abrir(31);
      expect(texto('[data-testid="detalhe-confirmacao"]')).toContain('Confirmada por recepcao@x.com em 19/05 às 17:30');
    });

    it('should open the "Não vem" dialog from the panel and reload after it', async () => {
      await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });
      abrir(33);
      botaoConfirmacao('Não vem')!.click();
      fixture.detectChanges();
      expect(todos('app-nao-vem-dialog').length).toBe(1);
      expect(texto('app-nao-vem-dialog')).toContain('Paula avisou que não vem');

      component.aoConcluirNaoVem({ ...pendente, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REALIZADA', realizada: true });
      fixture.detectChanges();
      expect(todos('app-nao-vem-dialog').length).toBe(0);
      expect(component.sucesso).toContain('realizada');
      expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledTimes(2);
    });

    it('should not offer "Não vem" on a class with a linked session (the API refuses it)', async () => {
      await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });
      abrir(34);
      expect(botaoConfirmacao('Confirmar')).not.toBeNull();
      expect(botaoConfirmacao('Não vem')).toBeNull();
    });

    it('should show the API refusal inside the panel', async () => {
      await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });
      aulaServiceSpy.confirmar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409, error: { detail: 'Aula reservada não tem confirmação' }
      })));
      abrir(33);
      botaoConfirmacao('Confirmar')!.click();
      fixture.detectChanges();
      expect(texto('.detalhe-painel .alert-danger')).toBe('Aula reservada não tem confirmação');
    });

    it('should let PROFISSIONAL see the marks but not change them', async () => {
      await setup({ sessoes: [], aulas, papeis: ['PROFISSIONAL'] });
      expect(todos('.calendario-grade .evento-confirmada').length).toBe(1);
      abrir(33);
      expect(texto('[data-testid="detalhe-confirmacao"]')).toContain('Pendente');
      // O grupo aparece só com o Remarcar (issue #349).
      expect(todos('.detalhe-acoes-confirmacao button').map(b => b.textContent?.trim())).toEqual(['Remarcar']);
      expect(todos('a[href="/agenda/confirmacoes"]').length).toBe(0);
    });

    it('should link to the confirmations screen for RECEPCAO', async () => {
      await setup({ sessoes: [], aulas, papeis: ['RECEPCAO'] });
      expect(todos('a[href="/agenda/confirmacoes"]').length).toBe(1);
    });

    it('should not offer confirmation on a holiday class', async () => {
      await setup({ sessoes: [], aulas: [aula({ id: 40, data: '2026-05-20', realizada: true, feriado: true })], papeis: ['RECEPCAO'] });
      abrir(40);
      expect(todos('[data-testid="detalhe-confirmacao"]').length).toBe(0);
      expect(todos('.detalhe-acoes-confirmacao').length).toBe(0);
    });
  });

  describe('remarcar (issue #349)', () => {
    const pendente = aula({
      id: 51, data: '2026-05-20', horario: '08:00:00', pacienteNome: 'Paula', profissionalId: 3, profissionalNome: 'Carla Fisio'
    });

    function botaoRemarcar(): HTMLButtonElement | null {
      return todos('.detalhe-painel button').find(b => b.textContent?.trim() === 'Remarcar') as HTMLButtonElement ?? null;
    }

    function remarcarPara(data: string, horario?: string): void {
      botaoRemarcar()!.click();
      fixture.detectChanges();
      preencher('#remarcarData', data);
      if (horario !== undefined) preencher('#remarcarHorario', horario);
      clicar('app-remarcar-aula-dialog .dialog-actions .btn-primary');
    }

    function preencher(seletor: string, valor: string): void {
      const campo = (fixture.nativeElement as HTMLElement).querySelector(seletor) as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    for (const papel of ['ADMIN', 'PROFISSIONAL', 'RECEPCAO'] as UserRole[]) {
      it(`should offer it on a pending class to ${papel}`, async () => {
        await setup({ sessoes: [], aulas: [pendente], papeis: [papel] });
        clicar('.calendario-grade .evento');
        expect(botaoRemarcar()).not.toBeNull();
      });
    }

    it('should not offer it on a done, reserved or holiday class', async () => {
      await setup({
        sessoes: [],
        aulas: [
          aula({ id: 52, data: '2026-05-19', realizada: true }),
          aula({ id: 53, data: '2026-05-20', realizada: true, reservada: true }),
          aula({ id: 54, data: '2026-05-21', realizada: true, feriado: true }),
          aula({ id: 55, data: '2026-05-22', realizada: false, reservada: true })
        ],
        papeis: ['RECEPCAO']
      });
      for (const chip of todos('.calendario-grade .evento')) {
        chip.click();
        fixture.detectChanges();
        expect(todos('.detalhe-painel').length).toBe(1);
        expect(botaoRemarcar()).toBeNull();
      }
    });

    it('should not offer it on a session', async () => {
      await setup({ aulas: [], papeis: ['RECEPCAO'] });
      clicar('.calendario-grade .evento');
      expect(todos('.detalhe-painel').length).toBe(1);
      expect(botaoRemarcar()).toBeNull();
    });

    const aberturas = [
      { visao: 'semanal', chip: '.calendario-grade .evento' },
      { visao: 'diaria', chip: '.calendario-lista .agenda-evento' },
      { visao: 'recepcao', chip: null }
    ] as const;
    for (const { visao, chip } of aberturas) {
      it(`should reschedule and reload the same period in the ${visao} view`, async () => {
        await setup({ sessoes: [], aulas: [pendente], papeis: ['RECEPCAO'] });
        component.filtro.profissionalId = 3;
        const rotulos = { semanal: 'Semanal', diaria: 'Diária', recepcao: 'Recepção' };
        todos('.calendario-visoes button').find(b => b.textContent?.trim() === rotulos[visao])!.click();
        fixture.detectChanges();
        // O chip da Recepção é do componente dela; aqui basta o evento que ele emite.
        if (chip === null) {
          fixture.debugElement.query(By.directive(AgendaRecepcaoComponent))
            .triggerEventHandler('selecionar', component.eventos[0]);
          fixture.detectChanges();
        } else {
          clicar(chip);
        }
        const periodo = aulaServiceSpy.listarPorPeriodo.calls.mostRecent().args;
        const cargas = aulaServiceSpy.listarPorPeriodo.calls.count();
        aulaServiceSpy.remarcar.and.returnValue(of({ ...pendente, horario: '10:00:00' }));

        remarcarPara('2026-05-20', '10:00');

        expect(aulaServiceSpy.remarcar).toHaveBeenCalledOnceWith(51, '2026-05-20', '10:00');
        expect(todos('app-remarcar-aula-dialog').length).toBe(0);
        expect(todos('.detalhe-painel').length).toBe(0);
        expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledTimes(cargas + 1);
        expect(aulaServiceSpy.listarPorPeriodo.calls.mostRecent().args).toEqual(periodo);
        expect(component.visao).toBe(visao);
        expect(component.filtro.profissionalId).toBe(3);
        expect(texto('.alert-success')).toBe('Aula de Paula remarcada para 20 de maio de 2026 às 10:00.');
      });
    }

    it('should keep the period when the class goes to another week, telling the kept time', async () => {
      await setup({ sessoes: [], aulas: [pendente], papeis: ['RECEPCAO'] });
      clicar('.calendario-grade .evento');
      aulaServiceSpy.remarcar.and.returnValue(of({ ...pendente, data: '2026-06-03' }));

      remarcarPara('2026-06-03', '');

      expect(aulaServiceSpy.remarcar).toHaveBeenCalledOnceWith(51, '2026-06-03', null);
      expect(texto('.calendario-titulo')).toBe('17 a 23 de maio de 2026');
      expect(aulaServiceSpy.listarPorPeriodo.calls.mostRecent().args).toEqual(['2026-05-17', '2026-05-23']);
      expect(texto('.alert-success')).toBe('Aula de Paula remarcada para 3 de junho de 2026 às 08:00.');
    });

    it('should reschedule a pending replacement, which comes back as "Reposição"', async () => {
      const ausente = aula({ ...pendente, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO' });
      await setup({ sessoes: [], aulas: [ausente], papeis: ['RECEPCAO'] });
      clicar('.calendario-grade .evento');
      const reposta = { ...pendente, data: '2026-05-22', reposicao: true };
      aulaServiceSpy.remarcar.and.returnValue(of(reposta));
      aulaServiceSpy.listarPorPeriodo.and.returnValue(of([reposta]));

      remarcarPara('2026-05-22');

      expect(texto('.calendario-grade .evento-reposicao')).toBe('Reposição');
    });

    it('should keep the dialog and the panel open on a 409, with the filled fields', async () => {
      await setup({ sessoes: [], aulas: [pendente], papeis: ['RECEPCAO'] });
      clicar('.calendario-grade .evento');
      aulaServiceSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409, error: { detail: 'a capacidade por horário é 3' }
      })));

      remarcarPara('2026-05-21', '18:00');

      expect(texto('.dialog .remarcar-erro')).toBe('a capacidade por horário é 3');
      expect(todos('.detalhe-painel').length).toBe(1);
      expect((todos('#remarcarData')[0] as HTMLInputElement).value).toBe('2026-05-21');
      expect((todos('#remarcarHorario')[0] as HTMLInputElement).value).toBe('18:00');
      expect(aulaServiceSpy.listarPorPeriodo).toHaveBeenCalledTimes(1);
    });

    it('should tell the dialog that the class is confirmed, and close it on cancel', async () => {
      await setup({ sessoes: [], aulas: [{ ...pendente, statusConfirmacao: 'CONFIRMADA' }], papeis: ['PROFISSIONAL'] });
      clicar('.calendario-grade .evento');
      botaoRemarcar()!.click();
      fixture.detectChanges();
      expect(texto('.remarcar-confirmada')).toContain('volta a pendente');

      clicar('app-remarcar-aula-dialog .dialog-actions .btn-outline');
      expect(todos('app-remarcar-aula-dialog').length).toBe(0);
      expect(todos('.detalhe-painel').length).toBe(1);
    });
  });

  describe('modalidade e observação (issue #335)', () => {
    const online = aula({
      id: 41, data: '2026-05-20', horario: '08:00:00', pacienteNome: 'Raquel', modalidade: 'ONLINE', observacao: '09/12 apenas'
    });
    const presencial = aula({ id: 42, data: '2026-05-21', horario: '09:00:00', pacienteNome: 'Paula' });

    function abrir(aulaId: number): void {
      const indice = component.eventos.filter(e => e.origem === 'AULA').findIndex(e => e.id === aulaId);
      todos('.calendario-grade .evento-aula')[indice].click();
      fixture.detectChanges();
    }

    it('should show the modality label and the truncated note in the chip, with the full text in the title', async () => {
      await setup({ sessoes: [], aulas: [online, presencial], papeis: ['RECEPCAO'] });
      const [chipOnline, chipPresencial] = todos('.calendario-grade .evento-aula');
      expect(chipOnline.querySelector('.evento-modalidade')?.textContent?.trim()).toBe('Online');
      expect(chipOnline.querySelector('.evento-observacao')?.textContent?.trim()).toBe('09/12 apenas');
      expect(chipOnline.getAttribute('title')).toContain('obs.: 09/12 apenas');
      expect(chipPresencial.querySelector('.evento-modalidade')).toBeNull();
      expect(chipPresencial.querySelector('.evento-observacao')).toBeNull();
    });

    it('should put modality and note on a second line of the chip, keeping the name on the first', async () => {
      await setup({ sessoes: [], aulas: [online, presencial], papeis: ['RECEPCAO'] });
      const [chipOnline, chipPresencial] = todos('.calendario-grade .evento-aula');
      expect(chipOnline.classList).toContain('evento--detalhes');
      const detalhes = chipOnline.querySelector('.evento-detalhes');
      expect(detalhes?.querySelector('.evento-modalidade')).not.toBeNull();
      expect(detalhes?.querySelector('.evento-observacao')).not.toBeNull();
      expect(detalhes?.querySelector('.evento-titulo')).toBeNull();
      expect(chipPresencial.classList).not.toContain('evento--detalhes');
      expect(chipPresencial.querySelector('.evento-detalhes')).toBeNull();
    });

    it('should show both in the day list and on the printed sheets', async () => {
      await setup({ sessoes: [], aulas: [online, presencial], papeis: ['RECEPCAO'] });
      expect(todos('.calendario-lista .badge-modalidade').map(e => e.textContent?.trim())).toEqual(['Online']);
      expect(todos('.calendario-lista .evento-observacao').map(e => e.textContent?.trim())).toEqual(['09/12 apenas']);
      const folha = todos('.impressao-grade .impressao-detalhe').map(e => e.textContent?.trim());
      expect(folha).toContain('Online');
      expect(folha).toContain('09/12 apenas');
    });

    it('should offer the edit form in the class panel to the agenda roles and reload after saving', async () => {
      await setup({ sessoes: [], aulas: [online], papeis: ['PROFISSIONAL'] });
      abrir(41);
      const form = (fixture.nativeElement as HTMLElement).querySelector('app-aula-detalhes-form');
      expect(form).not.toBeNull();
      const chamadas = aulaServiceSpy.listarPorPeriodo.calls.count();

      component.aoSalvarDetalhes();
      fixture.detectChanges();

      expect(component.eventoSelecionado).toBeNull();
      expect(texto('.alert-success')).toContain('Modalidade e observação salvas');
      expect(aulaServiceSpy.listarPorPeriodo.calls.count()).toBe(chamadas + 1);
    });

    it('should not offer the form on a session', async () => {
      await setup({ sessoes: [sessaoDoDia], aulas: [], papeis: ['RECEPCAO'] });
      todos('.calendario-grade .evento-sessao')[0].click();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).querySelector('app-aula-detalhes-form')).toBeNull();
      expect(component.podeEditarDetalhes).toBeFalse();
    });
  });

  describe('quadro de recados (issue #336)', () => {
    it('should show the board beside the agenda for the team, on the day of the period', async () => {
      await setup({ papeis: ['RECEPCAO'] });
      expect((fixture.nativeElement as HTMLElement).querySelector('app-quadro-recados')).not.toBeNull();
      expect(todos('.agenda-corpo--recados').length).toBe(1);
      expect(recadoServiceSpy.listar).toHaveBeenCalledWith({ data: '2026-05-20' });
      expect(component.profissionalDosRecados).toBeNull();
    });

    it('should keep the printed sheet as a direct child of the component', async () => {
      await setup({ papeis: ['RECEPCAO'] });
      const folha = (fixture.nativeElement as HTMLElement).querySelector('.agenda-impressao');
      expect(folha?.parentElement).toBe(fixture.nativeElement);
    });

    it('should not render the board without a team role', async () => {
      await setup({ papeis: [] });
      expect((fixture.nativeElement as HTMLElement).querySelector('app-quadro-recados')).toBeNull();
    });
  });

  describe('lateral na Recepção (issue #350)', () => {
    beforeEach(() => localStorage.removeItem(CHAVE_QUADRO_ABERTO));
    afterEach(() => localStorage.removeItem(CHAVE_QUADRO_ABERTO));

    const recolhido = () => todos('.agenda-corpo--recolhido').length === 1;
    const alternar = () => {
      todos('.quadro__toggle')[0].click();
      fixture.detectChanges();
    };

    it('should free the side only in the reception view with the board collapsed', async () => {
      await setup({ papeis: ['RECEPCAO'] });
      component.alterarVisao('recepcao');
      fixture.detectChanges();
      const quadro = todos('app-quadro-recados')[0];
      expect(recolhido()).toBeFalse();

      alternar();
      expect(recolhido()).toBeTrue();

      component.alterarVisao('semanal');
      fixture.detectChanges();
      expect(recolhido()).toBeFalse();

      component.alterarVisao('recepcao');
      fixture.detectChanges();
      alternar();
      expect(recolhido()).toBeFalse();
      expect(todos('app-quadro-recados')[0]).toBe(quadro);
    });

    it('should start with the side free when the board was left collapsed', async () => {
      localStorage.setItem(CHAVE_QUADRO_ABERTO, 'false');
      await setup({ papeis: ['RECEPCAO'] });
      component.alterarVisao('recepcao');
      fixture.detectChanges();
      expect(recolhido()).toBeTrue();
    });
  });
});
