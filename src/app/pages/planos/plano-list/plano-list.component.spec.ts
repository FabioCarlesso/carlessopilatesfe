import { ChangeDetectorRef, DestroyRef } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { isOnPush } from '../../../../testing/onpush';
import { PlanoListComponent } from './plano-list.component';
import { PlanoService } from '../../../core/services/plano.service';
import { PacienteService } from '../../../core/services/paciente.service';
import { PlanoResponseDTO } from '../../../core/models/plano';
import { PacienteResponseDTO } from '../../../core/models/paciente';
import { normalizarEspacos, provideLocalePtBr } from '../../../../testing/locale';
import { problemasNaTabela } from '../../../../testing/tabela';

const mockPlano: PlanoResponseDTO = {
  id: 1, pacienteId: 10, tipo: 'MENSAL', valor: 250,
  frequenciaSemanal: 'DUAS_VEZES', dataInicio: '2026-05-01',
  diasSemana: ['MONDAY', 'WEDNESDAY'], ativo: true, horario: null
};

const mockPaciente: PacienteResponseDTO = {
  version: 0,
  id: 10, nome: 'Ana Silva', email: 'ana@example.com', cpf: '123.456.789-00',
  telefone: '(11) 90000-0000', dataNascimento: '1990-01-01', endereco: null, ativo: true,
  cpfNaNota: false, tomadorId: null, tomadorNome: null, tomadorCpfCnpj: null
};

describe('PlanoListComponent', () => {
  let component: PlanoListComponent;
  let fixture: ComponentFixture<PlanoListComponent>;
  let serviceSpy: jasmine.SpyObj<PlanoService>;
  let pacienteServiceSpy: jasmine.SpyObj<PacienteService>;

  beforeEach(async () => {
    serviceSpy = jasmine.createSpyObj('PlanoService', ['listar', 'inativar']);
    serviceSpy.listar.and.returnValue(of([mockPlano]));
    pacienteServiceSpy = jasmine.createSpyObj('PacienteService', ['buscar']);
    pacienteServiceSpy.buscar.and.returnValue(of(mockPaciente));

    await TestBed.configureTestingModule({
      imports: [PlanoListComponent, RouterTestingModule],
      providers: [
        provideLocalePtBr(),
        { provide: PlanoService, useValue: serviceSpy },
        { provide: PacienteService, useValue: pacienteServiceSpy },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => '10' } } } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(PlanoListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => expect(component).toBeTruthy());

  it('should use OnPush change detection strategy', () => {
    expect(isOnPush(PlanoListComponent)).toBeTrue();
  });

  it('should mark for check after loading the list', () => {
    const cdr = (component as unknown as { cdr: { markForCheck: () => void } }).cdr;
    const markForCheckSpy = spyOn(cdr, 'markForCheck');
    component.carregar();
    expect(markForCheckSpy).toHaveBeenCalled();
  });

  it('should track table rows by id', () => {
    expect(component.trackByPlano(0, mockPlano)).toBe(mockPlano.id);
  });

  it('should render the value in Brazilian currency format', () => {
    const celulas = Array.from(fixture.nativeElement.querySelectorAll('table.table tbody tr td') as NodeListOf<HTMLElement>)
      .map(td => normalizarEspacos(td.textContent).trim());
    expect(celulas).toContain('R$ 250,00');
    expect(celulas).toContain('01/05/2026');
  });

  it('should wrap the table in a scroll container to keep overflow inside the card', () => {
    const table: HTMLTableElement = fixture.nativeElement.querySelector('table.table');
    expect(table).toBeTruthy();
    expect(table.parentElement?.classList.contains('table-wrap')).toBeTrue();
  });

  it('should keep the row actions inside the table cell (issue #327)', () => {
    expect(fixture.nativeElement.querySelectorAll('tbody .acoes').length).toBeGreaterThan(0);
    expect(problemasNaTabela(fixture.nativeElement)).toEqual([]);
  });

  it('should load planos on init', () => {
    expect(serviceSpy.listar).toHaveBeenCalledWith(10);
    expect(component.planos).toEqual([mockPlano]);
    expect(component.loading).toBeFalse();
  });

  it('should show the paciente name as subtitle in the header', () => {
    expect(pacienteServiceSpy.buscar).toHaveBeenCalledWith(10);
    expect(component.pacienteNome).toBe('Ana Silva');
    const subtitle: HTMLElement = fixture.nativeElement.querySelector('.page-header .page-subtitle');
    expect(subtitle).toBeTruthy();
    expect(subtitle.textContent?.trim()).toBe('Ana Silva');
  });

  it('should keep the generic title when the paciente name fails to load', () => {
    pacienteServiceSpy.buscar.and.returnValue(throwError(() => new Error('fail')));
    component.pacienteNome = null;
    component.ngOnInit();
    fixture.detectChanges();
    expect(component.pacienteNome).toBeNull();
    expect(component.erro).toBeNull();
    expect(component.planos).toEqual([mockPlano]);
    expect(fixture.nativeElement.querySelector('.page-subtitle')).toBeNull();
  });

  it('should set erro when listar fails', () => {
    serviceSpy.listar.and.returnValue(throwError(() => new Error('fail')));
    component.carregar();
    expect(component.erro).toBe('Erro ao carregar planos.');
  });

  it('should set confirmarInativarId when confirmarInativar is called', () => {
    component.confirmarInativar(1);
    expect(component.confirmarInativarId).toBe(1);
  });

  it('should clear confirmarInativarId when cancelarInativar is called', () => {
    component.confirmarInativarId = 1;
    component.cancelarInativar();
    expect(component.confirmarInativarId).toBeNull();
  });

  it('should call inativar service and reload on success', () => {
    serviceSpy.inativar.and.returnValue(of(undefined));
    component.confirmarInativarId = 1;
    component.inativar();
    expect(serviceSpy.inativar).toHaveBeenCalledWith(1);
    expect(component.confirmarInativarId).toBeNull();
    expect(serviceSpy.listar).toHaveBeenCalledTimes(2);
  });

  it('should show sucesso with role status after inativar and clear it after timeout', fakeAsync(() => {
    serviceSpy.inativar.and.returnValue(of(undefined));
    component.confirmarInativarId = 1;
    component.inativar();
    expect(component.sucesso).toBe('Plano inativado com sucesso.');
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('.alert-success');
    expect(alert).toBeTruthy();
    expect(alert.getAttribute('role')).toBe('status');
    tick(4000);
    expect(component.sucesso).toBeNull();
  }));

  it('should set erro when inativar fails', () => {
    serviceSpy.inativar.and.returnValue(throwError(() => new Error('fail')));
    component.confirmarInativarId = 1;
    component.inativar();
    expect(component.erro).toBe('Erro ao inativar plano.');
  });

  it('should show the class time of each plan, or say it has none (issue #266)', () => {
    serviceSpy.listar.and.returnValue(of([
      { ...mockPlano, id: 1, horario: '08:00:00' },
      { ...mockPlano, id: 2, horario: null }
    ]));
    component.carregar();
    fixture.detectChanges();

    const cabecalhos = Array.from(fixture.nativeElement.querySelectorAll('thead th') as NodeListOf<HTMLElement>)
      .map(th => th.textContent!.trim());
    const indice = cabecalhos.indexOf('Horário');
    const celulas = Array.from(fixture.nativeElement.querySelectorAll('tbody tr') as NodeListOf<HTMLTableRowElement>)
      .map(tr => tr.cells[indice].textContent!.trim());
    expect(indice).toBeGreaterThan(-1);
    expect(celulas).toEqual(['08:00', 'Sem horário']);
  });

  it('diasFormatados should join day labels', () => {
    const result = component.diasFormatados(mockPlano);
    expect(result).toBe('Segunda, Quarta');
  });

  it('should not load planos when pacienteId route param is invalid', () => {
    const invalidServiceSpy = jasmine.createSpyObj('PlanoService', ['listar', 'inativar']);
    const invalidPacienteServiceSpy = jasmine.createSpyObj('PacienteService', ['buscar']);
    const invalidRoute = { snapshot: { paramMap: convertToParamMap({ pacienteId: 'abc' }) } } as ActivatedRoute;
    const invalidComponent = new PlanoListComponent(invalidServiceSpy, invalidPacienteServiceSpy, invalidRoute, { markForCheck: () => {} } as ChangeDetectorRef, { onDestroy: () => () => {} } as unknown as DestroyRef);

    invalidComponent.ngOnInit();

    expect(invalidComponent.erro).toBe('Identificador inválido.');
    expect(invalidServiceSpy.listar).not.toHaveBeenCalled();
    expect(invalidPacienteServiceSpy.buscar).not.toHaveBeenCalled();
  });

  it('should not fire a second inativar request while the action is in progress', () => {
    const pending = new Subject<void>();
    serviceSpy.inativar.and.returnValue(pending.asObservable());

    component.confirmarInativarId = 1;
    component.inativar();
    component.inativar();

    expect(serviceSpy.inativar).toHaveBeenCalledTimes(1);
    expect(component.acaoEmAndamento).toBeTrue();

    pending.next();
    pending.complete();

    expect(component.acaoEmAndamento).toBeFalse();
    expect(component.confirmarInativarId).toBeNull();
  });


  it('should offer the create CTA in the empty state (issue #146)', async () => {
    serviceSpy.listar.and.returnValue(of([]));
    component.carregar();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.empty-state__mensagem')?.textContent?.trim()).toBe('Nenhum plano cadastrado.');
    const cta = el.querySelector('.empty-state__acoes a');
    expect(cta?.textContent?.trim()).toBe('Novo Plano');
    expect(cta?.getAttribute('href')).toBe('/planos/novo/10');
  });
});
