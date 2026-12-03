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
import { merge } from 'rxjs';
import { PagamentoPacoteRequestDTO, PagamentoResponseDTO, PlanoResponseDTO } from '../../../core/models/plano';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { PlanoService } from '../../../core/services/plano.service';
import { LocalDatePipe } from '../../pipes/local-date.pipe';
import { extrairMensagemErro } from '../../utils/api-error';
import {
  PERCENTUAL_RESERVA_ESTIMADO,
  contarReservadas,
  fimDoPacote,
  sessoesValidas,
  tamanhoDoPacote,
  valorDaReservada,
  valorPorSessao,
  valorProporcional,
  valorSugerido
} from '../../utils/cobranca-proporcional';
import { ehDataIsoValida } from '../../utils/renovacao-plano';
import { focarPrimeiroInvalido } from '../../utils/form-focus';
import { ConfirmarDialogComponent } from '../confirmar-dialog/confirmar-dialog.component';

/**
 * "Ajustar sessões" de uma cobrança ainda não paga (issue #320,
 * `PATCH /api/pagamentos/{id}/pacote`, carlessopilatesapi#262): o mês em que o
 * paciente faz menos sessões que o pacote do plano, e, com a reserva de horário
 * (issue #321, carlessopilatesapi#263), o período de ausência.
 *
 * O `PATCH` é substituição completa: sem as datas de ausência, a cobrança fica
 * sem reserva. Por isso o diálogo abre com a reserva que a cobrança já tem e
 * sempre a reenvia — desmarcar "Reservar horários" é o único jeito de tirá-la.
 *
 * O valor acompanha a sugestão enquanto a recepção não o editar; depois de
 * editado, mudar sessões ou ausência não o sobrescreve — a sugestão aparece ao
 * lado, com um botão para aplicá-la. As recusas da API (`400`, `409` cobrança já
 * paga, `422` não é a mais recente do plano ou ausência sem aula do pacote)
 * ficam no próprio diálogo, que continua aberto.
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
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    comReserva: [false],
    reservaInicio: ['' as string | null],
    reservaFim: ['' as string | null]
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  readonly pacoteDoPlano = computed(() => {
    const plano = this.plano();
    return plano ? tamanhoDoPacote(plano) : null;
  });

  /**
   * Percentual da reserva: o gravado na cobrança, que é o que a API usa; sem
   * reserva gravada, a estimativa (a configuração não é exposta pela API).
   */
  readonly percentual = computed(() => this.pagamento().percentualReserva ?? PERCENTUAL_RESERVA_ESTIMADO);
  readonly percentualEstimado = computed(() => typeof this.pagamento().percentualReserva !== 'number');

  private readonly sessoesValidasAgora = computed(() => {
    const pacote = this.pacoteDoPlano();
    const sessoes = this.valores().sessoes;
    return pacote !== null && sessoesValidas(sessoes, pacote) ? sessoes : null;
  });

  /** Ausência marcada, com as duas datas válidas e na ordem certa. */
  private readonly periodoDeAusencia = computed(() => {
    const { comReserva, reservaInicio, reservaFim } = this.valores();
    if (!comReserva || !ehDataIsoValida(reservaInicio) || !ehDataIsoValida(reservaFim)) return null;
    return reservaFim >= reservaInicio ? { inicio: reservaInicio, fim: reservaFim } : null;
  });

  readonly reservaIncompleta = computed(() => {
    const { comReserva, reservaInicio, reservaFim } = this.valores();
    return !!comReserva && (!ehDataIsoValida(reservaInicio) || !ehDataIsoValida(reservaFim));
  });

  readonly reservaInvertida = computed(() => {
    const { comReserva, reservaInicio, reservaFim } = this.valores();
    return !!comReserva && ehDataIsoValida(reservaInicio) && ehDataIsoValida(reservaFim) && reservaFim < reservaInicio;
  });

  /** Aulas do pacote que caem na ausência: as que nascem reservadas. */
  readonly reservadas = computed(() => {
    const plano = this.plano();
    const sessoes = this.sessoesValidasAgora();
    const periodo = this.periodoDeAusencia();
    if (!plano || sessoes === null || !periodo) return 0;
    return contarReservadas(plano, this.pagamento().periodoInicio, sessoes, periodo.inicio, periodo.fim);
  });

  /** A API recusa (`422`) a ausência que não contém nenhuma aula do pacote. */
  readonly reservaSemAula = computed(
    () => this.periodoDeAusencia() !== null && this.sessoesValidasAgora() !== null && this.reservadas() === 0
  );

  readonly sugestao = computed(() => {
    const plano = this.plano();
    const pacote = this.pacoteDoPlano();
    const sessoes = this.sessoesValidasAgora();
    if (!plano || !pacote || sessoes === null) return null;
    const reservadas = this.reservadas();
    return valorSugerido(plano.valor, pacote, sessoes - reservadas, reservadas, this.percentual());
  });

  /** "5 aulas × R$ 50 + 3 reservadas × R$ 35" no lugar do valor por sessão médio, que nada diz com reserva. */
  readonly detalhamento = computed(() => {
    const plano = this.plano();
    const pacote = this.pacoteDoPlano();
    const sessoes = this.sessoesValidasAgora();
    const reservadas = this.reservadas();
    if (!plano || !pacote || sessoes === null || reservadas === 0) return null;
    return {
      normais: sessoes - reservadas,
      reservadas,
      valorNormal: valorProporcional(plano.valor, 1, pacote),
      valorReservada: valorDaReservada(plano.valor, pacote, this.percentual())
    };
  });

  readonly porSessao = computed(() => valorPorSessao(this.valores().valor, this.valores().sessoes));

  readonly fimPrevisto = computed(() => {
    const plano = this.plano();
    const sessoes = this.sessoesValidasAgora();
    if (!plano || sessoes === null) return null;
    return fimDoPacote(plano, this.pagamento().periodoInicio, sessoes);
  });

  /** Com o pacote cheio e sem reserva, a API exige no mínimo o valor do plano. */
  readonly abaixoDoPlano = computed(() => {
    const plano = this.plano();
    const { valor } = this.valores();
    return (
      !!plano &&
      this.sessoesValidasAgora() === this.pacoteDoPlano() &&
      this.reservadas() === 0 &&
      !this.valores().comReserva &&
      typeof valor === 'number' &&
      valor < plano.valor
    );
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
    const { sessoes, comReserva, reservaInicio, reservaFim } = this.form.controls;
    merge(sessoes.valueChanges, comReserva.valueChanges, reservaInicio.valueChanges, reservaFim.valueChanges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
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
          // A reserva que a cobrança já tem vem preenchida: é ela que o `PATCH` reenvia.
          this.form.setValue(
            {
              sessoes,
              valor: pagamento.valor,
              comReserva: !!pagamento.reservaInicio,
              reservaInicio: pagamento.reservaInicio ?? '',
              reservaFim: pagamento.reservaFim ?? ''
            },
            { emitEvent: false }
          );
          // O valor atual só conta como "editado" se não for a própria sugestão para as sessões e a reserva atuais.
          const reservadas = pagamento.reservaInicio
            ? contarReservadas(plano, pagamento.periodoInicio, sessoes, pagamento.reservaInicio, pagamento.reservaFim)
            : 0;
          const sugerido = valorSugerido(plano.valor, pacote, sessoes - reservadas, reservadas, this.percentual());
          this.valorEditado.set(pagamento.valor !== sugerido);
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
    // Lê os campos, e não o sinal do formulário: o `valueChanges` de um campo dispara antes do grupo atualizar o sinal.
    const plano = this.plano();
    const pacote = this.pacoteDoPlano();
    const { sessoes, comReserva, reservaInicio, reservaFim } = this.form.getRawValue();
    if (!plano || !pacote || !sessoesValidas(sessoes, pacote)) return;
    const reservadas = comReserva ? contarReservadas(plano, this.pagamento().periodoInicio, sessoes, reservaInicio, reservaFim) : 0;
    const sugestao = valorSugerido(plano.valor, pacote, sessoes - reservadas, reservadas, this.percentual());
    this.form.controls.valor.setValue(sugestao, { emitEvent: false });
    this.form.updateValueAndValidity();
    this.valorEditado.set(false);
  }

  confirmar(): void {
    if (this.processando() || this.carregando() || !this.plano()) return;
    if (
      this.form.invalid ||
      this.sessoesForaDaFaixa() ||
      this.abaixoDoPlano() ||
      this.reservaIncompleta() ||
      this.reservaInvertida()
    ) {
      this.form.markAllAsTouched();
      focarPrimeiroInvalido(this.form, this.host);
      return;
    }
    const { sessoes, valor, comReserva, reservaInicio, reservaFim } = this.form.getRawValue();
    const corpo: PagamentoPacoteRequestDTO = {
      aulasPacote: sessoes as number,
      // Substituição completa: a reserva vai sempre, e `null` a remove.
      reservaInicio: comReserva ? reservaInicio : null,
      reservaFim: comReserva ? reservaFim : null
    };
    // Com reserva nova e o valor sugerido intocado, o percentual da tela é só estimativa: a API calcula o valor com o
    // percentual configurado. Nos demais casos o valor é exato e vai no corpo.
    if (!(comReserva && this.percentualEstimado() && !this.valorEditado())) corpo.valor = valor as number;
    this.processando.set(true);
    this.erro.set(null);
    this.pagamentoService
      .ajustarPacote(this.pagamento().id, corpo)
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
