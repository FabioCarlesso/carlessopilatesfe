import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { UserRole } from '../../../core/models/auth';
import { BloqueioAgendaResponseDTO } from '../../../core/models/bloqueio-agenda';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { AuthService } from '../../../core/services/auth.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { BloqueioDialogComponent, BloqueioDialogInicial } from './bloqueio-dialog.component';

const profissionais = [
  { id: 4, nome: 'Claudia' },
  { id: 5, nome: 'Camila' }
] as ProfissionalResponseDTO[];

/** Toda terça (08/12/2026 em diante), 18h–19h, sem fim, da Claudia. */
const tercas: BloqueioAgendaResponseDTO = {
  id: 7,
  dataInicio: '2026-12-08',
  dataFim: null,
  horaInicio: '18:00:00',
  horaFim: '19:00:00',
  diaInteiro: false,
  motivo: null,
  tipo: 'OUTRO',
  profissionalId: 4,
  profissionalNome: 'Claudia',
  diasSemana: ['TUESDAY'],
  recorrente: true,
  dataCriacao: '2026-12-01T10:00:00',
  dataAtualizacao: null
};

describe('BloqueioDialogComponent', () => {
  let fixture: ComponentFixture<BloqueioDialogComponent>;
  let component: BloqueioDialogComponent;
  let serviceSpy: jasmine.SpyObj<BloqueioAgendaService>;
  let concluido: string[];

  async function setup(opcoes: {
    papeis: UserRole[];
    vinculado?: number | null;
    bloqueioId?: number | null;
    inicial?: BloqueioDialogInicial | null;
    dataOcorrencia?: string | null;
  }) {
    serviceSpy = jasmine.createSpyObj('BloqueioAgendaService', ['buscar', 'criar', 'atualizar', 'excluir']);
    serviceSpy.buscar.and.returnValue(of(tercas));
    serviceSpy.criar.and.returnValue(of(tercas));
    serviceSpy.atualizar.and.returnValue(of(tercas));
    serviceSpy.excluir.and.returnValue(of(void 0));

    await TestBed.configureTestingModule({
      imports: [BloqueioDialogComponent],
      providers: [
        { provide: BloqueioAgendaService, useValue: serviceSpy },
        {
          provide: AuthService,
          useValue: {
            getCurrentUserRoles: () => opcoes.papeis,
            getProfissionalVinculadoId: () => opcoes.vinculado ?? null
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(BloqueioDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('profissionais', profissionais);
    fixture.componentRef.setInput('bloqueioId', opcoes.bloqueioId ?? null);
    fixture.componentRef.setInput('inicial', opcoes.inicial ?? null);
    fixture.componentRef.setInput('dataOcorrencia', opcoes.dataOcorrencia ?? null);
    concluido = [];
    component.concluido.subscribe(mensagem => concluido.push(mensagem));
    fixture.detectChanges();
  }

  function el(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  it('lets the professional block only their own agenda', async () => {
    await setup({ papeis: ['PROFISSIONAL'], vinculado: 4, inicial: { profissionalId: 5, data: '2026-12-08' } });

    expect(component.opcoes().map(o => o.rotulo)).toEqual(['Claudia']);
    // A célula pedida era da Camila, mas o fisio só vê a própria agenda.
    expect(component.profissionalId()).toBe(4);
  });

  it('offers every professional but not the studio to the reception', async () => {
    await setup({ papeis: ['RECEPCAO'], inicial: { profissionalId: 5, data: '2026-12-08' } });

    expect(component.opcoes().map(o => o.rotulo)).toEqual(['Claudia', 'Camila']);
    expect(component.profissionalId()).toBe(5);
  });

  it('offers the studio to the admin', async () => {
    await setup({ papeis: ['ADMIN'], inicial: null });

    expect(component.opcoes().map(o => o.rotulo)).toEqual(['Estúdio inteiro', 'Claudia', 'Camila']);
  });

  it('creates an open-ended weekly block without reason, prefilled from the cell', async () => {
    await setup({
      papeis: ['PROFISSIONAL'], vinculado: 4,
      inicial: { profissionalId: 4, data: '2026-12-08', horaInicio: '18:00', horaFim: '19:00' }
    });

    expect(component.diaInteiro()).toBeFalse();
    component.alternarRepetir(true);
    expect(component.diasSemana()).toEqual(['TUESDAY']);
    expect(component.dataFim()).toBe('');
    component.salvar();

    expect(serviceSpy.criar).toHaveBeenCalledWith({
      dataInicio: '2026-12-08',
      dataFim: null,
      horaInicio: '18:00',
      horaFim: '19:00',
      motivo: null,
      tipo: 'OUTRO',
      profissionalId: 4,
      diasSemana: ['TUESDAY']
    });
    expect(concluido).toEqual(['Horário bloqueado.']);
  });

  it('creates a one-day block when the end date is left empty', async () => {
    await setup({ papeis: ['RECEPCAO'], inicial: { profissionalId: 5, data: '2026-12-09' } });

    component.dataFim.set('');
    component.salvar();

    expect(serviceSpy.criar).toHaveBeenCalledWith(jasmine.objectContaining({
      dataInicio: '2026-12-09', dataFim: '2026-12-09', horaInicio: null, horaFim: null, diasSemana: []
    }));
  });

  it('requires a reason only for the studio', async () => {
    await setup({ papeis: ['ADMIN'], inicial: { profissionalId: null, data: '2026-12-09' } });

    component.salvar();
    fixture.detectChanges();

    expect(serviceSpy.criar).not.toHaveBeenCalled();
    expect(el().textContent).toContain('O motivo é obrigatório no bloqueio do estúdio.');
  });

  it('refuses an inverted time range and a weekly block without days', async () => {
    await setup({
      papeis: ['RECEPCAO'],
      inicial: { profissionalId: 5, data: '2026-12-09', horaInicio: '19:00', horaFim: '18:00' }
    });

    component.alternarRepetir(true);
    component.diasSemana.set([]);
    component.salvar();
    fixture.detectChanges();

    expect(serviceSpy.criar).not.toHaveBeenCalled();
    expect(el().textContent).toContain('A hora final deve ser posterior à inicial.');
    expect(el().textContent).toContain('Escolha ao menos um dia da semana.');
  });

  it('ends a recurrence the day before the clicked occurrence, resending the original block', async () => {
    await setup({ papeis: ['PROFISSIONAL'], vinculado: 4, bloqueioId: 7, dataOcorrencia: '2026-12-22' });

    expect(serviceSpy.buscar).toHaveBeenCalledWith(7);
    expect(component.podeEncerrar()).toBeTrue();
    component.pedir('encerrar');
    expect(component.encerrarEm()).toBe('2026-12-21');
    component.encerrar();

    expect(serviceSpy.atualizar).toHaveBeenCalledWith(7, {
      dataInicio: '2026-12-08',
      dataFim: '2026-12-21',
      horaInicio: '18:00',
      horaFim: '19:00',
      motivo: null,
      tipo: 'OUTRO',
      profissionalId: 4,
      diasSemana: ['TUESDAY']
    });
    expect(concluido).toEqual(['Recorrência encerrada.']);
  });

  it('keeps the professional and the weekdays when editing', async () => {
    await setup({ papeis: ['RECEPCAO'], bloqueioId: 7, dataOcorrencia: '2026-12-08' });

    component.motivo.set('Curso');
    component.salvar();

    expect(serviceSpy.atualizar).toHaveBeenCalledWith(7, jasmine.objectContaining({
      profissionalId: 4, diasSemana: ['TUESDAY'], dataFim: null, motivo: 'Curso'
    }));
  });

  it('deletes after the confirmation inside the dialog', async () => {
    await setup({ papeis: ['ADMIN'], bloqueioId: 7 });

    component.pedir('excluir');
    fixture.detectChanges();
    expect(el().textContent).toContain('Todas as semanas somem');
    component.excluir();

    expect(serviceSpy.excluir).toHaveBeenCalledWith(7);
    expect(concluido).toEqual(['Bloqueio excluído.']);
  });

  it('shows the block read-only to a professional who does not own it', async () => {
    await setup({ papeis: ['PROFISSIONAL'], vinculado: 5, bloqueioId: 7 });

    expect(component.podeAlterar()).toBeFalse();
    expect(component.exibirSalvar()).toBeFalse();
    expect(el().textContent).toContain('Só quem cuida desta agenda pode alterar este bloqueio.');
  });

  it('explains a 403 from the API', async () => {
    await setup({ papeis: ['RECEPCAO'], inicial: { profissionalId: 5, data: '2026-12-09' } });
    serviceSpy.criar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));

    component.salvar();
    fixture.detectChanges();

    expect(component.erro()).toContain('Você não tem permissão para alterar este bloqueio');
    expect(concluido).toEqual([]);
  });
});
