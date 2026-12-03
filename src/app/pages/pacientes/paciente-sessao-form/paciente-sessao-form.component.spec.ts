import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { SessaoResponseDTO } from '../../../core/models/sessao';
import { BloqueioAgendaResponseDTO } from '../../../core/models/bloqueio-agenda';
import { PacienteResponseDTO } from '../../../core/models/paciente';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { DisponibilidadeProfissionalService } from '../../../core/services/disponibilidade-profissional.service';
import { SessaoService } from '../../../core/services/sessao.service';
import { PacienteService } from '../../../core/services/paciente.service';
import { PacienteSessaoFormComponent } from './paciente-sessao-form.component';
import { MENSAGEM_CONFLITO_CONCORRENCIA } from '../../../shared/utils/api-error';
import { conflitoConcorrencia } from '../../../../testing/conflito';
import { ocorrenciasDe } from '../../../../testing/bloqueios';

const mockPaciente: PacienteResponseDTO = {
  version: 0,
  id: 10,
  nome: 'Ana Silva',
  email: 'ana@email.com',
  cpf: '123.456.789-00',
  telefone: '(11) 99999-9999',
  dataNascimento: '1990-05-15',
  endereco: null,
  ativo: true,
  cpfNaNota: false,
  tomadorId: null,
  tomadorNome: null,
  tomadorCpfCnpj: null
};

const mockSessao: SessaoResponseDTO = {
  version: 0,
  id: 1,
  pacienteId: 10,
  nomePaciente: 'Ana Silva',
  dataHora: '2026-05-10T10:00',
  tipo: 'PILATES',
  duracao: 60,
  profissionalId: null,
  nomeProfissional: null,
  status: 'AGENDADA',
  observacoes: null,
  dataCriacao: '2026-05-01T09:00:00',
  dataAtualizacao: null
};

const bloqueioDaManha: BloqueioAgendaResponseDTO = {
  id: 1,
  dataInicio: '2026-05-10',
  dataFim: '2026-05-10',
  horaInicio: '08:00:00',
  horaFim: '12:00:00',
  diaInteiro: false,
  motivo: 'Manutenção dos equipamentos',
  dataCriacao: '2026-01-02T09:00:00',
  dataAtualizacao: null
};

describe('PacienteSessaoFormComponent', () => {
  let component: PacienteSessaoFormComponent;
  let fixture: ComponentFixture<PacienteSessaoFormComponent>;
  let pacienteServiceSpy: jasmine.SpyObj<PacienteService>;
  let sessaoServiceSpy: jasmine.SpyObj<SessaoService>;
  let bloqueioServiceSpy: jasmine.SpyObj<BloqueioAgendaService>;
  let disponibilidadeServiceSpy: jasmine.SpyObj<DisponibilidadeProfissionalService>;
  let router: Router;

  async function setup(
    params: { pacienteId: string; id?: string } = { pacienteId: '10' },
    sessao: SessaoResponseDTO = mockSessao,
    bloqueios: BloqueioAgendaResponseDTO[] = [],
    queryParams: Record<string, string> = {}
  ) {
    pacienteServiceSpy = jasmine.createSpyObj('PacienteService', ['buscar']);
    sessaoServiceSpy = jasmine.createSpyObj('SessaoService', [
      'listarPorPaciente',
      'buscar',
      'criar',
      'atualizar',
      'realizar',
      'cancelar'
    ]);
    bloqueioServiceSpy = jasmine.createSpyObj('BloqueioAgendaService', ['listarPorPeriodo', 'listarOcorrencias']);
    bloqueioServiceSpy.listarOcorrencias.and.returnValue(of(ocorrenciasDe(bloqueios)));
    // Só o fallback da API anterior à #274; nos testes, a rota nova responde.
    bloqueioServiceSpy.listarPorPeriodo.and.returnValue(throwError(() => new Error('sem fallback')));
    disponibilidadeServiceSpy = jasmine.createSpyObj('DisponibilidadeProfissionalService', ['verificar']);
    disponibilidadeServiceSpy.verificar.and.returnValue(of({ dentroDaDisponibilidade: true }));

    pacienteServiceSpy.buscar.and.returnValue(of(mockPaciente));

    if (params.id) {
      sessaoServiceSpy.buscar.and.returnValue(of(sessao));
    }

    await TestBed.configureTestingModule({
      imports: [PacienteSessaoFormComponent, RouterTestingModule],
      providers: [
        { provide: PacienteService, useValue: pacienteServiceSpy },
        { provide: SessaoService, useValue: sessaoServiceSpy },
        { provide: BloqueioAgendaService, useValue: bloqueioServiceSpy },
        { provide: DisponibilidadeProfissionalService, useValue: disponibilidadeServiceSpy },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap(params), queryParams } }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(PacienteSessaoFormComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  describe('create mode (no id param)', () => {
    beforeEach(async () => setup({ pacienteId: '10' }));

    it('should create component in create mode', () => {
      expect(component).toBeTruthy();
      expect(component.modoEdicao).toBeFalse();
      expect(component.sessao).toBeNull();
      expect(component.paciente).toEqual(mockPaciente);
    });

    it('should have default values in form', () => {
      expect(component.form.get('tipo')?.value).toBe('PILATES');
      expect(component.form.get('status')?.value).toBe('AGENDADA');
      expect(component.form.get('dataHora')?.value).toBe('');
    });

    it('should keep tipo and profissionalId editable', () => {
      expect(component.form.get('tipo')?.enabled).toBeTrue();
      expect(component.form.get('profissionalId')?.enabled).toBeTrue();
    });

    it('should not submit when required fields are missing', () => {
      component.salvar();

      expect(sessaoServiceSpy.criar).not.toHaveBeenCalled();
      expect(component.form.get('dataHora')?.touched).toBeTrue();
      expect(component.form.get('duracao')?.touched).toBeTrue();
    });

    it('should keep duracao invalid when out of range', () => {
      component.form.patchValue({
        dataHora: '2026-05-10T10:00',
        tipo: 'PILATES',
        duracao: 500
      });

      component.salvar();

      expect(sessaoServiceSpy.criar).not.toHaveBeenCalled();
      expect(component.form.get('duracao')?.hasError('max')).toBeTrue();
    });

    it('should keep profissionalId invalid when it is not a positive integer', () => {
      component.form.patchValue({
        dataHora: '2026-05-10T10:00',
        tipo: 'PILATES',
        duracao: 60,
        profissionalId: -1
      });

      component.salvar();

      expect(sessaoServiceSpy.criar).not.toHaveBeenCalled();
      expect(component.form.get('profissionalId')?.invalid).toBeTrue();
    });

    it('should create without sending status in request body', () => {
      sessaoServiceSpy.criar.and.returnValue(of(mockSessao));
      spyOn(router, 'navigate');
      component.form.patchValue({
        dataHora: '2026-05-10T10:00',
        tipo: 'PILATES',
        duracao: 60,
        status: 'CANCELADA'
      });

      component.salvar();

      expect(sessaoServiceSpy.criar).toHaveBeenCalledWith(jasmine.objectContaining({
        pacienteId: 10,
        dataHora: '2026-05-10T10:00',
        tipo: 'PILATES',
        duracao: 60
      }));
      const dto = sessaoServiceSpy.criar.calls.mostRecent().args[0] as unknown as Record<string, unknown>;
      expect(dto['status']).toBeUndefined();
    });

    it('should navigate to sessoes list after successful create', () => {
      sessaoServiceSpy.criar.and.returnValue(of(mockSessao));
      const navigateSpy = spyOn(router, 'navigate');
      component.form.patchValue({
        dataHora: '2026-05-10T10:00',
        tipo: 'PILATES',
        duracao: 60
      });

      component.salvar();

      expect(navigateSpy).toHaveBeenCalledWith(['/pacientes', 10, 'sessoes']);
    });

    it('should set erro when loading fails', async () => {
      pacienteServiceSpy.buscar.and.returnValue(throwError(() => new Error('fail')));

      component.carregar();

      expect(component.erro).toBe('Erro ao carregar dados da sessão.');
      expect(component.loading).toBeFalse();
    });
  });

  // Conversão de uma entrada da lista de espera (issue #137): a tela abre com o
  // horário pedido já preenchido, e o resto do fluxo é o de sempre.
  describe('pré-preenchimento vindo da lista de espera', () => {
    it('should prefill dataHora from the query param', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [], { dataHora: '2026-05-27T08:00' });

      expect(component.form.get('dataHora')?.value).toBe('2026-05-27T08:00');
    });

    // A faixa da inscrição é uma janela de disponibilidade, não a duração da
    // sessão: a duração continua sendo digitada, como em qualquer sessão nova.
    it('should never prefill duracao, even when the URL carries one', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [], { dataHora: '2026-05-27T08:00', duracao: '240' });

      expect(component.form.get('duracao')?.value).toBeNull();
    });

    // Uma URL torta não pode impedir o agendamento manual, que é o caminho
    // normal desta tela.
    it('should ignore a malformed value instead of failing', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [], { dataHora: '27/05/2026' });

      expect(component.form.get('dataHora')?.value).toBe('');
    });

    // O formato sozinho não basta: o `input[type=datetime-local]` recusa a data
    // impossível e renderiza vazio, e o campo obrigatório pareceria em branco
    // com o formulário se dando por válido.
    it('should reject an out-of-range instant that matches the shape', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [], { dataHora: '9999-99-99T99:99' });

      expect(component.form.get('dataHora')?.value).toBe('');
    });

    it('should reject a day that does not exist in the month', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [], { dataHora: '2026-02-31T08:00' });

      expect(component.form.get('dataHora')?.value).toBe('');
    });

    it('should not prefill in edit mode, where the session is the source', async () => {
      await setup({ pacienteId: '10', id: '1' }, mockSessao, [], { dataHora: '2026-05-27T08:00' });

      expect(component.form.get('dataHora')?.value).toBe(mockSessao.dataHora);
    });
  });

  describe('sessão vinculada a uma aula (carlessopilatesapi#246)', () => {
    beforeEach(async () => setup({ pacienteId: '10', id: '1' }, { ...mockSessao, aulaId: 7 }));

    it('should lock dataHora and explain that the aula drives it', () => {
      expect(component.vinculadaAAula).toBeTrue();
      expect(component.form.get('dataHora')?.disabled).toBeTrue();
      expect(fixture.nativeElement.querySelector('#dataHoraAula')?.textContent).toContain('remarque a aula');
    });

    it('should still send the current dataHora on save, which the API accepts', () => {
      sessaoServiceSpy.atualizar.and.returnValue(of({ ...mockSessao, aulaId: 7 }));
      component.salvar();
      expect(sessaoServiceSpy.atualizar.calls.mostRecent().args[1].dataHora).toBe(mockSessao.dataHora);
    });
  });

  describe('edit mode (with id param)', () => {
    beforeEach(async () => setup({ pacienteId: '10', id: '1' }));

    it('should create component in edit mode and load existing session', () => {
      expect(component).toBeTruthy();
      expect(component.modoEdicao).toBeTrue();
      expect(component.sessao).toEqual(mockSessao);
      expect(sessaoServiceSpy.buscar).toHaveBeenCalledWith(1);
    });

    it('should pre-fill form with existing session data', () => {
      expect(component.form.get('dataHora')?.value).toBe('2026-05-10T10:00');
      expect(component.form.get('tipo')?.value).toBe('PILATES');
      expect(component.form.get('duracao')?.value).toBe(60);
      expect(component.form.get('status')?.value).toBe('AGENDADA');
    });

    it('should disable tipo, profissionalId and status', () => {
      expect(component.form.get('tipo')?.disabled).toBeTrue();
      expect(component.form.get('profissionalId')?.disabled).toBeTrue();
      expect(component.form.get('status')?.disabled).toBeTrue();
      expect(component.form.get('dataHora')?.enabled).toBeTrue();
      expect(component.form.get('duracao')?.enabled).toBeTrue();
      expect(component.form.get('observacoes')?.enabled).toBeTrue();
    });

    it('should render tipo, profissionalId and status as disabled controls', () => {
      const el: HTMLElement = fixture.nativeElement;
      expect(el.querySelector<HTMLSelectElement>('#tipo')?.disabled).toBeTrue();
      expect(el.querySelector<HTMLSelectElement>('#status')?.disabled).toBeTrue();
      expect(el.querySelector<HTMLInputElement>('#profissionalId')?.disabled).toBeTrue();
    });

    it('should call atualizar only with dataHora, duracao and observacoes', () => {
      const updated = { ...mockSessao, duracao: 45 };
      sessaoServiceSpy.atualizar.and.returnValue(of(updated));
      component.form.patchValue({ duracao: 45 });

      component.salvar();

      expect(sessaoServiceSpy.atualizar).toHaveBeenCalledWith(1, {
        dataHora: '2026-05-10T10:00',
        duracao: 45,
        observacoes: null,
        version: 0
      });
      expect(component.sucesso).toBe('Sessão atualizada com sucesso.');
      expect(component.salvando).toBeFalse();
    });

    it('should not send tipo, profissionalId or status even if their values change', () => {
      sessaoServiceSpy.atualizar.and.returnValue(of(mockSessao));
      component.form.patchValue({ tipo: 'FISIOTERAPIA', profissionalId: 7, status: 'REALIZADA' });

      component.salvar();

      const dto = sessaoServiceSpy.atualizar.calls.mostRecent().args[1] as unknown as Record<string, unknown>;
      expect(Object.keys(dto).sort()).toEqual(['dataHora', 'duracao', 'observacoes', 'version']);
    });

    it('should send the loaded version and explain the concurrent-modification conflict', () => {
      sessaoServiceSpy.atualizar.and.returnValue(throwError(() => conflitoConcorrencia()));

      component.salvar();

      expect(sessaoServiceSpy.atualizar).toHaveBeenCalledWith(jasmine.any(Number), jasmine.objectContaining({ version: 0 }));
      expect(component.erro).toBe(MENSAGEM_CONFLITO_CONCORRENCIA);
      expect(component.salvando).toBeFalse();
    });

    it('should set erro when update fails', () => {
      sessaoServiceSpy.atualizar.and.returnValue(throwError(() => new Error('fail')));

      component.salvar();

      expect(component.erro).toBe('Erro ao salvar sessão.');
      expect(component.salvando).toBeFalse();
    });
  });

  it('should reject a session that belongs to another patient', async () => {
    await setup({ pacienteId: '10', id: '1' }, { ...mockSessao, pacienteId: 99 });

    expect(component.parametroInvalido).toBeTrue();
    expect(component.erro).toBe('Sessão não pertence ao paciente informado.');
    expect(component.sessao).toBeNull();
  });

  it('should set parametroInvalido and erro when pacienteId is invalid', async () => {
    await setup({ pacienteId: 'abc' });

    expect(component.erro).toBe('Identificador inválido.');
    expect(component.parametroInvalido).toBeTrue();
    expect(pacienteServiceSpy.buscar).not.toHaveBeenCalled();
  });

  it('should set parametroInvalido and erro when sessao id is invalid', async () => {
    await setup({ pacienteId: '10', id: 'abc' });

    expect(component.erro).toBe('Identificador inválido.');
    expect(component.parametroInvalido).toBeTrue();
    expect(pacienteServiceSpy.buscar).not.toHaveBeenCalled();
    expect(sessaoServiceSpy.buscar).not.toHaveBeenCalled();
  });

  // Aviso de estúdio bloqueado (issue #135). O bloqueio é informativo na API:
  // ele avisa, mas não impede o agendamento.
  describe('aviso de bloqueio', () => {
    function aviso(): string {
      return (fixture.nativeElement as HTMLElement)
        .querySelector('.bloqueio-aviso')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    }

    /**
     * A consulta passa por `debounceTime(250)`: o segmento de ano do
     * `datetime-local` emite um valor completo por dígito digitado, e sem a
     * espera cada um viraria uma requisição.
     */
    async function aguardarDebounce(): Promise<void> {
      await new Promise(resolve => setTimeout(resolve, 320));
    }

    it('should not query the blocks before a date is chosen', async () => {
      await setup({ pacienteId: '10' });

      expect(bloqueioServiceSpy.listarOcorrencias).not.toHaveBeenCalled();
      expect(component.avisoBloqueio).toBeNull();
    });

    // Só o dia, e não um período: o formulário agenda uma sessão por vez.
    it('should query only the chosen day', async () => {
      await setup({ pacienteId: '10' });

      component.form.patchValue({ dataHora: '2026-05-10T09:00' });
      await aguardarDebounce();

      expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalledWith('2026-05-10', '2026-05-10');
    });

    // O `distinctUntilChanged` é sobre o dia: trocar só a hora não pode custar
    // uma requisição a cada digitação.
    it('should not query again when only the time changes', async () => {
      await setup({ pacienteId: '10' });
      component.form.patchValue({ dataHora: '2026-05-10T09:00' });
      await aguardarDebounce();
      bloqueioServiceSpy.listarOcorrencias.calls.reset();

      component.form.patchValue({ dataHora: '2026-05-10T15:00' });
      await aguardarDebounce();

      expect(bloqueioServiceSpy.listarOcorrencias).not.toHaveBeenCalled();
    });

    // O `debounceTime` cobre o que o `distinct` não alcança: digitar o ano do
    // `datetime-local` emite um dia completo e distinto por dígito.
    it('should collapse the intermediate days typed into the year segment', async () => {
      await setup({ pacienteId: '10' });

      for (const dia of ['0002-05-10', '0020-05-10', '0202-05-10', '2026-05-10']) {
        component.form.patchValue({ dataHora: `${dia}T09:00` });
      }
      await aguardarDebounce();

      expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalledTimes(1);
      expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalledWith('2026-05-10', '2026-05-10');
    });

    it('should warn when the chosen time falls inside a block', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [bloqueioDaManha]);

      component.form.patchValue({ dataHora: '2026-05-10T09:00', duracao: 60 });
      await aguardarDebounce();
      fixture.detectChanges();

      expect(component.avisoBloqueio)
        .toBe('Manutenção dos equipamentos — 10/05/2026, das 08:00 às 12:00');
      expect(aviso()).toContain('Horário bloqueado.');
      expect(aviso()).toContain('O agendamento continua permitido');
    });

    // Issue #333: o bloqueio de um fisio só vale para a sessão com ele.
    it('should warn about a professional block only when that professional is chosen', async () => {
      const daCamila = { ...bloqueioDaManha, id: 9, motivo: null, profissionalId: 2, profissionalNome: 'Camila' };
      await setup({ pacienteId: '10' }, mockSessao, [daCamila]);

      component.form.patchValue({ dataHora: '2026-05-10T09:00', duracao: 60 });
      await aguardarDebounce();
      expect(component.avisoBloqueio).toBeNull();

      component.form.patchValue({ profissionalId: 3 });
      expect(component.avisoBloqueio).toBeNull();

      component.form.patchValue({ profissionalId: 2 });
      expect(component.avisoBloqueio).toBe('Camila: Bloqueado — 10/05/2026, das 08:00 às 12:00');
    });

    it('should not warn when the chosen time is outside the block range', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [bloqueioDaManha]);

      component.form.patchValue({ dataHora: '2026-05-10T14:00', duracao: 60 });
      await aguardarDebounce();
      fixture.detectChanges();

      expect(component.avisoBloqueio).toBeNull();
      expect(aviso()).toBe('');
    });

    // A duração estende a sessão até dentro da faixa; o aviso acompanha sem
    // nova ida à API.
    it('should warn when the duration pushes the session into the block', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [bloqueioDaManha]);
      component.form.patchValue({ dataHora: '2026-05-10T07:00', duracao: 30 });
      await aguardarDebounce();
      fixture.detectChanges();
      expect(component.avisoBloqueio).toBeNull();

      bloqueioServiceSpy.listarOcorrencias.calls.reset();
      component.form.patchValue({ duracao: 120 });
      fixture.detectChanges();

      expect(component.avisoBloqueio).not.toBeNull();
      expect(bloqueioServiceSpy.listarOcorrencias).not.toHaveBeenCalled();
    });

    // Impedir o agendamento porque a consulta de feriados caiu seria pior do
    // que não avisar.
    it('should stay silent when the blocks request fails', async () => {
      await setup({ pacienteId: '10' });
      bloqueioServiceSpy.listarOcorrencias.and.returnValue(throwError(() => new Error('fail')));

      component.form.patchValue({ dataHora: '2026-05-10T09:00', duracao: 60 });
      await aguardarDebounce();
      fixture.detectChanges();

      expect(component.avisoBloqueio).toBeNull();
      expect(component.erro).toBeNull();
    });

    it('should not block saving a session inside a blocked range', async () => {
      await setup({ pacienteId: '10' }, mockSessao, [bloqueioDaManha]);
      sessaoServiceSpy.criar.and.returnValue(of(mockSessao));
      spyOn(router, 'navigate');
      component.form.patchValue({ dataHora: '2026-05-10T09:00', tipo: 'PILATES', duracao: 60 });
      await aguardarDebounce();

      component.salvar();

      expect(sessaoServiceSpy.criar).toHaveBeenCalled();
    });

    // Na edição é o `patchValue` da sessão carregada que dispara a consulta, e a
    // inscrição precisa já existir quando ele acontece.
    it('should evaluate the block of a session opened for editing', async () => {
      await setup({ pacienteId: '10', id: '1' }, mockSessao, [bloqueioDaManha]);
      await aguardarDebounce();
      fixture.detectChanges();

      expect(bloqueioServiceSpy.listarOcorrencias).toHaveBeenCalledWith('2026-05-10', '2026-05-10');
      expect(component.avisoBloqueio)
        .toBe('Manutenção dos equipamentos — 10/05/2026, das 08:00 às 12:00');
    });
  });

  // Aviso de horário fora da disponibilidade do profissional (issue #134). Como
  // o bloqueio, a disponibilidade é informativa na API: avisa, mas não impede.
  describe('aviso de disponibilidade', () => {
    function aviso(): string {
      return (fixture.nativeElement as HTMLElement)
        .querySelector('.disponibilidade-aviso')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    }

    async function aguardarDebounce(): Promise<void> {
      await new Promise(resolve => setTimeout(resolve, 370));
    }

    it('should not query before both professional and date are filled', async () => {
      await setup({ pacienteId: '10' });

      component.form.patchValue({ dataHora: '2026-11-02T09:30' });
      await aguardarDebounce();

      expect(disponibilidadeServiceSpy.verificar).not.toHaveBeenCalled();
      expect(component.foraDaDisponibilidade).toBeFalse();
    });

    it('should query the chosen professional, date and time', async () => {
      await setup({ pacienteId: '10' });

      component.form.patchValue({ dataHora: '2026-11-02T09:30', profissionalId: 3 });
      await aguardarDebounce();

      expect(disponibilidadeServiceSpy.verificar).toHaveBeenCalledOnceWith(3, '2026-11-02', '09:30');
    });

    it('should warn when the time is outside the availability', async () => {
      await setup({ pacienteId: '10' });
      disponibilidadeServiceSpy.verificar.and.returnValue(of({ dentroDaDisponibilidade: false }));

      component.form.patchValue({ dataHora: '2026-11-02T20:00', profissionalId: 3 });
      await aguardarDebounce();
      fixture.detectChanges();

      expect(component.foraDaDisponibilidade).toBeTrue();
      expect(aviso()).toContain('Horário fora da disponibilidade do profissional.');
      expect(aviso()).toContain('O agendamento continua permitido');
    });

    it('should not warn when the time is inside the availability', async () => {
      await setup({ pacienteId: '10' });

      component.form.patchValue({ dataHora: '2026-11-02T09:30', profissionalId: 3 });
      await aguardarDebounce();
      fixture.detectChanges();

      expect(aviso()).toBe('');
    });

    it('should clear the warning when the professional is removed', async () => {
      await setup({ pacienteId: '10' });
      disponibilidadeServiceSpy.verificar.and.returnValue(of({ dentroDaDisponibilidade: false }));
      component.form.patchValue({ dataHora: '2026-11-02T20:00', profissionalId: 3 });
      await aguardarDebounce();
      expect(component.foraDaDisponibilidade).toBeTrue();

      component.form.patchValue({ profissionalId: null });
      await aguardarDebounce();

      expect(component.foraDaDisponibilidade).toBeFalse();
    });

    it('should stay silent when the check fails', async () => {
      await setup({ pacienteId: '10' });
      disponibilidadeServiceSpy.verificar.and.returnValue(throwError(() => new Error('404')));

      component.form.patchValue({ dataHora: '2026-11-02T20:00', profissionalId: 999 });
      await aguardarDebounce();
      fixture.detectChanges();

      expect(component.foraDaDisponibilidade).toBeFalse();
      expect(component.erro).toBeNull();
    });

    it('should not block saving a session outside the availability', async () => {
      await setup({ pacienteId: '10' });
      disponibilidadeServiceSpy.verificar.and.returnValue(of({ dentroDaDisponibilidade: false }));
      sessaoServiceSpy.criar.and.returnValue(of(mockSessao));
      spyOn(router, 'navigate');
      component.form.patchValue({ dataHora: '2026-11-02T20:00', tipo: 'PILATES', duracao: 60, profissionalId: 3 });
      await aguardarDebounce();

      component.salvar();

      expect(component.foraDaDisponibilidade).toBeTrue();
      expect(sessaoServiceSpy.criar).toHaveBeenCalled();
    });

    // Na edição o profissional fica desabilitado, mas continua valendo para o aviso.
    it('should check a session opened for editing with its disabled professional', async () => {
      await setup({ pacienteId: '10', id: '1' }, { ...mockSessao, profissionalId: 3, dataHora: '2026-05-10T10:00:00' });
      await aguardarDebounce();

      expect(disponibilidadeServiceSpy.verificar).toHaveBeenCalledWith(3, '2026-05-10', '10:00');
    });
  });
});
