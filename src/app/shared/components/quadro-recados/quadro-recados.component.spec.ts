import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { RecadoResponseDTO } from '../../../core/models/recado';
import { ProfissionalPage, ProfissionalResponseDTO } from '../../../core/models/profissional';
import { Page } from '../../../core/models/common';
import { PacienteResponseDTO } from '../../../core/models/paciente';
import { AuthService } from '../../../core/services/auth.service';
import { PacienteService } from '../../../core/services/paciente.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { RecadoService } from '../../../core/services/recado.service';
import { CHAVE_QUADRO_ABERTO, QuadroRecadosComponent } from './quadro-recados.component';

function recado(parcial: Partial<RecadoResponseDTO>): RecadoResponseDTO {
  return {
    id: 1, texto: 'Recado', profissionalId: null, profissionalNome: null, pacienteId: null, pacienteNome: null,
    dataLembrete: null, resolvido: false, resolvidoPor: null, resolvidoEm: null,
    criadoPor: 'consulta@x.com', dataCriacao: '2026-12-04T10:00:00', ...parcial
  };
}

const profissionais = [
  { id: 10, nome: 'Claudia' },
  { id: 20, nome: 'Camila' }
] as ProfissionalResponseDTO[];

describe('QuadroRecadosComponent (issue #336)', () => {
  let fixture: ComponentFixture<QuadroRecadosComponent>;
  let component: QuadroRecadosComponent;
  let recadoSpy: jasmine.SpyObj<RecadoService>;
  let pacienteSpy: jasmine.SpyObj<PacienteService>;
  let profissionalSpy: jasmine.SpyObj<ProfissionalService>;
  let authSpy: jasmine.SpyObj<AuthService>;

  const gabi = recado({ id: 1, texto: 'Gabi retorna 09/12', dataLembrete: '2026-12-09', profissionalId: 20, profissionalNome: 'Camila', pacienteId: 7, pacienteNome: 'Gabi' });
  const geral = recado({ id: 2, texto: 'Raquel Abati - contato janeiro', criadoPor: 'recepcao@x.com' });
  const claudia = recado({ id: 3, texto: 'Vagner 04/12 não vem', profissionalId: 10, profissionalNome: 'Claudia' });

  function criar(entradas: { profissionais?: ProfissionalResponseDTO[] | null; inicial?: number | null } = {}): void {
    fixture = TestBed.createComponent(QuadroRecadosComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', '2026-12-09');
    if (entradas.profissionais !== undefined) fixture.componentRef.setInput('profissionais', entradas.profissionais);
    if (entradas.inicial !== undefined) fixture.componentRef.setInput('profissionalInicial', entradas.inicial);
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.removeItem(CHAVE_QUADRO_ABERTO);
    recadoSpy = jasmine.createSpyObj('RecadoService', ['listar', 'criar', 'atualizar', 'resolver', 'reabrir', 'excluir']);
    recadoSpy.listar.and.callFake(filtro =>
      of(filtro?.situacao === 'RESOLVIDO'
        ? [recado({ id: 9, texto: 'Já resolvido', resolvido: true, resolvidoPor: 'recepcao@x.com', resolvidoEm: '2026-12-04T15:00:00' })]
        : [gabi, geral, claudia]));
    recadoSpy.criar.and.returnValue(of(geral));
    recadoSpy.atualizar.and.returnValue(of(geral));
    recadoSpy.resolver.and.returnValue(of(geral));
    recadoSpy.reabrir.and.returnValue(of(geral));
    recadoSpy.excluir.and.returnValue(of(undefined));
    pacienteSpy = jasmine.createSpyObj('PacienteService', ['listar']);
    pacienteSpy.listar.and.returnValue(of({ content: [{ id: 7, nome: 'Gabi' }] } as unknown as Page<PacienteResponseDTO>));
    profissionalSpy = jasmine.createSpyObj('ProfissionalService', ['listar']);
    profissionalSpy.listar.and.returnValue(of({ content: profissionais } as unknown as ProfissionalPage));
    authSpy = jasmine.createSpyObj('AuthService', ['getCurrentUser', 'hasAnyRole']);
    authSpy.getCurrentUser.and.returnValue({ id: 1, name: 'Fisio', email: 'consulta@x.com', roles: ['PROFISSIONAL'] });
    authSpy.hasAnyRole.and.returnValue(false);
    TestBed.configureTestingModule({
      imports: [QuadroRecadosComponent],
      providers: [
        provideRouter([]),
        { provide: RecadoService, useValue: recadoSpy },
        { provide: PacienteService, useValue: pacienteSpy },
        { provide: ProfissionalService, useValue: profissionalSpy },
        { provide: AuthService, useValue: authSpy }
      ]
    });
  });

  afterEach(() => localStorage.removeItem(CHAVE_QUADRO_ABERTO));

  const el = () => fixture.nativeElement as HTMLElement;
  const textos = () => Array.from(el().querySelectorAll('.quadro__texto')).map(p => p.textContent?.trim());
  const botao = (rotulo: string, escopo: ParentNode = el()) =>
    Array.from(escopo.querySelectorAll('button')).find(b => b.textContent?.trim() === rotulo) as HTMLButtonElement | undefined;
  const itemDe = (texto: string) =>
    Array.from(el().querySelectorAll('.quadro__item')).find(li => li.textContent?.includes(texto)) as HTMLElement;

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(QuadroRecadosComponent)).toBeTrue();
  });

  it('should load the open messages of the day and count them', () => {
    criar({ profissionais });
    expect(recadoSpy.listar).toHaveBeenCalledWith({ data: '2026-12-09' });
    expect(textos()).toEqual(['Gabi retorna 09/12', 'Raquel Abati - contato janeiro', 'Vagner 04/12 não vem']);
    expect(el().querySelector('.quadro__contador')?.textContent?.trim()).toBe('3');
    expect(el().textContent).toContain('Do dia 09/12');
    expect(itemDe('Gabi').textContent).toContain('Para Camila');
    expect(itemDe('Gabi').textContent).toContain('Lembrete 09/12');
    expect(itemDe('Raquel').textContent).toContain('Geral');
    expect(itemDe('Gabi').querySelector('a')?.getAttribute('href')).toBe('/pacientes/7');
    expect(profissionalSpy.listar).not.toHaveBeenCalled();
  });

  it('should reload when the day changes', () => {
    criar({ profissionais });
    fixture.componentRef.setInput('data', '2026-12-08');
    fixture.detectChanges();
    expect(recadoSpy.listar).toHaveBeenCalledWith({ data: '2026-12-08' });
  });

  it('should keep the general messages when filtering by professional', () => {
    criar({ profissionais, inicial: 10 });
    expect(textos()).toEqual(['Raquel Abati - contato janeiro', 'Vagner 04/12 não vem']);

    component.filtro.set('geral');
    fixture.detectChanges();
    expect(textos()).toEqual(['Raquel Abati - contato janeiro']);
  });

  it('should load the professionals itself when the host does not pass them', () => {
    criar();
    expect(profissionalSpy.listar).toHaveBeenCalledWith(0, 100, { ativo: true });
    expect(component.listaProfissionais().map(p => p.nome)).toEqual(['Claudia', 'Camila']);
  });

  it('should show delete only to the author or ADMIN', () => {
    criar({ profissionais });
    expect(botao('Excluir', itemDe('Gabi'))).toBeDefined();
    expect(botao('Excluir', itemDe('Raquel'))).toBeUndefined();

    authSpy.hasAnyRole.and.returnValue(true);
    fixture.componentRef.setInput('data', '2026-12-10');
    fixture.detectChanges();
    expect(botao('Excluir', itemDe('Raquel'))).toBeDefined();
  });

  it('should ask before deleting, then delete and reload', () => {
    criar({ profissionais });
    botao('Excluir', itemDe('Gabi'))!.click();
    fixture.detectChanges();
    expect(itemDe('Gabi').textContent).toContain('Excluir o recado?');
    expect(recadoSpy.excluir).not.toHaveBeenCalled();

    botao('Excluir', itemDe('Gabi'))!.click();
    fixture.detectChanges();
    expect(recadoSpy.excluir).toHaveBeenCalledWith(1);
    expect(recadoSpy.listar).toHaveBeenCalledTimes(2);
  });

  it('should resolve, show the resolved tab with who resolved, and reopen', () => {
    criar({ profissionais });
    botao('Resolver', itemDe('Raquel'))!.click();
    fixture.detectChanges();
    expect(recadoSpy.resolver).toHaveBeenCalledWith(2);

    botao('Resolvidos')!.click();
    fixture.detectChanges();
    expect(recadoSpy.listar).toHaveBeenCalledWith({ situacao: 'RESOLVIDO' });
    expect(textos()).toEqual(['Já resolvido']);
    expect(itemDe('Já resolvido').textContent).toContain('Resolvido por recepcao@x.com em 04/12 às 15:00');

    botao('Reabrir', itemDe('Já resolvido'))!.click();
    expect(recadoSpy.reabrir).toHaveBeenCalledWith(9);
  });

  it('should show the API refusal (409) and reload the list', () => {
    recadoSpy.resolver.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'Recado já resolvido por recepcao@x.com' } }))
    );
    criar({ profissionais });
    botao('Resolver', itemDe('Raquel'))!.click();
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Recado já resolvido');
    expect(recadoSpy.listar).toHaveBeenCalledTimes(2);
  });

  it('should create a message with recipient, patient (autocomplete) and reminder', fakeAsync(() => {
    criar({ profissionais });
    botao('Novo recado')!.click();
    fixture.detectChanges();
    component.texto.set('  Gabi retorna 09/12 ');
    component.destinatarioId.set(20);
    component.digitarPaciente('Ga');
    tick(300);
    fixture.detectChanges();
    expect(pacienteSpy.listar).toHaveBeenCalledWith(0, 6, { nome: 'Ga', ativo: true });
    botao('Gabi')!.click();
    component.lembrete.set('2026-12-09');
    fixture.detectChanges();

    botao('Adicionar recado')!.click();
    fixture.detectChanges();
    expect(recadoSpy.criar).toHaveBeenCalledWith({
      texto: 'Gabi retorna 09/12', profissionalId: 20, pacienteId: 7, dataLembrete: '2026-12-09'
    });
    expect(component.formularioAberto()).toBeFalse();
  }));

  it('should not search patients with less than two letters', fakeAsync(() => {
    criar({ profissionais });
    component.novo();
    component.digitarPaciente('G');
    tick(300);
    expect(pacienteSpy.listar).not.toHaveBeenCalled();
  }));

  it('should edit with the message data and PUT it', () => {
    criar({ profissionais });
    botao('Editar', itemDe('Gabi'))!.click();
    fixture.detectChanges();
    expect(component.texto()).toBe('Gabi retorna 09/12');
    expect(component.paciente()).toEqual({ id: 7, nome: 'Gabi' });

    component.paciente.set(null);
    botao('Salvar recado')!.click();
    expect(recadoSpy.atualizar).toHaveBeenCalledWith(1, {
      texto: 'Gabi retorna 09/12', profissionalId: 20, pacienteId: null, dataLembrete: '2026-12-09'
    });
  });

  it('should keep the form open with the API error', () => {
    recadoSpy.criar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 400, error: { detail: 'Dados inválidos' } })));
    criar({ profissionais });
    component.novo();
    component.texto.set('x');
    fixture.detectChanges();
    botao('Adicionar recado')!.click();
    fixture.detectChanges();
    expect(component.formularioAberto()).toBeTrue();
    expect(el().querySelector('.quadro__form [role="alert"]')?.textContent).toContain('Dados inválidos');
  });

  it('should not save a blank message', () => {
    criar({ profissionais });
    component.novo();
    component.texto.set('   ');
    fixture.detectChanges();
    expect(botao('Adicionar recado')!.disabled).toBeTrue();
    component.salvar();
    expect(recadoSpy.criar).not.toHaveBeenCalled();
  });

  it('should collapse and remember the choice', () => {
    criar({ profissionais });
    const toggle = el().querySelector('.quadro__toggle') as HTMLButtonElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el().querySelector('#quadroRecadosCorpo')).toBeNull();
    expect(localStorage.getItem(CHAVE_QUADRO_ABERTO)).toBe('false');
  });

  it('should show the load error without breaking the host', () => {
    recadoSpy.listar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    criar({ profissionais });
    expect(el().querySelector('[role="alert"]')).not.toBeNull();
    expect(textos()).toEqual([]);
  });
});
