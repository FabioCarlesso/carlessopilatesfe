import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ReconhecimentoVozFalso, comReconhecimentoVoz, semReconhecimentoVoz } from '../../../testing/reconhecimento-voz';
import { DitadoDirective } from './ditado.directive';

@Component({
  imports: [ReactiveFormsModule, DitadoDirective],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <label for="obs">Observações do fisioterapeuta</label>
    <textarea id="obs" appDitado [formControl]="obs"></textarea>

    <label for="queixa">Queixa principal *</label>
    <textarea id="queixa" appDitado [formControl]="queixa"></textarea>

    <label for="livre">Observações clínicas</label>
    <textarea id="livre" appDitado="Notas da análise" [value]="livre" (input)="aoDigitar($event)"></textarea>
  `
})
class HostComponent {
  obs = new FormControl<string | null>('Texto já escrito.');
  queixa = new FormControl<string | null>({ value: '', disabled: true });
  livre = '';

  aoDigitar(evento: Event): void {
    this.livre = (evento.target as HTMLTextAreaElement).value;
  }
}

describe('DitadoDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const el = () => fixture.nativeElement as HTMLElement;
  const botoes = () => Array.from(el().querySelectorAll<HTMLButtonElement>('app-ditado-botao button'));
  const botaoDe = (id: string) =>
    el().querySelector<HTMLButtonElement>(`#${id} + app-ditado-botao button`) as HTMLButtonElement;

  function criar(): void {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  }

  describe('com reconhecimento de voz', () => {
    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [HostComponent],
        providers: [comReconhecimentoVoz()]
      }).compileComponents();
      criar();
    });

    it('insere um botão "Ditar <campo>" logo depois de cada campo', () => {
      expect(botoes().length).toBe(3);
      expect(botaoDe('obs').getAttribute('aria-label')).toBe('Ditar Observações do fisioterapeuta');
      expect(botaoDe('obs').getAttribute('aria-pressed')).toBe('false');
    });

    it('usa o nome informado na diretiva e tira o asterisco de obrigatório do label', () => {
      expect(botaoDe('livre').getAttribute('aria-label')).toBe('Ditar Notas da análise');
      expect(botaoDe('queixa').getAttribute('aria-label')).toBe('Ditar Queixa principal');
    });

    it('acrescenta o texto ditado ao FormControl, sem substituir, e marca o campo como alterado', () => {
      botaoDe('obs').click();
      fixture.detectChanges();
      expect(botaoDe('obs').getAttribute('aria-pressed')).toBe('true');
      expect(el().textContent).toContain('Ouvindo');

      const rec = ReconhecimentoVozFalso.ultima();
      rec.falarParcial('paciente sem');
      fixture.detectChanges();
      expect(el().querySelector('.ditado__parcial')?.textContent).toContain('paciente sem');

      rec.falarFinal('paciente sem dor');
      fixture.detectChanges();
      expect(host.obs.value).toBe('Texto já escrito. Paciente sem dor');
      expect(host.obs.dirty).toBeTrue();
      expect(el().querySelector('.ditado__parcial')).toBeNull();
    });

    it('funciona com o handler (input) de um campo fora do Reactive Forms', () => {
      botaoDe('livre').click();
      ReconhecimentoVozFalso.ultima().falarFinal('ombro elevado à direita');
      expect(host.livre).toBe('Ombro elevado à direita');
    });

    it('tocar de novo para a escuta e anuncia o fim', () => {
      botaoDe('obs').click();
      fixture.detectChanges();
      botaoDe('obs').click();
      fixture.detectChanges();
      expect(ReconhecimentoVozFalso.ultima().parado).toBeTrue();
      expect(botaoDe('obs').getAttribute('aria-pressed')).toBe('false');
      expect(el().querySelector('[role="status"]')?.textContent).toContain('Ditado encerrado.');
    });

    it('anuncia o início da escuta na região de status', () => {
      botaoDe('obs').click();
      fixture.detectChanges();
      const status = el().querySelector('#obs + app-ditado-botao [role="status"]');
      expect(status?.getAttribute('aria-live')).toBe('polite');
      expect(status?.textContent).toContain('Ditando em Observações do fisioterapeuta');
    });

    it('um campo ditando por vez: começar em outro campo encerra o primeiro', () => {
      botaoDe('obs').click();
      const primeiro = ReconhecimentoVozFalso.ultima();
      botaoDe('livre').click();
      fixture.detectChanges();
      expect(primeiro.abortado).toBeTrue();
      expect(botaoDe('obs').getAttribute('aria-pressed')).toBe('false');
      expect(botaoDe('livre').getAttribute('aria-pressed')).toBe('true');
    });

    it('mostra a mensagem de permissão negada sem quebrar o formulário', () => {
      botaoDe('obs').click();
      const rec = ReconhecimentoVozFalso.ultima();
      rec.falhar('not-allowed');
      rec.terminar();
      fixture.detectChanges();
      expect(el().querySelector('.ditado__erro')?.textContent).toContain('Permissão do microfone negada');
      expect(el().querySelector('#obs + app-ditado-botao [role="status"]')?.textContent)
        .toContain('Permissão do microfone negada');
      expect(host.obs.value).toBe('Texto já escrito.');
      expect(botaoDe('obs').disabled).toBeFalse();
    });

    it('desabilita o botão de um campo desabilitado', () => {
      expect(botaoDe('queixa').disabled).toBeTrue();
      host.queixa.enable();
      fixture.detectChanges();
      expect(botaoDe('queixa').disabled).toBeFalse();
    });

    it('encerra a escuta quando o campo sai da tela', () => {
      botaoDe('obs').click();
      const rec = ReconhecimentoVozFalso.ultima();
      fixture.destroy();
      expect(rec.abortado).toBeTrue();
    });
  });

  describe('sem reconhecimento de voz', () => {
    beforeEach(async () => {
      await TestBed.configureTestingModule({
        imports: [HostComponent],
        providers: [semReconhecimentoVoz()]
      }).compileComponents();
      criar();
    });

    it('não insere o botão', () => {
      expect(el().querySelector('app-ditado-botao')).toBeNull();
    });
  });
});
