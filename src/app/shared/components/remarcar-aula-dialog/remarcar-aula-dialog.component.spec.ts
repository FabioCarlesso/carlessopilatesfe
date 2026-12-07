import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { provideLocalePtBr } from '../../../../testing/locale';
import { isOnPush } from '../../../../testing/onpush';
import { BloqueioAgendaOcorrenciaDTO } from '../../../core/models/bloqueio-agenda';
import { AulaResponseDTO } from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { ESPERA_ACEITE_MS, RemarcarAulaDialogComponent } from './remarcar-aula-dialog.component';

const aula: AulaResponseDTO = {
  id: 1, pacienteId: 10, pacienteNome: 'Ana Silva', pagamentoId: 1, data: '2026-05-05', horario: '08:00:00', realizada: false
};
const atribuida: AulaResponseDTO = { ...aula, profissionalId: 5, profissionalNome: 'Paula Mendes' };

const ocorrencia = (dados: Partial<BloqueioAgendaOcorrenciaDTO> = {}): BloqueioAgendaOcorrenciaDTO => ({
  bloqueioId: 7, data: '2026-05-12', horaInicio: null, horaFim: null, diaInteiro: true,
  profissionalId: 5, profissionalNome: 'Paula Mendes', motivo: 'Curso', tipo: 'OUTRO', recorrente: false,
  ...dados
});

describe('RemarcarAulaDialogComponent', () => {
  let fixture: ComponentFixture<RemarcarAulaDialogComponent>;
  let aulaSpy: jasmine.SpyObj<AulaService>;
  let bloqueioSpy: jasmine.SpyObj<BloqueioAgendaService>;
  let concluidos: AulaResponseDTO[];
  let cancelados: number;

  beforeEach(() => {
    aulaSpy = jasmine.createSpyObj('AulaService', ['remarcar']);
    bloqueioSpy = jasmine.createSpyObj('BloqueioAgendaService', ['listarOcorrencias']);
    bloqueioSpy.listarOcorrencias.and.returnValue(of([]));
    aulaSpy.remarcar.and.returnValue(of({ ...aula, data: '2026-05-12' }));
    TestBed.configureTestingModule({
      imports: [RemarcarAulaDialogComponent],
      providers: [
        provideLocalePtBr(),
        { provide: AulaService, useValue: aulaSpy },
        { provide: BloqueioAgendaService, useValue: bloqueioSpy }
      ]
    });
  });

  /** Dentro de `fakeAsync`: o `ngModel` escreve o valor no campo só na microtask seguinte. */
  function abrir(alvo: AulaResponseDTO = aula): void {
    fixture = TestBed.createComponent(RemarcarAulaDialogComponent);
    concluidos = [];
    cancelados = 0;
    fixture.componentInstance.concluido.subscribe(a => concluidos.push(a));
    fixture.componentInstance.cancelar.subscribe(() => cancelados++);
    fixture.componentRef.setInput('aula', alvo);
    estabilizar();
  }

  function estabilizar(): void {
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (seletor: string) => el().querySelector(seletor)?.textContent?.trim() ?? null;
  const campo = (id: 'remarcarData' | 'remarcarHorario') => el().querySelector(`#${id}`) as HTMLInputElement;
  const botaoConfirmar = () => el().querySelector('.dialog-actions .btn-primary') as HTMLButtonElement;
  const botaoCancelar = () => el().querySelector('.dialog-actions .btn-outline') as HTMLButtonElement;

  function preencher(id: 'remarcarData' | 'remarcarHorario', valor: string): void {
    campo(id).value = valor;
    campo(id).dispatchEvent(new Event('input'));
    estabilizar();
  }

  function confirmar(): void {
    botaoConfirmar().click();
    estabilizar();
  }

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(RemarcarAulaDialogComponent)).toBeTrue();
  });

  it('should open with the current date and time filled in', fakeAsync(() => {
    abrir();
    expect(campo('remarcarData').value).toBe('2026-05-05');
    expect(campo('remarcarHorario').value).toBe('08:00');
    expect(texto('p')).toContain('05/05/2026 (ter.) às 08:00');
  }));

  it('should say so when the class has no time', fakeAsync(() => {
    abrir({ ...aula, horario: null });
    expect(campo('remarcarHorario').value).toBe('');
    expect(texto('p')).toContain(', sem horário.');
  }));

  it('should reschedule and emit the updated class', fakeAsync(() => {
    abrir();
    preencher('remarcarData', '2026-05-12');
    confirmar();
    expect(aulaSpy.remarcar).toHaveBeenCalledOnceWith(1, '2026-05-12', '08:00');
    expect(concluidos).toEqual([{ ...aula, data: '2026-05-12' }]);
  }));

  it('should send the new time when only the time changes', fakeAsync(() => {
    abrir();
    preencher('remarcarHorario', '18:00');
    confirmar();
    expect(aulaSpy.remarcar).toHaveBeenCalledOnceWith(1, '2026-05-05', '18:00');
  }));

  // Vazio mantém o horário atual na API; trocar só a data não o apaga.
  it('should not send a time when the field is cleared', fakeAsync(() => {
    abrir();
    preencher('remarcarData', '2026-05-12');
    preencher('remarcarHorario', '');
    confirmar();
    expect(aulaSpy.remarcar).toHaveBeenCalledOnceWith(1, '2026-05-12', null);
  }));

  // O diálogo abre com o foco no botão: um Enter distraído mandaria um PATCH à toa.
  it('should close without calling the API when nothing changes', fakeAsync(() => {
    abrir(atribuida);
    confirmar();
    expect(cancelados).toBe(1);

    preencher('remarcarHorario', '');
    confirmar();
    expect(cancelados).toBe(2);
    expect(aulaSpy.remarcar).not.toHaveBeenCalled();
    expect(bloqueioSpy.listarOcorrencias).not.toHaveBeenCalled();
  }));

  it('should flag and focus the empty date field, without calling the API', fakeAsync(() => {
    abrir();
    preencher('remarcarData', '');
    const focusSpy = spyOn(campo('remarcarData'), 'focus');
    confirmar();

    expect(focusSpy).toHaveBeenCalled();
    expect(texto('#remarcarDataErro')).toBe('Informe a nova data da aula.');
    expect(campo('remarcarData').getAttribute('aria-invalid')).toBe('true');
    expect(campo('remarcarData').getAttribute('aria-describedby')).toBe('remarcarDataErro');
    expect(aulaSpy.remarcar).not.toHaveBeenCalled();

    preencher('remarcarData', '2026-05-12');
    expect(texto('#remarcarDataErro')).toBeNull();
  }));

  // O campo nativo aceita ano de até seis dígitos; sem esta guarda o valor
  // seguiria para a API e voltaria como 400 "Dados inválidos".
  it('should reject a malformed date', fakeAsync(() => {
    abrir();
    fixture.componentInstance.alterarData('20261-05-12');
    confirmar();
    expect(texto('#remarcarDataErro')).not.toBeNull();
    expect(aulaSpy.remarcar).not.toHaveBeenCalled();
  }));

  it('should warn that a confirmed class goes back to pending, and only then', fakeAsync(() => {
    abrir({ ...aula, statusConfirmacao: 'CONFIRMADA' });
    expect(texto('.remarcar-confirmada')).toContain('a confirmação volta a pendente');
    fixture.destroy();
    abrir({ ...aula, statusConfirmacao: 'PENDENTE' });
    expect(texto('.remarcar-confirmada')).toBeNull();
  }));

  // O corpo `{ erro }` e o `{ detail }` são os dois formatos reais da API.
  it('should stay open with the API refusal and the filled fields, until they change', fakeAsync(() => {
    aulaSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409, error: { erro: 'Paciente já possui aula na data 2026-05-12' }
    })));
    abrir();
    preencher('remarcarData', '2026-05-12');
    preencher('remarcarHorario', '18:00');
    confirmar();

    expect(texto('.dialog .remarcar-erro')).toBe('Paciente já possui aula na data 2026-05-12');
    expect(el().querySelector('.remarcar-erro')?.getAttribute('role')).toBe('alert');
    expect(campo('remarcarData').value).toBe('2026-05-12');
    expect(campo('remarcarHorario').value).toBe('18:00');
    expect(campo('remarcarData').matches(':disabled')).toBeFalse();
    expect(botaoConfirmar().disabled).toBeFalse();
    expect(concluidos).toEqual([]);

    preencher('remarcarData', '2026-05-14');
    expect(texto('.remarcar-erro')).toBeNull();
  }));

  it('should fall back to a generic message when the failure has no body', fakeAsync(() => {
    aulaSpy.remarcar.and.returnValue(throwError(() => new Error('fail')));
    abrir();
    preencher('remarcarData', '2026-05-12');
    confirmar();
    expect(texto('.remarcar-erro')).toBe('Erro ao remarcar aula.');
  }));

  it('should lock while saving: no second request, no cancel and no field changes', fakeAsync(() => {
    const resposta = new Subject<AulaResponseDTO>();
    aulaSpy.remarcar.and.returnValue(resposta);
    abrir();
    preencher('remarcarData', '2026-05-12');
    confirmar();
    fixture.componentInstance.confirmar();
    fixture.componentInstance.fechar();

    expect(aulaSpy.remarcar).toHaveBeenCalledTimes(1);
    expect(cancelados).toBe(0);
    expect(botaoCancelar().disabled).toBeTrue();
    expect(campo('remarcarData').matches(':disabled')).toBeTrue();

    resposta.next(aula);
    fixture.componentInstance.confirmar();
    expect(aulaSpy.remarcar).toHaveBeenCalledTimes(1);
    expect(concluidos.length).toBe(1);
  }));

  it('should emit cancel', fakeAsync(() => {
    abrir();
    botaoCancelar().click();
    expect(cancelados).toBe(1);
  }));

  // Issue #333: o aviso pede confirmação, não bloqueia.
  describe('conflito com bloqueio do fisio', () => {
    it('should warn on the first click and proceed on the second', fakeAsync(() => {
      bloqueioSpy.listarOcorrencias.and.returnValue(of([ocorrencia()]));
      abrir(atribuida);
      preencher('remarcarData', '2026-05-12');
      confirmar();

      expect(bloqueioSpy.listarOcorrencias).toHaveBeenCalledOnceWith('2026-05-12', '2026-05-12', 5);
      expect(aulaSpy.remarcar).not.toHaveBeenCalled();
      expect(texto('.remarcar-conflito')).toBe('Paula Mendes bloqueou este horário: Curso — 12/05/2026, dia inteiro.');
      expect(botaoConfirmar().textContent?.trim()).toBe('Remarcar mesmo assim');

      tick(ESPERA_ACEITE_MS);
      confirmar();
      expect(aulaSpy.remarcar).toHaveBeenCalledOnceWith(1, '2026-05-12', '08:00');
    }));

    it('should not take a double click as the acceptance of the warning', fakeAsync(() => {
      bloqueioSpy.listarOcorrencias.and.returnValue(of([ocorrencia()]));
      abrir(atribuida);
      preencher('remarcarData', '2026-05-12');
      confirmar();
      tick(150);
      confirmar();

      expect(aulaSpy.remarcar).not.toHaveBeenCalled();
      expect(texto('.remarcar-conflito')).not.toBeNull();
    }));

    for (const [id, valor] of [['remarcarData', '2026-05-13'], ['remarcarHorario', '18:00']] as const) {
      it(`should check again when ${id} changes after the warning was accepted`, fakeAsync(() => {
        bloqueioSpy.listarOcorrencias.and.callFake(data => of([ocorrencia({ data })]));
        aulaSpy.remarcar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
        abrir(atribuida);
        preencher('remarcarData', '2026-05-12');
        confirmar();
        tick(ESPERA_ACEITE_MS);
        confirmar();
        expect(aulaSpy.remarcar).toHaveBeenCalledTimes(1);

        preencher(id, valor);
        expect(texto('.remarcar-conflito')).toBeNull();
        expect(botaoConfirmar().textContent?.trim()).toBe('Remarcar');
        tick(ESPERA_ACEITE_MS);
        confirmar();
        expect(bloqueioSpy.listarOcorrencias).toHaveBeenCalledTimes(2);
        expect(texto('.remarcar-conflito')).not.toBeNull();
        expect(aulaSpy.remarcar).toHaveBeenCalledTimes(1);
      }));
    }

    it('should lock the fields while checking, and save what was checked', fakeAsync(() => {
      const consulta = new Subject<BloqueioAgendaOcorrenciaDTO[]>();
      bloqueioSpy.listarOcorrencias.and.returnValue(consulta);
      abrir(atribuida);
      preencher('remarcarData', '2026-05-12');
      confirmar();
      fixture.componentInstance.confirmar();
      expect(bloqueioSpy.listarOcorrencias).toHaveBeenCalledTimes(1);
      expect(campo('remarcarData').matches(':disabled')).toBeTrue();

      consulta.next([]);
      expect(aulaSpy.remarcar).toHaveBeenCalledOnceWith(1, '2026-05-12', '08:00');
    }));

    it('should check the current time when the field is blank, ignoring studio blocks and other ranges', fakeAsync(() => {
      bloqueioSpy.listarOcorrencias.and.returnValue(of([
        ocorrencia({ profissionalId: null, profissionalNome: null }),
        ocorrencia({ diaInteiro: false, horaInicio: '18:00:00', horaFim: '19:00:00' })
      ]));
      abrir(atribuida);
      preencher('remarcarData', '2026-05-12');
      preencher('remarcarHorario', '');
      confirmar();
      expect(texto('.remarcar-conflito')).toBeNull();
      expect(aulaSpy.remarcar).toHaveBeenCalledOnceWith(1, '2026-05-12', null);
    }));

    it('should reschedule when the check fails', fakeAsync(() => {
      bloqueioSpy.listarOcorrencias.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
      abrir(atribuida);
      preencher('remarcarData', '2026-05-12');
      confirmar();
      expect(aulaSpy.remarcar).toHaveBeenCalledTimes(1);
    }));
  });
});
