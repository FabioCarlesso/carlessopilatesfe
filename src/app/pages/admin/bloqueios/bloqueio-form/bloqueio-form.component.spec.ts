import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { BloqueioAgendaResponseDTO } from '../../../../core/models/bloqueio-agenda';
import { ProfissionalService } from '../../../../core/services/profissional.service';
import { BloqueioAgendaService } from '../../../../core/services/bloqueio-agenda.service';
import { BloqueioFormComponent } from './bloqueio-form.component';

const natal: BloqueioAgendaResponseDTO = {
  id: 1,
  dataInicio: '2026-12-25',
  dataFim: '2026-12-25',
  horaInicio: null,
  horaFim: null,
  diaInteiro: true,
  motivo: 'Natal',
  dataCriacao: '2026-01-02T09:00:00',
  dataAtualizacao: null
};

const manutencao: BloqueioAgendaResponseDTO = {
  id: 2,
  dataInicio: '2026-06-01',
  dataFim: '2026-06-03',
  horaInicio: '08:00:00',
  horaFim: '12:00:00',
  diaInteiro: false,
  motivo: 'Manutenção dos equipamentos',
  dataCriacao: '2026-01-02T09:00:00',
  dataAtualizacao: null
};

describe('BloqueioFormComponent', () => {
  let component: BloqueioFormComponent;
  let fixture: ComponentFixture<BloqueioFormComponent>;
  let serviceSpy: jasmine.SpyObj<BloqueioAgendaService>;
  let router: Router;

  async function setup(
    params: { id?: string } = {},
    bloqueio: BloqueioAgendaResponseDTO = natal,
    erroBuscar?: HttpErrorResponse
  ) {
    serviceSpy = jasmine.createSpyObj('BloqueioAgendaService', ['buscar', 'criar', 'atualizar']);
    serviceSpy.buscar.and.returnValue(erroBuscar ? throwError(() => erroBuscar) : of(bloqueio));
    serviceSpy.criar.and.returnValue(of(bloqueio));
    serviceSpy.atualizar.and.returnValue(of(bloqueio));

    await TestBed.configureTestingModule({
      imports: [BloqueioFormComponent, RouterTestingModule],
      providers: [
        { provide: BloqueioAgendaService, useValue: serviceSpy },
        { provide: ProfissionalService, useValue: { listar: () => of({ content: [{ id: 4, nome: 'Claudia' }] }) } },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(params) } } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(BloqueioFormComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    fixture.detectChanges();
  }

  function texto(seletor: string): string {
    return (fixture.nativeElement as HTMLElement).querySelector(seletor)?.textContent?.trim() ?? '';
  }

  function existe(seletor: string): boolean {
    return (fixture.nativeElement as HTMLElement).querySelector(seletor) !== null;
  }

  afterEach(() => TestBed.resetTestingModule());

  describe('cadastro', () => {
    beforeEach(async () => setup());

    it('should open as a full-day block with the time range hidden', () => {
      expect(component.modoEdicao).toBeFalse();
      expect(component.diaInteiro).toBeTrue();
      expect(existe('#horaInicio')).toBeFalse();
      expect(existe('#horaFim')).toBeFalse();
      expect(serviceSpy.buscar).not.toHaveBeenCalled();
    });

    it('should not submit with the required fields missing', () => {
      component.salvar();

      expect(serviceSpy.criar).not.toHaveBeenCalled();
      expect(component.campo('dataInicio')?.touched).toBeTrue();
      expect(component.campo('motivo')?.touched).toBeTrue();
    });

    // As duas horas ausentes é o que a API lê como dia inteiro; mandar só uma
    // volta 400.
    it('should create a full-day block with both hours null', () => {
      spyOn(router, 'navigate');
      component.form.patchValue({ dataInicio: '2026-12-25', dataFim: '2026-12-25', motivo: '  Natal  ' });

      component.salvar();

      expect(serviceSpy.criar).toHaveBeenCalledWith({
        tipo: 'OUTRO',
        dataInicio: '2026-12-25',
        dataFim: '2026-12-25',
        horaInicio: null,
        horaFim: null,
        motivo: 'Natal',
        profissionalId: null,
        diasSemana: []
      });
    });

    it('should navigate back to the list after creating', () => {
      const navigateSpy = spyOn(router, 'navigate');
      component.form.patchValue({ dataInicio: '2026-12-25', dataFim: '2026-12-25', motivo: 'Natal' });

      component.salvar();

      expect(navigateSpy).toHaveBeenCalledWith(['/admin/bloqueios']);
    });

    // Controle desabilitado sai do cálculo de validade: é isso que deixa o
    // `Validators.required` das horas conviver com o bloqueio de dia inteiro.
    it('should require the hours only when the range is enabled', () => {
      expect(component.form.valid).toBeFalse();
      component.form.patchValue({ dataInicio: '2026-12-25', dataFim: '2026-12-25', motivo: 'Natal' });
      expect(component.form.valid).toBeTrue();

      component.form.patchValue({ diaInteiro: false });
      component.aoAlternarDiaInteiro();
      fixture.detectChanges();

      expect(existe('#horaInicio')).toBeTrue();
      expect(component.form.valid).toBeFalse();
      expect(component.campo('horaInicio')?.enabled).toBeTrue();
    });

    it('should create a block with a time range', () => {
      spyOn(router, 'navigate');
      component.form.patchValue({ diaInteiro: false });
      component.aoAlternarDiaInteiro();
      component.form.patchValue({
        dataInicio: '2026-06-01',
        dataFim: '2026-06-03',
        horaInicio: '08:00',
        horaFim: '12:00',
        motivo: 'Manutenção'
      });

      component.salvar();

      expect(serviceSpy.criar).toHaveBeenCalledWith({
        tipo: 'OUTRO',
        dataInicio: '2026-06-01',
        dataFim: '2026-06-03',
        horaInicio: '08:00',
        horaFim: '12:00',
        motivo: 'Manutenção',
        profissionalId: null,
        diasSemana: []
      });
    });

    // Recusar aqui devolve a mensagem na hora e poupa um 400 previsível.
    it('should reject an inverted period without calling the API', () => {
      component.form.patchValue({ dataInicio: '2026-12-25', dataFim: '2026-12-24', motivo: 'Natal' });

      component.salvar();
      fixture.detectChanges();

      expect(serviceSpy.criar).not.toHaveBeenCalled();
      expect(component.form.hasError('periodoInvertido')).toBeTrue();
      expect(texto('.invalid-feedback[role="alert"]')).toBe('A data final não pode ser anterior à inicial.');
    });

    it('should reject an inverted time range without calling the API', () => {
      component.form.patchValue({ diaInteiro: false });
      component.aoAlternarDiaInteiro();
      component.form.patchValue({
        dataInicio: '2026-06-01',
        dataFim: '2026-06-01',
        horaInicio: '12:00',
        horaFim: '08:00',
        motivo: 'Manutenção'
      });

      component.salvar();
      fixture.detectChanges();

      expect(serviceSpy.criar).not.toHaveBeenCalled();
      expect(component.form.hasError('faixaInvertida')).toBeTrue();
      expect(texto('.invalid-feedback[role="alert"]')).toBe('A hora final deve ser posterior à inicial.');
    });

    it('should reject a range that starts and ends at the same time', () => {
      component.form.patchValue({ diaInteiro: false });
      component.aoAlternarDiaInteiro();
      component.form.patchValue({
        dataInicio: '2026-06-01',
        dataFim: '2026-06-01',
        horaInicio: '08:00',
        horaFim: '08:00',
        motivo: 'Manutenção'
      });

      component.salvar();

      expect(serviceSpy.criar).not.toHaveBeenCalled();
      expect(component.form.hasError('faixaInvertida')).toBeTrue();
    });

    // O `required` do Angular aceita "   ", mas o motivo sai daqui com `trim()`
    // e o `@NotBlank` da API recusaria a string vazia com 400.
    it('should reject a whitespace-only motivo without calling the API', () => {
      component.form.patchValue({ dataInicio: '2026-12-25', dataFim: '2026-12-25', motivo: '   ' });

      component.salvar();

      expect(serviceSpy.criar).not.toHaveBeenCalled();
      expect(component.campo('motivo')?.hasError('required')).toBeTrue();
    });

    // O caminho que o usuário de fato percorre: o `(change)` do template depende
    // de o CheckboxControlValueAccessor já ter escrito o valor no controle.
    it('should toggle the range by clicking the checkbox itself', () => {
      const caixa = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#diaInteiro')!;

      caixa.click();
      fixture.detectChanges();

      expect(component.diaInteiro).toBeFalse();
      expect(existe('#horaInicio')).toBeTrue();
      expect(component.campo('horaInicio')?.enabled).toBeTrue();

      caixa.click();
      fixture.detectChanges();

      expect(component.diaInteiro).toBeTrue();
      expect(existe('#horaInicio')).toBeFalse();
      expect(component.campo('horaInicio')?.enabled).toBeFalse();
    });

    it('should show the API message when saving fails', () => {
      serviceSpy.criar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 400,
        error: { erro: 'motivo é obrigatório' }
      })));
      component.form.patchValue({ dataInicio: '2026-12-25', dataFim: '2026-12-25', motivo: 'Natal' });

      component.salvar();
      fixture.detectChanges();

      expect(texto('.alert-danger')).toBe('motivo é obrigatório');
      expect(component.salvando).toBeFalse();
    });
  });

  describe('tipo do bloqueio (issue #299)', () => {
    beforeEach(async () => setup());

    it('should default to OUTRO and explain that the block is only a warning', () => {
      expect(component.campo('tipo')?.value).toBe('OUTRO');
      expect(component.feriado).toBeFalse();
      expect(texto('#tipoHint')).toContain('só um aviso');
    });

    it('should explain the effect of a holiday on the classes', () => {
      component.form.patchValue({ tipo: 'FERIADO' });
      fixture.detectChanges();

      expect(component.feriado).toBeTrue();
      expect(texto('#tipoHint')).toContain('conta as aulas do dia como realizadas');
      expect(texto('#tipoHint')).toContain('não contam como falta');
    });

    it('should offer the two types in Portuguese', () => {
      const opcoes = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('#tipo option'))
        .map(opcao => opcao.textContent?.trim());

      expect(opcoes).toEqual(['Feriado', 'Outro']);
    });

    it('should create a holiday sending the type', () => {
      spyOn(router, 'navigate');
      component.form.patchValue({ tipo: 'FERIADO', dataInicio: '2026-12-25', dataFim: '2026-12-25', motivo: 'Natal' });

      component.salvar();

      expect(serviceSpy.criar).toHaveBeenCalledWith(jasmine.objectContaining({ tipo: 'FERIADO' }));
    });
  });

  // Issue #333: agenda de um fisio e repetição semanal.
  describe('bloqueio do fisio e recorrente', () => {
    beforeEach(async () => setup());

    it('should create an open-ended weekly block of a professional without reason', () => {
      spyOn(router, 'navigate');
      component.form.patchValue({ dataInicio: '2026-12-08', profissionalId: 4, repetir: true });
      component.aoMudarAgendaOuRepeticao();

      expect(component.diasSelecionados).toEqual(['TUESDAY']);
      component.alternarDia('THURSDAY', true);
      component.form.patchValue({ dataFim: '' });
      expect(component.form.valid).toBeTrue();
      component.salvar();

      expect(serviceSpy.criar).toHaveBeenCalledWith(jasmine.objectContaining({
        dataInicio: '2026-12-08', dataFim: null, motivo: null, profissionalId: 4, diasSemana: ['TUESDAY', 'THURSDAY']
      }));
    });

    it('should still require the reason for the studio', () => {
      component.form.patchValue({ dataInicio: '2026-12-08', dataFim: '2026-12-08', motivo: '' });
      component.aoMudarAgendaOuRepeticao();
      expect(component.form.valid).toBeFalse();
    });

    it('should refuse a weekly block without days', () => {
      component.form.patchValue({ dataInicio: '2026-12-08', profissionalId: 4, repetir: true });
      component.aoMudarAgendaOuRepeticao();
      component.alternarDia('TUESDAY', false);

      expect(component.form.hasError('semDias')).toBeTrue();
    });

    it('should refuse a holiday on a professional agenda', () => {
      component.form.patchValue({
        dataInicio: '2026-12-08', dataFim: '2026-12-08', profissionalId: 4, tipo: 'FERIADO', motivo: 'Natal'
      });
      component.aoMudarAgendaOuRepeticao();

      expect(component.form.hasError('feriadoRestrito')).toBeTrue();
    });
  });

  describe('edição', () => {
    it('should load a full-day block with the checkbox marked', async () => {
      await setup({ id: '1' });

      expect(serviceSpy.buscar).toHaveBeenCalledWith(1);
      expect(component.modoEdicao).toBeTrue();
      expect(component.diaInteiro).toBeTrue();
      expect(component.form.getRawValue()).toEqual(jasmine.objectContaining({
        dataInicio: '2026-12-25',
        dataFim: '2026-12-25',
        motivo: 'Natal'
      }));
    });

    // O `<input type="time">` só aceita `HH:mm`; a API manda os segundos quando
    // eles não são zero.
    it('should load the holiday type and keep it on update', async () => {
      await setup({ id: '1' }, { ...natal, tipo: 'FERIADO' });
      spyOn(router, 'navigate');

      expect(component.campo('tipo')?.value).toBe('FERIADO');

      component.salvar();

      expect(serviceSpy.atualizar).toHaveBeenCalledWith(1, jasmine.objectContaining({ tipo: 'FERIADO' }));
    });

    it('should treat a block without type (older API) as OUTRO', async () => {
      await setup({ id: '1' });

      expect(component.campo('tipo')?.value).toBe('OUTRO');
    });

    it('should load a ranged block with the hours normalized to HH:mm', async () => {
      await setup({ id: '2' }, manutencao);
      fixture.detectChanges();

      expect(component.diaInteiro).toBeFalse();
      expect(existe('#horaInicio')).toBeTrue();
      expect(component.campo('horaInicio')?.value).toBe('08:00');
      expect(component.campo('horaFim')?.value).toBe('12:00');
    });

    it('should update sending the whole payload', async () => {
      await setup({ id: '2' }, manutencao);
      spyOn(router, 'navigate');

      component.form.patchValue({ horaFim: '13:00' });
      component.salvar();

      expect(serviceSpy.atualizar).toHaveBeenCalledWith(2, {
        tipo: 'OUTRO',
        dataInicio: '2026-06-01',
        dataFim: '2026-06-03',
        horaInicio: '08:00',
        horaFim: '13:00',
        motivo: 'Manutenção dos equipamentos',
        profissionalId: null,
        diasSemana: []
      });
    });

    // O PUT é substituição completa: as horas nulas são o que devolve o
    // bloqueio para dia inteiro.
    it('should clear the range when switching back to a full-day block', async () => {
      await setup({ id: '2' }, manutencao);
      spyOn(router, 'navigate');

      component.form.patchValue({ diaInteiro: true });
      component.aoAlternarDiaInteiro();
      component.salvar();

      expect(serviceSpy.atualizar).toHaveBeenCalledWith(2, {
        tipo: 'OUTRO',
        dataInicio: '2026-06-01',
        dataFim: '2026-06-03',
        horaInicio: null,
        horaFim: null,
        motivo: 'Manutenção dos equipamentos',
        profissionalId: null,
        diasSemana: []
      });
    });

    it('should show a dedicated message when the block does not exist', async () => {
      await setup({ id: '9' }, natal, new HttpErrorResponse({ status: 404 }));

      expect(texto('.alert-danger')).toBe('Bloqueio não encontrado.');
      expect(component.loading).toBeFalse();
    });

    // O PUT é substituição completa: um formulário em branco mas editável, ainda
    // apontando para o id, sobrescreveria o bloqueio real com o que fosse
    // digitado por cima — e apagaria a faixa de horário junto.
    it('should hide the form when loading fails, so a save cannot overwrite the block', async () => {
      await setup({ id: '2' }, manutencao, new HttpErrorResponse({ status: 500 }));

      expect(component.cargaFalhou).toBeTrue();
      expect(existe('form')).toBeFalse();
      expect(texto('.alert-danger')).toBe('Erro ao carregar bloqueio.');

      component.salvar();

      expect(serviceSpy.atualizar).not.toHaveBeenCalled();
    });

    it('should not call the API when the route id is invalid', async () => {
      await setup({ id: 'abc' });

      expect(component.parametroInvalido).toBeTrue();
      expect(texto('.alert-danger')).toBe('Identificador inválido.');
      expect(serviceSpy.buscar).not.toHaveBeenCalled();
      expect(existe('form')).toBeFalse();
    });
  });
});
