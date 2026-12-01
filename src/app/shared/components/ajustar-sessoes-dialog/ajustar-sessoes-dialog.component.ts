import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal
} from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { PagamentoResponseDTO, PlanoResponseDTO } from '../../../core/models/plano';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { PlanoService } from '../../../core/services/plano.service';
import { LocalDatePipe } from '../../pipes/local-date.pipe';
import { extrairMensagemErro } from '../../utils/api-error';
import {
  fimDoPacote,
  sessoesValidas,
  tamanhoDoPacote,
  valorPorSessao,
  valorProporcional
} from '../../utils/cobranca-proporcional';
import { focarPrimeiroInvalido } from '../../utils/form-focus';
import { ConfirmarDialogComponent } from '../confirmar-dialog/confirmar-dialog.component';

/**
 * "Ajustar sessões" de uma cobrança ainda não paga (issue #320,
 * `PATCH /api/pagamentos/{id}/pacote`, carlessopilatesapi#262): o mês em que o
 * paciente faz menos sessões que o pacote do plano.
 *
 * O valor acompanha a sugestão proporcional enquanto a recepção não o editar;
 * depois de editado, mudar as sessões não o sobrescreve — a sugestão aparece ao
 * lado, com um botão para aplicá-la. As recusas da API (`409` cobrança já paga,
 * `422` não é a mais recente do plano) ficam no próprio diálogo, que continua
 * aberto.
 */
@Component({
  selector: 'app-ajustar-sessoes-dialog',
  imports: [ReactiveFormsModule, CurrencyPipe, LocalDatePipe, ConfirmarDialogComponent],
  templateUrl: './ajustar-sessoes-dialog.component.html',
  styleUrl: './ajustar-sessoes-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AjustarSessoesDialogComponent implements OnInit {
  private readonly pagamentoService = inject(PagamentoService);
  private readonly planoService = inject(PlanoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly pagamento = input.required<PagamentoResponseDTO>();
  readonly ajustado = output<PagamentoResponseDTO>();
  readonly cancelar = output<void>();

  readonly carregando = signal(true);
  readonly processando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly plano = signal<PlanoResponseDTO | null>(null);
  /** A recepção digitou um valor próprio: a sugestão deixa de ser aplicada sozinha. */
  readonly valorEditado = signal(false);

  readonly form = inject(FormBuilder).group({
    sessoes: [null as number | null, [Validators.required]],
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]]
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  readonly pacoteDoPlano = computed(() => {
    const plano = this.plano();
    return plano ? tamanhoDoPacote(plano) : null;
  });

  readonly sugestao = computed(() => {
    const plano = this.plano();
    const pacote = this.pacoteDoPlano();
    const sessoes = this.valores().sessoes;
    if (!plano || !pacote || !sessoesValidas(sessoes, pacote)) return null;
    return valorProporcional(plano.valor, sessoes, pacote);
  });

  readonly porSessao = computed(() => valorPorSessao(this.valores().valor, this.valores().sessoes));

  readonly fimPrevisto = computed(() => {
    const plano = this.plano();
    const pacote = this.pacoteDoPlano();
    const sessoes = this.valores().sessoes;
    if (!plano || !pacote || !sessoesValidas(sessoes, pacote)) return null;
    return fimDoPacote(plano, this.pagamento().periodoInicio, sessoes);
  });

  /** Com o pacote cheio, a API exige no mínimo o valor do plano. */
  readonly abaixoDoPlano = computed(() => {
    const plano = this.plano();
    const { sessoes, valor } = this.valores();
    return !!plano && sessoes === this.pacoteDoPlano() && typeof valor === 'number' && valor < plano.valor;
  });

  readonly sessoesForaDaFaixa = computed(() => {
    const pacote = this.pacoteDoPlano();
    const sessoes = this.valores().sessoes;
    return pacote !== null && sessoes !== null && !sessoesValidas(sessoes, pacote);
  });

  /** A sugestão difere do valor digitado: mostra a dica com o botão de aplicar. */
  readonly sugestaoPendente = computed(() => {
    const sugestao = this.sugestao();
    return this.valorEditado() && sugestao !== null && sugestao !== this.valores().valor;
  });

  ngOnInit(): void {
    const pagamento = this.pagamento();
    this.form.controls.valor.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Só a digitação chega aqui: a sugestão é aplicada com `emitEvent: false`.
      this.valorEditado.set(true);
    });
    this.form.controls.sessoes.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!this.valorEditado()) this.aplicarSugestao();
    });

    this.planoService
      .listar(pagamento.pacienteId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: planos => {
          const plano = planos.find(p => p.id === pagamento.planoId) ?? null;
          this.plano.set(plano);
          this.carregando.set(false);
          if (!plano) {
            this.erro.set('Não foi possível encontrar o plano desta cobrança.');
            return;
          }
          const pacote = tamanhoDoPacote(plano);
          const sessoes = pagamento.aulasPacote ?? pacote;
          this.form.controls.sessoes.addValidators([Validators.min(1), Validators.max(pacote)]);
          this.form.setValue({ sessoes, valor: pagamento.valor }, { emitEvent: false });
          // O valor atual só conta como "editado" se não for a própria sugestão para as sessões atuais.
          this.valorEditado.set(pagamento.valor !== valorProporcional(plano.valor, sessoes, pacote));
          this.form.updateValueAndValidity();
          // O diálogo abre com "Salvar" desabilitado (plano carregando) e o foco cai em "Cancelar":
          // carregado o plano, o foco vai para o campo que a recepção veio alterar.
          setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('#ajusteSessoes')?.focus());
        },
        error: () => {
          this.carregando.set(false);
          this.erro.set('Erro ao carregar o plano da cobrança.');
        }
      });
  }

  aplicarSugestao(): void {
    // Lê o campo, e não o sinal do formulário: o `valueChanges` das sessões dispara antes do grupo atualizar o sinal.
    const plano = this.plano();
    const pacote = this.pacoteDoPlano();
    const sessoes = this.form.controls.sessoes.value;
    if (!plano || !pacote || !sessoesValidas(sessoes, pacote)) return;
    const sugestao = valorProporcional(plano.valor, sessoes, pacote);
    this.form.controls.valor.setValue(sugestao, { emitEvent: false });
    this.form.updateValueAndValidity();
    this.valorEditado.set(false);
  }

  confirmar(): void {
    if (this.processando() || this.carregando() || !this.plano()) return;
    if (this.form.invalid || this.sessoesForaDaFaixa() || this.abaixoDoPlano()) {
      this.form.markAllAsTouched();
      focarPrimeiroInvalido(this.form, this.host);
      return;
    }
    const { sessoes, valor } = this.form.getRawValue();
    this.processando.set(true);
    this.erro.set(null);
    this.pagamentoService
      .ajustarPacote(this.pagamento().id, { aulasPacote: sessoes as number, valor: valor as number })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: pagamento => {
          this.processando.set(false);
          this.ajustado.emit(pagamento);
        },
        error: (err: unknown) => {
          this.processando.set(false);
          this.erro.set(extrairMensagemErro(err, 'Erro ao ajustar as sessões da cobrança.'));
        }
      });
  }

  fechar(): void {
    if (this.processando()) return;
    this.cancelar.emit();
  }
}
