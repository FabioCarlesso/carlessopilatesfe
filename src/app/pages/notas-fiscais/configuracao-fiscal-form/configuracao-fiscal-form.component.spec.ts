import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { CONFIGURACAO_FISCAL } from '../../../../testing/nota-fiscal';
import { ConfiguracaoFiscalDTO } from '../../../core/models/configuracao-fiscal';
import { AuthService } from '../../../core/services/auth.service';
import { ConfiguracaoFiscalService } from '../../../core/services/configuracao-fiscal.service';
import { ConfiguracaoFiscalFormComponent } from './configuracao-fiscal-form.component';

describe('ConfiguracaoFiscalFormComponent', () => {
  let fixture: ComponentFixture<ConfiguracaoFiscalFormComponent>;
  let component: ConfiguracaoFiscalFormComponent;
  let service: jasmine.SpyObj<ConfiguracaoFiscalService>;
  let el: HTMLElement;

  function abrir(configuracao: ConfiguracaoFiscalDTO | null, admin = true): void {
    service = jasmine.createSpyObj('ConfiguracaoFiscalService', { buscar: of(configuracao), salvar: of(CONFIGURACAO_FISCAL) });
    TestBed.configureTestingModule({
      imports: [ConfiguracaoFiscalFormComponent],
      providers: [
        provideRouter([]),
        { provide: ConfiguracaoFiscalService, useValue: service },
        { provide: AuthService, useValue: { hasAnyRole: () => admin } }
      ]
    });
    fixture = TestBed.createComponent(ConfiguracaoFiscalFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    el = fixture.nativeElement;
    document.body.appendChild(el);
  }

  afterEach(() => el.remove());

  it('should send back the whole configuration with its version', () => {
    abrir(CONFIGURACAO_FISCAL);
    component.salvar();
    expect(service.salvar).toHaveBeenCalledOnceWith(CONFIGURACAO_FISCAL);
    expect(component.sucesso).toBe('Configuração fiscal salva.');
  });

  it('should start the first registration without a version and point every missing field', () => {
    abrir(null);
    component.salvar();
    expect(service.salvar).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('cnpj');
    expect(el.querySelector('label[for="cnpj"]')?.textContent).toBe('CNPJ *');
    expect(Object.keys(component.problemas)).toContain('cnpj');
    expect(component.problemas['modeloDescricaoServico']).toBeUndefined();

    const { version: _, ...campos } = CONFIGURACAO_FISCAL;
    component.form.patchValue(campos);
    component.salvar();
    expect(service.salvar.calls.mostRecent().args[0].version).toBeNull();
  });

  it('should accept codes with dots and reject the wrong length', () => {
    abrir(CONFIGURACAO_FISCAL);
    component.form.patchValue({ codigoTributacaoNacional: '00.00.01', codigoNbs: '123' });
    component.salvar();
    expect(component.problemas).toEqual({ codigoNbs: 'deve ter 9 dígitos' });
  });

  it('should show the errors of the API in the fields', () => {
    abrir(CONFIGURACAO_FISCAL);
    service.salvar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400, error: { detail: 'Dados inválidos', campos: [{ campo: 'cnpj', mensagem: 'CNPJ inválido' }] }
    })));
    component.salvar();
    expect(component.problemas).toEqual({ cnpj: 'CNPJ inválido' });
    expect(component.salvando).toBeFalse();
  });

  it('should be read-only for the financeiro', () => {
    abrir(CONFIGURACAO_FISCAL, false);
    expect(el.querySelector('input')).toBeNull();
    expect(el.querySelector('button')).toBeNull();
    expect(el.textContent).toContain('11.222.333/0001-81');
  });

  it('should tell the financeiro when nothing was registered', () => {
    abrir(null, false);
    expect(el.textContent).toContain('Peça a um administrador');
    expect(el.querySelector('app-campos-fiscais')).toBeNull();
  });
});
