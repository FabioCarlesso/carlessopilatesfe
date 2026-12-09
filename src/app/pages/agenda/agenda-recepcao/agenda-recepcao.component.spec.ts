import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { UserRole } from '../../../core/models/auth';
import { BloqueioAgendaResponseDTO } from '../../../core/models/bloqueio-agenda';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { RelatorioOcupacaoDTO } from '../../../core/models/relatorio-ocupacao';
import { AuthService } from '../../../core/services/auth.service';
import { RelatorioService } from '../../../core/services/relatorio.service';
import { CalendarioEvento, montarGrade } from '../../../shared/utils/calendario';
import { PALETA_PROFISSIONAIS } from '../../../shared/utils/agenda-recepcao';
import { isOnPush } from '../../../../testing/onpush';
import { AgendaRecepcaoComponent, CHAVE_MOSTRAR_PROFISSIONAIS } from './agenda-recepcao.component';

const HOJE = '2026-12-09';

let sequencia = 0;
function evento(dados: Partial<CalendarioEvento> & { dia: string }): CalendarioEvento {
  sequencia += 1;
  return {
    chave: `AULA-${sequencia}`,
    origem: 'AULA',
    id: sequencia,
    horario: '07:00',
    duracao: null,
    titulo: 'Paciente',
    rotulo: 'Aula',
    status: 'AGENDADA',
    statusLabel: 'Agendada',
    feriado: false,
    reservada: false,
    tipo: null,
    profissional: 'Claudia',
    profissionalId: 1,
    pacienteId: sequencia,
    paciente: 'Paciente',
    descricao: `Aula ${sequencia}`,
    link: [],
    ...dados
  };
}

function profissional(id: number, nome: string): ProfissionalResponseDTO {
  return {
    version: 0,
    id,
    nome,
    email: `${nome}@email.com`,
    cpf: '111.111.111-11',
    telefone: null,
    numeroRegistro: null,
    tipoContrato: 'PJ',
    percentualPagamentoAula: 50,
    dataInicio: '2024-01-01',
    ativo: true
  };
}

const eventosDaSemana = [
  evento({ dia: '2026-12-09', paciente: 'Marcinha', pacienteId: 11 }),
  evento({ dia: '2026-12-09', paciente: 'Jane', pacienteId: 12 }),
  evento({ dia: '2026-12-09', paciente: 'Raquel', pacienteId: 13, profissionalId: 2, profissional: 'Camila' }),
  evento({
    dia: '2026-12-10', horario: '18:00', paciente: 'Vagner', pacienteId: 14, status: 'REALIZADA',
    statusLabel: 'Realizada', atendimento: 'SEM_EVOLUCAO'
  })
];

describe('AgendaRecepcaoComponent', () => {
  let fixture: ComponentFixture<AgendaRecepcaoComponent>;
  let component: AgendaRecepcaoComponent;
  let relatorioSpy: jasmine.SpyObj<RelatorioService>;

  async function setup(opcoes: {
    eventos?: CalendarioEvento[];
    bloqueios?: BloqueioAgendaResponseDTO[];
    papeis?: UserRole[];
    erroOcupacao?: boolean;
    capacidade?: number;
    vinculado?: number | null;
  } = {}) {
    const papeis = opcoes.papeis ?? ['RECEPCAO'];
    const vinculado = opcoes.vinculado ?? null;
    relatorioSpy = jasmine.createSpyObj('RelatorioService', ['relatorioOcupacao']);
    relatorioSpy.relatorioOcupacao.and.returnValue(
      opcoes.erroOcupacao
        ? throwError(() => new HttpErrorResponse({ status: 500 }))
        : of({ capacidadePorHorario: opcoes.capacidade ?? 3 } as RelatorioOcupacaoDTO)
    );

    await TestBed.configureTestingModule({
      imports: [AgendaRecepcaoComponent],
      providers: [
        { provide: RelatorioService, useValue: relatorioSpy },
        {
          provide: AuthService,
          useValue: {
            hasAnyRole: (aceitos: readonly UserRole[]) => aceitos.some(p => papeis.includes(p)),
            getCurrentUserRoles: () => papeis,
            getProfissionalVinculadoId: () => vinculado
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AgendaRecepcaoComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('dias', montarGrade('semanal', HOJE, opcoes.eventos ?? eventosDaSemana, HOJE).dias);
    fixture.componentRef.setInput('bloqueios', opcoes.bloqueios ?? []);
    fixture.componentRef.setInput('profissionais', [profissional(1, 'Claudia'), profissional(2, 'Camila')]);
    fixture.componentRef.setInput('hoje', HOJE);
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function todos(seletor: string): HTMLElement[] {
    return Array.from(el().querySelectorAll(seletor));
  }

  beforeEach(() => localStorage.removeItem(CHAVE_MOSTRAR_PROFISSIONAIS));

  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem(CHAVE_MOSTRAR_PROFISSIONAIS);
  });

  it('should use OnPush change detection', () => {
    expect(isOnPush(AgendaRecepcaoComponent)).toBeTrue();
  });

  it('marks the class with an open payment (issue #347)', async () => {
    await setup({
      eventos: [
        evento({ dia: HOJE, pagamento: 'VENCIDO' }),
        evento({ dia: HOJE, pagamento: 'PENDENTE' }),
        evento({ dia: HOJE, pagamento: null })
      ]
    });
    const selos = todos('.rc-grade .evento-pagamento');
    expect(selos.map(s => s.textContent?.trim())).toEqual(['Pgto. vencido', 'Pgto. pendente']);
    expect(selos.map(s => s.classList.contains('evento-pagamento--vencido'))).toEqual([true, false]);
    expect(todos('.rc-grade .rc-chip--pagamento').length).toBe(2);
  });

  it('shows Monday to Saturday with one sub-line per professional in each time', async () => {
    await setup();

    const cabecalhos = todos('.rc-grade thead th').map(th => th.textContent?.trim() ?? '');
    expect(cabecalhos.slice(2).map(t => t.slice(0, 3))).toEqual(['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']);

    const fisios = todos('.rc-grade tbody .rc-fisio').map(th => th.textContent?.trim());
    expect(fisios).toEqual(['Claudia', 'Camila', 'Claudia']);
    expect(todos('.rc-grade tbody .rc-horario').map(th => th.textContent?.trim())).toEqual(['07:00', '18:00']);
    expect(todos('.rc-grade tbody .rc-horario')[0].getAttribute('rowspan')).toBe('2');
  });

  it('puts the class in the same cell with the occupation and the free slot highlighted', async () => {
    await setup();

    const celula = el().querySelector('.rc-grade tbody tr .rc-celula[data-dia="2026-12-09"]') as HTMLElement;
    expect(Array.from(celula.querySelectorAll('.rc-chip-nome')).map(n => n.textContent?.trim())).toEqual(['Jane', 'Marcinha']);
    const ocupacao = celula.querySelector('.rc-ocupacao') as HTMLElement;
    expect(ocupacao.textContent?.trim()).toBe('2/3 · 1 vaga');
    expect(ocupacao.classList).toContain('rc-vaga');
    expect(relatorioSpy.relatorioOcupacao).toHaveBeenCalledOnceWith({ semana: HOJE });
  });

  it('paints each sub-line with the professional color and shows the legend', async () => {
    await setup();

    const linha = el().querySelector('.rc-grade tbody tr.cor') as HTMLElement;
    expect(linha.style.getPropertyValue('--rc-fundo-claro')).toBe(PALETA_PROFISSIONAIS[0].claro.fundo);
    expect(linha.style.getPropertyValue('--rc-texto-escuro')).toBe(PALETA_PROFISSIONAIS[0].escuro.texto);
    const legenda = todos('.rc-legenda-item').map(li => li.textContent?.trim());
    expect(legenda.slice(0, 2)).toEqual(['Claudia', 'Camila']);
  });

  it('shows the situation by mark, not only by color', async () => {
    await setup();

    const realizada = todos('.rc-grade .rc-chip').find(chip => chip.textContent?.includes('Vagner')) as HTMLElement;
    expect(realizada.querySelector('.rc-marca')?.textContent?.trim()).toBe('!');
    expect(realizada.getAttribute('aria-label')).toBe('Aula 4');
  });

  it('shows only the count when the capacity is not available to the role', async () => {
    await setup({ papeis: ['PROFISSIONAL'] });

    expect(relatorioSpy.relatorioOcupacao).not.toHaveBeenCalled();
    const celula = el().querySelector('.rc-celula[data-dia="2026-12-09"]') as HTMLElement;
    expect(celula.querySelector('.rc-ocupacao')?.textContent?.trim()).toBe('2 alunos');
  });

  it('shows only the count when the occupation report fails', async () => {
    await setup({ erroOcupacao: true });

    expect(component.capacidade()).toBeNull();
    const celula = el().querySelector('.rc-celula[data-dia="2026-12-09"]') as HTMLElement;
    expect(celula.querySelector('.rc-ocupacao')?.textContent?.trim()).toBe('2 alunos');
  });

  it('emits the clicked event so the agenda opens its action panel', async () => {
    await setup();
    const emitidos: CalendarioEvento[] = [];
    component.selecionar.subscribe(e => emitidos.push(e));

    (el().querySelector('.rc-grade .rc-chip') as HTMLElement).click();

    expect(emitidos.length).toBe(1);
    expect(emitidos[0].paciente).toBe('Jane');
  });

  it('highlights the event open in the panel', async () => {
    await setup();
    fixture.componentRef.setInput('chaveSelecionada', eventosDaSemana[0].chave);
    fixture.detectChanges();

    expect(todos('.rc-grade .rc-chip-selecionado').map(c => c.textContent?.trim())).toEqual(['Marcinha']);
  });

  it('marks a full-day studio block in every sub-line and in the column header', async () => {
    await setup({
      bloqueios: [{
        id: 1, dataInicio: '2026-12-09', dataFim: '2026-12-09', horaInicio: null, horaFim: null, diaInteiro: true,
        motivo: 'Feriado municipal', dataCriacao: '2026-01-01T00:00:00', dataAtualizacao: null
      }]
    });

    const daQuarta = todos('.rc-grade .rc-celula[data-dia="2026-12-09"]');
    expect(daQuarta.length).toBe(3);
    expect(daQuarta.every(td => td.classList.contains('rc-celula-bloqueada'))).toBeTrue();
    expect(el().querySelector('.rc-col-bloqueada')?.textContent).toContain('Feriado municipal');
  });

  it('hatches only the covered times of a partial block, not the whole column', async () => {
    await setup({
      bloqueios: [{
        id: 2, dataInicio: '2026-12-10', dataFim: '2026-12-10', horaInicio: '17:30:00', horaFim: '19:00:00',
        diaInteiro: false, motivo: 'Manutenção', dataCriacao: '2026-01-01T00:00:00', dataAtualizacao: null
      }]
    });

    expect(el().querySelector('.rc-col-bloqueada')).toBeNull();
    const daQuinta = todos('.rc-grade .rc-celula[data-dia="2026-12-10"]');
    expect(daQuinta.map(td => td.classList.contains('rc-celula-bloqueada'))).toEqual([false, false, true]);
    expect(el().querySelector('.rc-bloqueio-marca')?.textContent).toContain('Manutenção');
  });

  it('opens the mobile day on today and switches days', async () => {
    await setup();

    expect(component.diaMobile()).toBe(HOJE);
    expect(todos('.rc-dia .rc-dia-hora').map(h => h.textContent?.trim())).toEqual(['07:00']);
    expect(todos('.rc-dia .rc-turma .rc-fisio').map(s => s.textContent?.trim())).toEqual(['Claudia', 'Camila']);

    const quinta = todos('.rc-dias button').find(b => b.textContent?.includes('10/12')) as HTMLElement;
    quinta.click();
    fixture.detectChanges();

    expect(quinta.getAttribute('aria-pressed')).toBe('true');
    expect(todos('.rc-dia .rc-dia-hora').map(h => h.textContent?.trim())).toEqual(['18:00']);

    const sexta = todos('.rc-dias button').find(b => b.textContent?.includes('11/12')) as HTMLElement;
    sexta.click();
    fixture.detectChanges();
    expect(el().querySelector('.rc-dia .rc-vazio')?.textContent).toContain('Nenhuma aula');
  });

  it('shows the empty state for a week without events', async () => {
    await setup({ eventos: [] });

    expect(el().querySelector('[data-testid="recepcao-vazia"]')).not.toBeNull();
    expect(el().querySelector('.rc-grade')).toBeNull();
  });

  describe('bloqueio do fisio (issue #333)', () => {
    /** Ocorrência da Camila na quarta 09/12, 07h–08h. */
    const curso: BloqueioAgendaResponseDTO = {
      id: 9, dataInicio: '2026-12-09', dataFim: '2026-12-09', horaInicio: '07:00:00', horaFim: '08:00:00',
      diaInteiro: false, motivo: 'Curso', tipo: 'OUTRO', profissionalId: 2, profissionalNome: 'Camila',
      diasSemana: [], recorrente: false, dataCriacao: '', dataAtualizacao: null
    };

    it('blocks only the professional own line, not the column nor the other professional', async () => {
      await setup({ bloqueios: [curso] });

      const daQuarta = todos('.rc-grade .rc-celula[data-dia="2026-12-09"]');
      // 07:00 Claudia, 07:00 Camila, 18:00 Claudia.
      expect(daQuarta.map(td => td.classList.contains('rc-celula-bloqueada'))).toEqual([false, true, false]);
      expect(el().querySelector('.rc-col-bloqueada')).toBeNull();
      expect(el().querySelector('.rc-bloqueio-marca')).toBeNull();
      expect(daQuarta[1].querySelector('.rc-bloqueio-botao')?.textContent?.trim()).toBe('Bloqueado · Curso');
    });

    it('offers no free slot in a blocked cell', async () => {
      await setup({ bloqueios: [curso] });

      const camila = todos('.rc-grade .rc-celula[data-dia="2026-12-09"]')[1];
      expect(camila.querySelector('.rc-ocupacao')?.textContent?.trim()).toBe('1/3');
      expect(component.grade().linhas[0].subLinhas[1].celulas.find(c => c.dia === '2026-12-09')?.vagas).toBe(0);
    });

    it('creates the line of a block time even without classes in it', async () => {
      await setup({
        bloqueios: [{ ...curso, id: 10, dataInicio: '2026-12-08', dataFim: '2026-12-08', horaInicio: '18:00:00',
          horaFim: '19:00:00', motivo: null, recorrente: true }]
      });

      expect(todos('.rc-grade tbody .rc-fisio').map(th => th.textContent?.trim()))
        .toEqual(['Claudia', 'Camila', 'Claudia', 'Camila']);
      const camila18 = todos('.rc-grade tbody tr')[3];
      expect(camila18.querySelector('.rc-celula[data-dia="2026-12-08"] .rc-bloqueio-botao')?.textContent?.trim())
        .toBe('Bloqueado');
    });

    it('shows a full-day professional block in the header with the professional name', async () => {
      await setup({ bloqueios: [{ ...curso, horaInicio: null, horaFim: null, diaInteiro: true, motivo: null }] });

      expect(el().querySelector('.rc-col-bloqueada')).toBeNull();
      expect(el().querySelector('thead .rc-bloqueio-fisio')?.textContent?.trim()).toBe('Camila: bloqueado');
    });

    it('emits the block clicked to open its edition', async () => {
      await setup({ bloqueios: [curso] });
      const editados: { id: number; data: string }[] = [];
      component.editarBloqueio.subscribe(alvo => editados.push(alvo));

      (el().querySelector('.rc-grade .rc-bloqueio-botao') as HTMLElement).click();

      expect(editados).toEqual([{ id: 9, data: '2026-12-09' }]);
    });

    it('lets the reception block an empty cell of any professional, prefilled', async () => {
      await setup();
      const pedidos: unknown[] = [];
      component.bloquear.subscribe(pedido => pedidos.push(pedido));

      // Uma por célula sem aula: 3 sub-linhas × 6 dias − 3 células com aula.
      expect(todos('.rc-grade .rc-bloquear').length).toBe(15);
      const segundaCamila = todos('.rc-grade tbody tr')[1].querySelector('.rc-celula[data-dia="2026-12-07"] .rc-bloquear');
      (segundaCamila as HTMLElement).click();

      expect(pedidos).toEqual([{ profissionalId: 2, data: '2026-12-07', horaInicio: '07:00', horaFim: '08:00' }]);
    });

    it('offers blocking only in the professional own lines', async () => {
      await setup({ papeis: ['PROFISSIONAL'], vinculado: 1 });

      const linhas = todos('.rc-grade tbody tr');
      expect(linhas[0].querySelectorAll('.rc-bloquear').length).toBeGreaterThan(0);
      expect(linhas[1].querySelectorAll('.rc-bloquear').length).toBe(0);
      expect(linhas[2].querySelectorAll('.rc-bloquear').length).toBeGreaterThan(0);
    });

    it('does not offer blocking to who cannot change agendas', async () => {
      await setup({ papeis: ['FINANCEIRO'] });

      expect(todos('.rc-bloquear').length).toBe(0);
    });
  });

  describe('espaço dos pacientes (issue #350)', () => {
    const botao = () => el().querySelector('.rc-alternar') as HTMLButtonElement;
    const alternar = () => {
      botao().click();
      fixture.detectChanges();
    };
    const visiveis = () => todos('.rc-grade .rc-fisio [aria-hidden="true"]').map(s => s.textContent?.trim());

    it('hides the professional column by default, keeping the accessible row header', async () => {
      await setup();

      expect(botao().textContent?.trim()).toBe('Mostrar profissionais');
      expect(visiveis()).toEqual([]);
      const cabecalho = el().querySelector('.rc-grade .rc-fisio') as HTMLElement;
      expect(cabecalho.getAttribute('scope')).toBe('row');
      expect(cabecalho.title).toBe('Claudia');
      expect(cabecalho.querySelector('.rc-oculto')?.textContent).toBe('Claudia');
      expect(todos('.rc-grade thead th')[1].textContent?.trim()).toBe('Profissional');
    });

    it('shows and hides the column, remembering the choice', async () => {
      await setup();

      alternar();
      expect(botao().textContent?.trim()).toBe('Ocultar profissionais');
      expect(visiveis()).toEqual(['Claudia', 'Camila', 'Claudia']);
      expect(localStorage.getItem(CHAVE_MOSTRAR_PROFISSIONAIS)).toBe('true');

      fixture.destroy();
      TestBed.resetTestingModule();
      await setup();
      expect(component.mostrarProfissionais()).toBeTrue();

      alternar();
      expect(visiveis()).toEqual([]);
      expect(localStorage.getItem(CHAVE_MOSTRAR_PROFISSIONAIS)).toBe('false');
    });

    it('works without localStorage', async () => {
      spyOn(Storage.prototype, 'getItem').and.throwError('bloqueado');
      spyOn(Storage.prototype, 'setItem').and.throwError('bloqueado');
      await setup();

      expect(component.mostrarProfissionais()).toBeFalse();
      alternar();
      expect(visiveis().length).toBe(3);
    });

    it('adds the surname to repeated first names in the open column', async () => {
      await setup();
      fixture.componentRef.setInput('profissionais', [profissional(1, 'Claudia Souza'), profissional(2, 'Claudia Lima')]);
      alternar();

      expect(visiveis()).toEqual(['Claudia Souza', 'Claudia Lima', 'Claudia Souza']);
    });

    // Largura da grade em 1366px com os recados abertos (998px) e recolhidos (1334px).
    for (const largura of [998, 1334]) {
      for (const aberta of [false, true]) {
        it(`fits Monday to Saturday in ${largura}px with the column ${aberta ? 'open' : 'hidden'}`, async () => {
          if (window.matchMedia('(max-width: 600px)').matches) {
            pending('a grade não aparece na largura do celular');
          }
          const cheio = (dia: string) => evento({
            dia, paciente: 'Maximiliano Wolfeschlegelsteinhausenberger Albuquerque', confirmacao: 'CONFIRMADA',
            posicaoPacote: '10/12', reposicao: true, modalidade: 'DOMICILIAR', observacao: 'Observação muito comprida',
            feriado: true, reservada: true, pagamento: 'VENCIDO'
          });
          await setup({ eventos: ['07', '08', '09', '10', '11', '12'].map(dia => cheio(`2026-12-${dia}`)) });
          el().style.width = `${largura}px`;
          if (aberta) alternar();

          const wrap = el().querySelector('.rc-grade-wrap') as HTMLElement;
          expect(wrap.clientWidth).toBeGreaterThan(largura - 10);
          expect(wrap.scrollWidth).toBeLessThanOrEqual(wrap.clientWidth);
          const dias = todos('.rc-grade thead th').slice(2).map(th => th.getBoundingClientRect().width);
          expect(Math.max(...dias) - Math.min(...dias)).toBeLessThan(1.5);
          for (const chip of todos('.rc-grade .rc-chip')) {
            expect(chip.scrollWidth).toBeLessThanOrEqual(chip.clientWidth);
            const nome = chip.querySelector('.rc-chip-nome') as HTMLElement;
            expect(nome.clientWidth).toBeGreaterThanOrEqual(60);
          }
        });
      }
    }
  });
});
