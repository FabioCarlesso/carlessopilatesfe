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
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import {
  AulaResponseDTO,
  CORRECAO_MOTIVO_MAX,
  PagamentoCorrecaoDTO,
  PagamentoCorrecaoRequestDTO,
  PagamentoResponseDTO
} from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { LocalDatePipe } from '../../pipes/local-date.pipe';
import { extrairMensagemErro } from '../../utils/api-error';
import { hojeIso } from '../../utils/calendario';
import { aulasARemover, impedimentoDeRemocao } from '../../utils/correcao-pagamento';
import { focarPrimeiroInvalido } from '../../utils/form-focus';
import { formatarDataHora } from '../../utils/inadimplencia';
import { ConfirmarDialogComponent } from '../confirmar-dialog/confirmar-dialog.component';

/** `Validators.required` aceita "   "; a API, não. */
function naoEmBranco(control: AbstractControl): ValidationErrors | null {
  const valor = control.value;
  return typeof valor === 'string' && valor.length > 0 && valor.trim().length === 0 ? { emBranco: true } : null;
}

/** Aula que a redução apaga, com o motivo pelo qual a API a recusaria (`null` se pode sair). */
export interface AulaRemovida {
  aula: AulaResponseDTO;
  impedimento: string | null;
}

/**
 * "Corrigir" um pagamento já `PAGO` (issue #322, `PATCH /api/pagamentos/{id}/correcao`,
 * carlessopilatesapi#267, só `ADMIN`): valor e, opcionalmente, redução do pacote,
 * com motivo obrigatório. Quem abre confere o papel e o status.
 *
 * Em dois passos: no primeiro o `ADMIN` edita e vê a prévia das aulas que saem
 * (as últimas datas do pagamento, de `GET /aulas/pagamento/{id}`); no segundo
 * confere o resumo antes → depois e confirma. As recusas da API (`409` aula que
 * não pode sair, `422` não pago ou fora da cobrança mais recente do plano)
 * voltam ao primeiro passo com a mensagem, sem fechar o diálogo.
 *
 * O histórico (`GET /pagamentos/{id}/correcoes`) aparece abaixo do formulário
 * quando o pagamento já foi corrigido.
 */
@Component({
  selector: 'app-corrigir-pagamento-dialog',
  imports: [ReactiveFormsModule, CurrencyPipe, LocalDatePipe, ConfirmarDialogComponent],
  templateUrl: './corrigir-pagamento-dialog.component.html',
  styleUrl: './corrigir-pagamento-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CorrigirPagamentoDialogComponent implements OnInit {
  private readonly pagamentoService = inject(PagamentoService);
  private readonly aulaService = inject(AulaService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly pagamento = input.required<PagamentoResponseDTO>();
  readonly corrigido = output<PagamentoResponseDTO>();
  readonly cancelar = output<void>();

  readonly motivoMax = CORRECAO_MOTIVO_MAX;
  /** Fixado na abertura: decide se uma aula reservada já passou. */
  private readonly hoje = hojeIso();

  /** `edicao` (formulário e prévia) ou `confirmacao` (resumo antes → depois). */
  readonly passo = signal<'edicao' | 'confirmacao'>('edicao');
  readonly processando = signal(false);
  readonly erro = signal<string | null>(null);

  readonly aulas = signal<AulaResponseDTO[] | null>(null);
  readonly carregandoAulas = signal(true);
  readonly erroAulas = signal<string | null>(null);

  readonly correcoes = signal<PagamentoCorrecaoDTO[]>([]);
  readonly carregandoCorrecoes = signal(false);
  readonly erroCorrecoes = signal<string | null>(null);

  readonly form = inject(FormBuilder).group({
    valor: [null as number | null, [Validators.required, Validators.min(0.01)]],
    aulasPacote: [null as number | null],
    motivo: ['', [Validators.required, naoEmBranco, Validators.maxLength(CORRECAO_MOTIVO_MAX)]]
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** Pacote atual; ausente (API anterior à #243) não permite reduzir. */
  readonly pacoteAtual = computed(() => this.pagamento().aulasPacote ?? null);

  readonly aulasForaDaFaixa = computed(() => {
    const atual = this.pacoteAtual();
    const aulas = this.valores().aulasPacote;
    if (atual === null || aulas === null || aulas === undefined) return false;
    return !Number.isInteger(aulas) || aulas < 1 || aulas > atual;
  });

  /** Novo pacote, só quando de fato reduz; `null` mantém o pacote. */
  readonly novoPacote = computed(() => {
    const atual = this.pacoteAtual();
    const aulas = this.valores().aulasPacote;
    if (atual === null || typeof aulas !== 'number' || this.aulasForaDaFaixa() || aulas >= atual) return null;
    return aulas;
  });

  readonly removidas = computed<AulaRemovida[]>(() => {
    const novo = this.novoPacote();
    const aulas = this.aulas();
    if (novo === null || !aulas) return [];
    return aulasARemover(aulas, novo).map(aula => ({ aula, impedimento: impedimentoDeRemocao(aula, this.hoje) }));
  });

  readonly temImpedimento = computed(() => this.removidas().some(r => r.impedimento !== null));

  /** Novo fim do período: a última aula que fica. */
  readonly periodoFimNovo = computed(() => {
    const novo = this.novoPacote();
    const aulas = this.aulas();
    if (novo === null || !aulas) return this.pagamento().periodoFim;
    const ficam = aulasARemover(aulas, 0).slice(0, novo);
    return ficam.length > 0 ? ficam[ficam.length - 1].data : this.pagamento().periodoFim;
  });

  readonly valorMudou = computed(() => {
    const valor = this.valores().valor;
    return typeof valor === 'number' && valor !== this.pagamento().valor;
  });

  /** A correção precisa mudar alguma coisa. */
  readonly semMudanca = computed(() => !this.valorMudou() && this.novoPacote() === null);

  readonly tamanhoMotivo = computed(() => (this.valores().motivo ?? '').length);

  /**
   * Reduzir sem a lista de aulas é confirmar às cegas: a prévia é o que o
   * `ADMIN` confere antes de apagar.
   */
  readonly reducaoSemPrevia = computed(() => this.novoPacote() !== null && this.aulas() === null);

  readonly confirmarDesabilitado = computed(() => {
    if (this.passo() === 'confirmacao') return false;
    // `form.invalid` não é signal: o computed se inscreve em `valores()`, que emite um objeto novo a
    // cada mudança do formulário. Os sinais derivados não bastam — o motivo deixar de ser inválido
    // não muda nenhum deles, e o computed não seria recalculado.
    this.valores();
    const bloqueado = this.aulasForaDaFaixa() || this.semMudanca() || this.reducaoSemPrevia() || this.temImpedimento();
    return bloqueado || this.form.invalid;
  });

  ngOnInit(): void {
    const pagamento = this.pagamento();
    const atual = pagamento.aulasPacote;
    if (typeof atual === 'number') {
      this.form.controls.aulasPacote.addValidators([Validators.min(1), Validators.max(atual)]);
    }
    this.form.setValue({ valor: pagamento.valor, aulasPacote: atual ?? null, motivo: '' });

    this.aulaService
      .listarPorPagamento(pagamento.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: aulas => {
          this.aulas.set(aulas);
          this.carregandoAulas.set(false);
        },
        error: err => {
          this.carregandoAulas.set(false);
          this.erroAulas.set(extrairMensagemErro(err, 'Não foi possível carregar as aulas do pagamento.'));
        }
      });

    if (pagamento.corrigido) this.carregarCorrecoes();
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('#correcaoValor')?.focus());
  }

  formatarDataHora(valor: string): string {
    return formatarDataHora(valor);
  }

  private carregarCorrecoes(): void {
    this.carregandoCorrecoes.set(true);
    this.erroCorrecoes.set(null);
    this.pagamentoService
      .listarCorrecoes(this.pagamento().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: correcoes => {
          this.correcoes.set(correcoes);
          this.carregandoCorrecoes.set(false);
        },
        error: err => {
          this.carregandoCorrecoes.set(false);
          this.erroCorrecoes.set(extrairMensagemErro(err, 'Não foi possível carregar o histórico de correções.'));
        }
      });
  }

  /** Botão principal: no primeiro passo revisa, no segundo envia. */
  avancar(): void {
    if (this.processando()) return;
    if (this.passo() === 'edicao') {
      if (this.form.invalid || this.aulasForaDaFaixa()) {
        this.form.markAllAsTouched();
        focarPrimeiroInvalido(this.form, this.host);
        return;
      }
      if (this.confirmarDesabilitado()) return;
      this.erro.set(null);
      this.passo.set('confirmacao');
      return;
    }
    this.enviar();
  }

  voltar(): void {
    if (this.processando()) return;
    this.passo.set('edicao');
  }

  private enviar(): void {
    const { valor, motivo } = this.form.getRawValue();
    const corpo: PagamentoCorrecaoRequestDTO = { valor: valor as number, motivo: (motivo ?? '').trim() };
    const novo = this.novoPacote();
    if (novo !== null) corpo.aulasPacote = novo;
    this.processando.set(true);
    this.erro.set(null);
    this.pagamentoService
      .corrigir(this.pagamento().id, corpo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: pagamento => {
          this.processando.set(false);
          this.corrigido.emit(pagamento);
        },
        error: (err: unknown) => {
          this.processando.set(false);
          this.passo.set('edicao');
          this.erro.set(extrairMensagemErro(err, 'Erro ao corrigir o pagamento.'));
        }
      });
  }

  fechar(): void {
    if (this.processando()) return;
    if (this.passo() === 'confirmacao') {
      this.voltar();
      return;
    }
    this.cancelar.emit();
  }
}
