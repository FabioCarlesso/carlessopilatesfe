import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { CampoFiscal } from '../../utils/campos-fiscais';
import { CamposFiscaisComponent } from './campos-fiscais.component';

describe('CamposFiscaisComponent', () => {
  const campos: CampoFiscal[] = [
    { nome: 'doc', rotulo: 'Documento', tipo: 'cpfCnpj', max: 14, dica: 'Só números.' },
    { nome: 'nota', rotulo: 'Nome', tipo: 'texto' }
  ];
  let fixture: ComponentFixture<CamposFiscaisComponent>;
  let el: HTMLElement;
  let form: FormGroup;

  beforeEach(() => {
    form = new FormGroup({ doc: new FormControl('529.982.247-25'), nota: new FormControl('') });
    fixture = TestBed.createComponent(CamposFiscaisComponent);
    fixture.componentRef.setInput('campos', campos);
    fixture.componentRef.setInput('form', form);
    fixture.componentRef.setInput('copiavel', true);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  const botao = (i: number): HTMLButtonElement => el.querySelectorAll('button')[i];

  it('should label every control and disable the copy of a blank one', () => {
    campos.forEach(c => expect(el.querySelector(`label[for="${c.nome}"]`)?.textContent).toContain(c.rotulo));
    expect(botao(0).getAttribute('aria-label')).toBe('Copiar Documento');
    expect(botao(0).disabled).toBeFalse();
    expect(botao(1).disabled).toBeTrue();
  });

  it('should copy the clean value and announce it', async () => {
    const escrever = spyOn(navigator.clipboard, 'writeText').and.resolveTo();
    await fixture.componentInstance.copiar(campos[0]);
    fixture.detectChanges();

    expect(escrever).toHaveBeenCalledOnceWith('52998224725');
    expect(botao(0).textContent).toContain('Copiado');
    expect(el.querySelector('[role="status"]')?.textContent).toBe('Documento: copiado.');
  });

  it('should show a message when the browser refuses to copy', async () => {
    spyOn(navigator.clipboard, 'writeText').and.rejectWith(new Error('negado'));
    await fixture.componentInstance.copiar(campos[0]);
    fixture.detectChanges();

    const status = el.querySelector('[role="status"]')!;
    expect(status.textContent).toContain('Não foi possível copiar');
    expect(status.classList).not.toContain('anuncio');
  });

  it('should highlight a problem and only call it an error after an attempt', () => {
    fixture.componentRef.setInput('problemas', { doc: 'CPF inválido' });
    fixture.detectChanges();
    const input = el.querySelector<HTMLInputElement>('#doc')!;
    expect(el.querySelector('.campo--pendente #doc')).not.toBeNull();
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBe('doc-dica doc-problema');

    fixture.componentRef.setInput('comoErro', true);
    fixture.detectChanges();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.classList).toContain('is-invalid');
  });

  it('should format on blur and become text in read mode', () => {
    form.get('doc')?.setValue('11222333000181');
    el.querySelector('#doc')!.dispatchEvent(new Event('blur'));
    expect(form.get('doc')?.value).toBe('11.222.333/0001-81');

    fixture.componentRef.setInput('leitura', true);
    fixture.detectChanges();
    expect(el.querySelector('input')).toBeNull();
    expect(el.textContent).toContain('11.222.333/0001-81');
  });
});
