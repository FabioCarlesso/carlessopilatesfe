import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, input, signal } from '@angular/core';
import { DitadoService, OuvinteDitado } from '../../services/ditado.service';
import { acrescentarTranscricao, mensagemErroDitado } from '../../utils/ditado';

/**
 * Botão de microfone do ditado por voz (issue #314), criado pela diretiva
 * `appDitado` logo depois do `<textarea>`. Não é usado direto nos templates.
 *
 * O trecho confirmado é **acrescentado** ao fim do campo e chega ao formulário
 * pelo evento `input`, como se fosse digitado: o `FormControl` (ou o handler
 * `(input)` da tela) recebe o valor, fica `dirty` e revalida.
 *
 * Acessibilidade: o nome do botão é fixo ("Ditar <campo>") e o estado sai em
 * `aria-pressed`; início, fim e erro são anunciados numa região `status`
 * oculta. O texto parcial aparece na tela, mas fora da região viva, para o
 * leitor de tela não repetir cada palavra.
 *
 * `Eager` porque o botão acompanha o `disabled`/`readOnly` do campo, que muda
 * fora dos inputs dele (ex.: `control.enable()` no formulário da tela).
 */
@Component({
  selector: 'app-ditado-botao',
  templateUrl: './ditado-botao.component.html',
  styleUrl: './ditado-botao.component.scss',
  changeDetection: ChangeDetectionStrategy.Eager
})
export class DitadoBotaoComponent implements OnDestroy {
  private readonly ditado = inject(DitadoService);

  /** Campo que recebe o texto ditado. */
  readonly alvo = input.required<HTMLTextAreaElement>();
  /** Nome do campo no rótulo do botão; sem ele, usa o `<label>` do campo. */
  readonly rotulo = input<string | undefined>(undefined);

  readonly suportado = this.ditado.suportado;
  readonly ouvindo = computed(() => this.ditado.donoAtivo() === this);
  readonly parcial = signal('');
  readonly erro = signal<string | null>(null);
  readonly anuncio = signal('');

  private readonly ouvinte: OuvinteDitado = {
    aoParcial: texto => this.parcial.set(texto),
    aoFinal: texto => this.acrescentar(texto),
    aoErro: codigo => {
      const mensagem = mensagemErroDitado(codigo);
      if (!mensagem) return;
      this.erro.set(mensagem);
      this.anuncio.set(mensagem);
    },
    aoEncerrar: () => {
      this.parcial.set('');
      if (!this.erro()) this.anuncio.set('Ditado encerrado.');
    }
  };

  nomeCampo(): string {
    const informado = this.rotulo()?.trim();
    if (informado) return informado;
    const label = this.alvo().labels?.[0]?.textContent ?? '';
    return label.replace(/\s+/g, ' ').replace(/\s*\*\s*$/, '').trim() || 'campo';
  }

  desabilitado(): boolean {
    const alvo = this.alvo();
    return alvo.disabled || alvo.readOnly;
  }

  alternar(): void {
    if (this.ouvindo()) {
      this.ditado.parar(this);
      return;
    }
    if (this.desabilitado()) return;
    this.erro.set(null);
    this.parcial.set('');
    this.anuncio.set(`Ditando em ${this.nomeCampo()}. Fale agora.`);
    this.ditado.iniciar(this, this.ouvinte);
  }

  ngOnDestroy(): void {
    this.ditado.cancelar(this);
  }

  private acrescentar(trecho: string): void {
    const alvo = this.alvo();
    if (alvo.disabled || alvo.readOnly) return;
    const novo = acrescentarTranscricao(alvo.value, trecho);
    if (novo === alvo.value) return;
    alvo.value = novo;
    alvo.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
