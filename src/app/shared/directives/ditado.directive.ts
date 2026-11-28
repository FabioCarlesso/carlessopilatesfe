import { Directive, ElementRef, OnInit, ViewContainerRef, inject, input } from '@angular/core';
import { DitadoBotaoComponent } from '../components/ditado-botao/ditado-botao.component';
import { DitadoService } from '../services/ditado.service';

/**
 * Ditado por voz num campo de texto livre (issue #314):
 * `<textarea appDitado formControlName="observacoes">`.
 *
 * Insere o botão de microfone (`DitadoBotaoComponent`) logo depois do campo.
 * O nome do campo no rótulo do botão vem do `<label>` associado; passe
 * `appDitado="Nome"` só quando o label não servir. Em navegador sem Web Speech
 * API nada é inserido.
 *
 * Funciona com Reactive Forms, `ngModel` ou `(input)` manual, porque o texto
 * ditado chega ao campo pelo mesmo evento `input` da digitação.
 */
@Directive({
  selector: 'textarea[appDitado]'
})
export class DitadoDirective implements OnInit {
  private readonly host = inject<ElementRef<HTMLTextAreaElement>>(ElementRef);
  private readonly viewContainer = inject(ViewContainerRef);
  private readonly ditado = inject(DitadoService);

  /** Nome do campo para o rótulo do botão; vazio usa o `<label>` do campo. */
  readonly rotulo = input<string>('', { alias: 'appDitado' });

  ngOnInit(): void {
    if (!this.ditado.suportado) return;
    const botao = this.viewContainer.createComponent(DitadoBotaoComponent);
    botao.setInput('alvo', this.host.nativeElement);
    botao.setInput('rotulo', this.rotulo() || undefined);
  }
}
