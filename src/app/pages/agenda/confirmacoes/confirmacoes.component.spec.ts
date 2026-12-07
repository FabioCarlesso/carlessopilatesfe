import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { pagina } from '../../../../testing/pagina';
import { BloqueioAgendaOcorrenciaDTO } from '../../../core/models/bloqueio-agenda';
import { AulaResponseDTO } from '../../../core/models/plano';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { AulaService } from '../../../core/services/aula.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { PALETA_PROFISSIONAIS } from '../../../shared/utils/agenda-recepcao';
import { ConfirmacoesComponent } from './confirmacoes.component';

// Dezembro de 2026: 04 sex, 05 sáb, 06 dom, 07 seg, 08 ter.
function aula(dados: Partial<AulaResponseDTO> & { id: number }): AulaResponseDTO {
  return {
    pacienteId: 100 + dados.id,
    pacienteNome: `Paciente ${dados.id}`,
    pagamentoId: 1,
    data: '2026-12-04',
    horario: '08:00:00',
    realizada: false,
    profissionalId: 1,
    profissionalNome: 'Claudia',
    statusConfirmacao: 'PENDENTE',
    pacienteTelefone: '(11) 98765-4321',
    numeroNoPacote: 1,
    aulasPacote: 4,
    ...dados
  };
}

const profissionais = [
  { id: 1, nome: 'Claudia' },
  { id: 2, nome: 'Camila' }
] as ProfissionalResponseDTO[];

/** Texto com os espaços do template colapsados. */
function normalizarEspacos(valor: string | null | undefined): string {
  return (valor ?? '').replace(/\s+/g, ' ').trim();
}

describe('ConfirmacoesComponent', () => {
  let fixture: ComponentFixture<ConfirmacoesComponent>;
  let component: ConfirmacoesComponent;
  let aulaSpy: jasmine.SpyObj<AulaService>;
  let bloqueioSpy: jasmine.SpyObj<BloqueioAgendaService>;
  let profissionalSpy: jasmine.SpyObj<ProfissionalService>;

  function setup(opcoes: {
    hoje?: string;
    aulas?: AulaResponseDTO[];
    ocorrencias?: BloqueioAgendaOcorrenciaDTO[];
    reposicoes?: AulaResponseDTO[];
    profissionais?: ProfissionalResponseDTO[];
  } = {}): void {
    aulaSpy = jasmine.createSpyObj('AulaService', ['listarPorPeriodo', 'listarReposicoesPendentes', 'confirmar', 'remarcar']);
    bloqueioSpy = jasmine.createSpyObj('BloqueioAgendaService', ['listarOcorrencias']);
    profissionalSpy = jasmine.createSpyObj('ProfissionalService', ['listar']);
    aulaSpy.listarPorPeriodo.and.returnValue(of(opcoes.aulas ?? []));
    aulaSpy.listarReposicoesPendentes.and.returnValue(of(opcoes.reposicoes ?? []));
    bloqueioSpy.listarOcorrencias.and.returnValue(of(opcoes.ocorrencias ?? []));
    profissionalSpy.listar.and.returnValue(of(pagina(opcoes.profissionais ?? profissionais)));

    TestBed.configureTestingModule({
      imports: [ConfirmacoesComponent],
      providers: [
        provideRouter([]),
        { provide: AulaService, useValue: aulaSpy },
        { provide: BloqueioAgendaService, useValue: bloqueioSpy },
        { provide: ProfissionalService, useValue: profissionalSpy }
      ]
    });
    fixture = TestBed.createComponent(ConfirmacoesComponent);
    component = fixture.componentInstance;
    component.hoje = opcoes.hoje ?? '2026-12-04';
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const todos = (seletor: string) => Array.from(el().querySelectorAll<HTMLElement>(seletor));
  const texto = (seletor: string) => normalizarEspacos(el().querySelector(seletor)?.textContent);
  const linha = (id: number) => el().querySelector(`[data-aula="${id}"]`) as HTMLElement;
  const botao = (id: number, rotulo: string) =>
    Array.from(linha(id).querySelectorAll<HTMLButtonElement>('button')).find(b => b.textContent?.trim() === rotulo) ?? null;
  const dias = () => todos('.cf-dia').map(b => normalizarEspacos(b.textContent));

  it('should mark the classes with an open payment (issue #347)', () => {
    setup({
      aulas: [
        aula({ id: 1, statusPagamento: 'PENDENTE' }),
        aula({ id: 2, statusPagamento: 'VENCIDO' }),
        aula({ id: 3, statusPagamento: 'PAGO' }),
        aula({ id: 4 })
      ]
    });
    const selos = [1, 2, 3, 4].map(id => linha(id).querySelector('.badge-pagamento')?.textContent?.trim() ?? null);
    expect(selos).toEqual(['Pagamento pendente', 'Pagamento vencido', null, null]);
  });

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(ConfirmacoesComponent)).toBeTrue();
  });

  describe('próximo dia útil', () => {
    it('should load today plus the look-ahead window', () => {
      setup();
      expect(aulaSpy.listarPorPeriodo).toHaveBeenCalledOnceWith('2026-12-04', '2026-12-14');
      expect(bloqueioSpy.listarOcorrencias).toHaveBeenCalledOnceWith('2026-12-04', '2026-12-14');
    });

    it('should show Saturday after Friday when Saturday has classes', () => {
      setup({ aulas: [aula({ id: 1 }), aula({ id: 2, data: '2026-12-05' })] });
      expect(dias()[0]).toContain('Hoje');
      expect(dias()[1]).toContain('Próximo dia útil');
      expect(dias()[1]).toContain('Sábado, 5 de dezembro de 2026');
    });

    it('should jump to Monday after Friday when Saturday has no class', () => {
      setup({ aulas: [aula({ id: 1 }), aula({ id: 2, data: '2026-12-07' })] });
      expect(dias()[1]).toContain('Segunda-feira, 7 de dezembro de 2026');
    });

    it('should skip a full-day studio holiday', () => {
      setup({
        hoje: '2026-12-07',
        aulas: [aula({ id: 1, data: '2026-12-07' })],
        ocorrencias: [{
          bloqueioId: 9, data: '2026-12-08', horaInicio: null, horaFim: null, diaInteiro: true,
          profissionalId: null, profissionalNome: null, motivo: 'Feriado', tipo: 'FERIADO', recorrente: false
        }]
      });
      expect(dias()[1]).toContain('Quarta-feira, 9 de dezembro de 2026');
    });

    it('should not skip a day blocked only for one physio', () => {
      setup({
        hoje: '2026-12-07',
        ocorrencias: [{
          bloqueioId: 9, data: '2026-12-08', horaInicio: null, horaFim: null, diaInteiro: true,
          profissionalId: 2, profissionalNome: 'Camila', motivo: null, tipo: 'OUTRO', recorrente: false
        }]
      });
      expect(dias()[1]).toContain('Terça-feira, 8 de dezembro de 2026');
    });

    it('should still work when the blocks fail to load (no day skipped)', () => {
      setup({ hoje: '2026-12-07' });
      bloqueioSpy.listarOcorrencias.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      component.carregar();
      fixture.detectChanges();
      expect(dias()[1]).toContain('8 de dezembro');
      expect(el().querySelector('.alert-danger')).toBeNull();
    });
  });

  describe('lista do dia', () => {
    // Issue #337: a faixa do fisio usa a cor escolhida no cadastro.
    it('should paint each physio with the color chosen in the registry, or the automatic one', () => {
      const azul = PALETA_PROFISSIONAIS[1];
      setup({
        aulas: [aula({ id: 1 }), aula({ id: 2, profissionalId: 2, profissionalNome: 'Camila' })],
        profissionais: [
          { id: 1, nome: 'Claudia', cor: azul.codigo },
          { id: 2, nome: 'Camila', cor: null }
        ] as ProfissionalResponseDTO[]
      });
      const faixas = todos('.cf-fisio') as HTMLElement[];
      expect(faixas[0].style.getPropertyValue('--cf-destaque-claro')).toBe(azul.claro.destaque);
      // Sem cor, a Camila fica com a primeira automática livre: rosa.
      expect(faixas[1].style.getPropertyValue('--cf-destaque-claro')).toBe(PALETA_PROFISSIONAIS[0].claro.destaque);
    });

    it('should group by time and physio, with name, phone link and package position', () => {
      setup({
        aulas: [
          aula({ id: 1, horario: '09:00:00' }),
          aula({ id: 2, profissionalId: 2, profissionalNome: 'Camila' }),
          aula({ id: 3 }),
          aula({ id: 4, data: '2026-12-07' })
        ]
      });
      expect(todos('.cf-hora').map(h => h.textContent?.trim())).toEqual(['08:00', '09:00']);
      expect(todos('.cf-horario')[0].querySelectorAll('.cf-fisio-nome').length).toBe(2);
      expect(texto('[data-aula="3"] .cf-posicao')).toBe('1/4');
      const whatsapp = linha(3).querySelector('a.cf-whatsapp') as HTMLAnchorElement;
      expect(whatsapp.href).toBe('https://wa.me/5511987654321');
      expect(whatsapp.target).toBe('_blank');
      expect(whatsapp.getAttribute('aria-label')).toBe('WhatsApp de Paciente 3');
      // A aula do outro dia não aparece em hoje.
      expect(linha(4)).toBeNull();
    });

    it('should show a warning instead of a broken link for a patient without phone', () => {
      setup({ aulas: [aula({ id: 1, pacienteTelefone: null }), aula({ id: 2, pacienteTelefone: '1234' })] });
      expect(linha(1).querySelector('a.cf-whatsapp')).toBeNull();
      expect(texto('[data-aula="1"] .cf-sem-telefone')).toBe('Sem telefone');
      expect(texto('[data-aula="2"] .cf-sem-telefone')).toBe('Telefone inválido');
    });

    it('should leave out holiday and reserved classes', () => {
      setup({ aulas: [aula({ id: 1 }), aula({ id: 2, feriado: true, realizada: true }), aula({ id: 3, reservada: true })] });
      expect(linha(1)).not.toBeNull();
      expect(linha(2)).toBeNull();
      expect(linha(3)).toBeNull();
    });

    it('should count confirmed, pending and absent classes of the selected day', () => {
      setup({
        aulas: [
          aula({ id: 1, statusConfirmacao: 'CONFIRMADA' }),
          aula({ id: 2 }),
          aula({ id: 3 }),
          aula({ id: 4, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO' }),
          aula({ id: 5, data: '2026-12-07' })
        ]
      });
      expect(todos('.cf-contador').map(c => normalizarEspacos(c.textContent)))
        .toEqual(['1 confirmadas', '2 pendentes', '1 não vêm']);
      expect(dias()[0]).toContain('2 pendentes');
      expect(dias()[1]).toContain('1 pendente');
    });

    it('should switch to the next working day', () => {
      setup({ aulas: [aula({ id: 1 }), aula({ id: 5, data: '2026-12-07' })] });
      todos('.cf-dia')[1].click();
      fixture.detectChanges();
      expect(linha(1)).toBeNull();
      expect(linha(5)).not.toBeNull();
      expect(todos('.cf-dia')[1].getAttribute('aria-pressed')).toBe('true');
    });

    it('should show the empty state for a day without classes', () => {
      setup();
      expect(texto('.empty-state')).toBe('Nenhuma aula para confirmar neste dia.');
    });

    it('should show the error when the classes fail to load', () => {
      setup();
      aulaSpy.listarPorPeriodo.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      component.carregar();
      fixture.detectChanges();
      expect(el().querySelector('.alert-danger')).not.toBeNull();
      expect(todos('.cf-dia').length).toBe(0);
    });
  });

  describe('ações', () => {
    it('should confirm a class, paint the ✓ and update the counters without reloading', () => {
      setup({ aulas: [aula({ id: 1 }), aula({ id: 2 })] });
      aulaSpy.confirmar.and.returnValue(of(aula({
        id: 1, statusConfirmacao: 'CONFIRMADA', confirmacaoPor: 'recepcao@x.com', confirmacaoEm: '2026-12-04T09:10:00'
      })));
      botao(1, 'Confirmar')!.click();
      fixture.detectChanges();

      expect(aulaSpy.confirmar).toHaveBeenCalledOnceWith(1, { status: 'CONFIRMADA' });
      expect(aulaSpy.listarPorPeriodo).toHaveBeenCalledTimes(1);
      expect(linha(1).classList).toContain('cf-aula--confirmada');
      expect(linha(1).querySelector('.cf-check')?.textContent).toBe('✓');
      expect(texto('[data-aula="1"] .cf-marcacao')).toBe('Confirmada por recepcao@x.com em 04/12 às 09:10');
      expect(botao(1, 'Confirmar')).toBeNull();
      expect(botao(1, 'Desfazer')).not.toBeNull();
      expect(todos('.cf-contador').map(c => normalizarEspacos(c.textContent))[0]).toBe('1 confirmadas');
    });

    it('should undo a mark back to pending', () => {
      setup({ aulas: [aula({ id: 1, statusConfirmacao: 'CONFIRMADA' })] });
      aulaSpy.confirmar.and.returnValue(of(aula({ id: 1 })));
      botao(1, 'Desfazer')!.click();
      fixture.detectChanges();
      expect(aulaSpy.confirmar).toHaveBeenCalledOnceWith(1, { status: 'PENDENTE' });
      expect(botao(1, 'Confirmar')).not.toBeNull();
    });

    it('should reload the pending replacements when undoing a replacement absence', () => {
      setup({ aulas: [aula({ id: 1, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO' })] });
      aulaSpy.confirmar.and.returnValue(of(aula({ id: 1 })));
      botao(1, 'Desfazer')!.click();
      expect(aulaSpy.listarReposicoesPendentes).toHaveBeenCalledTimes(2);
    });

    it('should show the API 409 clearly on the row', () => {
      setup({ aulas: [aula({ id: 1 })] });
      aulaSpy.confirmar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409, error: { detail: 'Aula de feriado não tem confirmação' }
      })));
      botao(1, 'Confirmar')!.click();
      fixture.detectChanges();
      const feedback = linha(1).querySelector('.cf-feedback') as HTMLElement;
      expect(feedback.textContent).toContain('Aula de feriado não tem confirmação');
      expect(feedback.getAttribute('role')).toBe('alert');
    });

    it('should open the "Não vem" dialog only for a class not yet given', () => {
      setup({ aulas: [aula({ id: 1 }), aula({ id: 2, sessaoId: 7 }), aula({ id: 3, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REALIZADA', realizada: true })] });
      expect(botao(2, 'Não vem')).toBeNull();
      expect(botao(3, 'Não vem')).toBeNull();
      expect(linha(3).classList).toContain('cf-aula--nao-vem');
      expect(texto('[data-aula="3"] .cf-situacao')).toContain('Não vem · Aula realizada');

      botao(1, 'Não vem')!.click();
      fixture.detectChanges();
      expect(el().querySelector('app-nao-vem-dialog')).not.toBeNull();
      expect(normalizarEspacos(el().querySelector('app-nao-vem-dialog')?.textContent))
        .toContain('Paciente 1 avisou que não vem à aula de 4 de dezembro de 2026 às 08:00');
    });

    it('should apply the dialog result and refresh the pending replacements', () => {
      setup({ aulas: [aula({ id: 1 })] });
      component.abrirNaoVem(aula({ id: 1 }));
      component.aoConcluirNaoVem(aula({ id: 1, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO' }));
      fixture.detectChanges();
      expect(el().querySelector('app-nao-vem-dialog')).toBeNull();
      expect(linha(1).classList).toContain('cf-aula--nao-vem');
      expect(texto('[data-aula="1"] .cf-feedback')).toContain('reposições pendentes');
      expect(aulaSpy.listarReposicoesPendentes).toHaveBeenCalledTimes(2);
    });

    it('should reload the list when the dialog is refused', () => {
      setup({ aulas: [aula({ id: 1 })] });
      component.aoRecusarNaoVem();
      expect(aulaSpy.listarPorPeriodo).toHaveBeenCalledTimes(2);
    });
  });

  describe('reposições pendentes', () => {
    const pendentes = [
      aula({ id: 11, pacienteNome: 'João Souza', pacienteId: 50, data: '2026-11-20', statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO', confirmacaoObservacao: 'Gripe' }),
      aula({ id: 12, pacienteNome: 'Maria', pacienteId: 51, data: '2026-11-27', statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO', profissionalNome: null, profissionalId: null })
    ];

    it('should list them with the original date, the physio and a Remarcar button', () => {
      setup({ reposicoes: pendentes });
      const itens = todos('.cf-reposicao');
      expect(itens.length).toBe(2);
      expect(normalizarEspacos(itens[0].textContent)).toContain('Aula de 20 de novembro de 2026 às 08:00');
      expect(normalizarEspacos(itens[0].textContent)).toContain('Claudia');
      expect(normalizarEspacos(itens[0].textContent)).toContain('Gripe');
      expect(normalizarEspacos(itens[1].textContent)).toContain('Sem profissional');
      expect(itens[0].querySelector('a')).toBeNull();
      expect(itens[0].querySelector('button')!.getAttribute('aria-label')).toBe('Remarcar a aula de João Souza');
    });

    describe('remarcar (issue #349)', () => {
      function remarcar(data: string): void {
        (el().querySelector('.cf-reposicao button') as HTMLButtonElement).click();
        fixture.detectChanges();
        const campo = el().querySelector('#remarcarData') as HTMLInputElement;
        campo.value = data;
        campo.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        (el().querySelector('app-remarcar-aula-dialog .btn-primary') as HTMLButtonElement).click();
        fixture.detectChanges();
      }
      const remarcada = aula({ id: 11, pacienteNome: 'João Souza', data: '2026-12-04', reposicao: true });

      it('should take it off the list and show it on the day, without leaving the screen', () => {
        setup({ reposicoes: pendentes });
        aulaSpy.remarcar.and.returnValue(of(remarcada));
        aulaSpy.listarPorPeriodo.and.returnValue(of([remarcada]));
        remarcar('2026-12-04');

        expect(aulaSpy.remarcar).toHaveBeenCalledOnceWith(11, '2026-12-04', '08:00');
        expect(el().querySelector('app-remarcar-aula-dialog')).toBeNull();
        expect(todos('.cf-reposicao').map(item => item.querySelector('strong')?.textContent)).toEqual(['Maria']);
        expect(linha(11).textContent).toContain('Reposição');
        expect(texto('[data-testid="reposicao-feedback"]'))
          .toBe('Aula de João Souza remarcada para 4 de dezembro de 2026 às 08:00.');
      });

      it('should keep the screen while reloading the day and if the reload fails', () => {
        setup({ aulas: [aula({ id: 1 })], reposicoes: pendentes });
        aulaSpy.remarcar.and.returnValue(of(remarcada));
        const recarga = new Subject<AulaResponseDTO[]>();
        aulaSpy.listarPorPeriodo.and.returnValue(recarga);
        remarcar('2026-12-04');
        expect(component.loading()).toBeFalse();
        expect(linha(1)).not.toBeNull();

        recarga.error(new HttpErrorResponse({ status: 500 }));
        fixture.detectChanges();
        expect(component.erro()).toBeNull();
        expect(linha(1)).not.toBeNull();
        expect(todos('.cf-reposicao').length).toBe(1);
      });

      it('should keep it on the list when the API refuses', () => {
        setup({ reposicoes: pendentes });
        aulaSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({
          status: 409, error: { detail: 'Paciente já possui aula na data' }
        })));
        remarcar('2026-12-04');
        expect(texto('.remarcar-erro')).toBe('Paciente já possui aula na data');
        expect(todos('.cf-reposicao').length).toBe(2);
      });

      it('should close on cancel', () => {
        setup({ reposicoes: pendentes });
        (el().querySelector('.cf-reposicao button') as HTMLButtonElement).click();
        fixture.detectChanges();
        (el().querySelector('app-remarcar-aula-dialog .btn-outline') as HTMLButtonElement).click();
        fixture.detectChanges();
        expect(el().querySelector('app-remarcar-aula-dialog')).toBeNull();
        expect(todos('.cf-reposicao').length).toBe(2);
      });
    });

    it('should filter by patient name, ignoring accents and case', () => {
      setup({ reposicoes: pendentes });
      const filtro = el().querySelector('#cfFiltroReposicao') as HTMLInputElement;
      filtro.value = 'joao';
      filtro.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(todos('.cf-reposicao').length).toBe(1);

      filtro.value = 'ninguém';
      filtro.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(texto('.cf-reposicao-vazia')).toBe('Nenhuma reposição pendente para este paciente.');
    });

    it('should show the empty message and the load error', () => {
      setup();
      expect(texto('.cf-reposicao-vazia')).toBe('Nenhuma reposição pendente.');

      aulaSpy.listarReposicoesPendentes.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      component.carregarReposicoes();
      fixture.detectChanges();
      expect(texto('.cf-reposicoes .alert-danger')).toContain('reposições pendentes');
    });
  });
});
