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
import { AgendaRecepcaoComponent } from './agenda-recepcao.component';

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
  } = {}) {
    const papeis = opcoes.papeis ?? ['RECEPCAO'];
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
          useValue: { hasAnyRole: (aceitos: readonly UserRole[]) => aceitos.some(p => papeis.includes(p)) }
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

  afterEach(() => TestBed.resetTestingModule());

  it('should use OnPush change detection', () => {
    expect(isOnPush(AgendaRecepcaoComponent)).toBeTrue();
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
});
