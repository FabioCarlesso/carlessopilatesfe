import { AfterViewInit, Component, DestroyRef, ElementRef, OnInit, ChangeDetectionStrategy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators, AbstractControl } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BreadcrumbComponent } from '../../../shared/components/breadcrumb/breadcrumb.component';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { PlanoService } from '../../../core/services/plano.service';
import { PagamentoRequestDTO, PlanoResponseDTO, TIPO_LABEL } from '../../../core/models/plano';
import { parseRouteNumberParam } from '../../../shared/utils/route-param';
import { focarPrimeiroCampo, focarPrimeiroInvalido } from '../../../shared/utils/form-focus';
import { extrairMensagemErro } from '../../../shared/utils/api-error';
import { ehDataIsoValida, lerPreenchimentoRenovacao } from '../../../shared/utils/renovacao-plano';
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
} from '../../../shared/utils/cobranca-proporcional';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';

@Component({
  selector: 'app-pagamento-form',
  imports: [CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, BreadcrumbComponent, CarregandoComponent],
  templateUrl: './pagamento-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './pagamento-form.component.scss'
})
export class PagamentoFormComponent implements OnInit, AfterViewInit {
  form!: FormGroup;
  pacienteId: number | null = null;
  planos: PlanoResponseDTO[] = [];
  salvando = false;
  carregando = false;
  erro: string | null = null;
  /** O formulário veio da ação "Renovar" do detalhe do paciente (issue #133). */
  renovacao = false;
  /** O `POST` falhou com `409`: já existe cobrança do plano para esse início de período. */
  conflitoPeriodo = false;
  /**
   * A recepção digitou um valor próprio (issue #320): mudar plano ou sessões
   * deixa de sobrescrevê-lo, e a sugestão aparece ao lado com "Usar sugerido".
   */
  valorEditado = false;

  private readonly destroyRef = inject(DestroyRef);

  readonly tipoLabel = TIPO_LABEL;
  /**
   * Percentual da reserva para a estimativa da tela (issue #321): a API não
   * expõe a configuração, então, com reserva e sem valor digitado, o `POST` vai
   * sem `valor` e a API calcula com o percentual verdadeiro.
   */
  readonly percentualReserva = PERCENTUAL_RESERVA_ESTIMADO;

  constructor(
    private fb: FormBuilder,
    private pagamentoService: PagamentoService,
    private planoService: PlanoService,
    private route: ActivatedRoute,
    private router: Router,
    private host: ElementRef<HTMLElement>
  ) {}

  ngAfterViewInit(): void {
    focarPrimeiroCampo(this.host);
  }

  ngOnInit(): void {
    this.pacienteId = parseRouteNumberParam(this.route.snapshot.paramMap, 'pacienteId');
    this.form = this.fb.group({
      planoId: [null, Validators.required],
      valor: [null, [Validators.required, Validators.min(0.01)]],
      // Sessões desta cobrança (issue #320): começa no pacote do plano e pode ser reduzida no mês proporcional.
      aulasPacote: [null, Validators.required],
      dataVencimento: ['', Validators.required],
      periodoInicio: ['', Validators.required],
      // Reserva de horário na ausência (issue #321, carlessopilatesapi#263): as datas do pacote no período ficam reservadas.
      comReserva: [false],
      reservaInicio: [''],
      reservaFim: ['']
    });
    this.form.get('valor')!.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Só a digitação chega aqui: a sugestão é aplicada com `emitEvent: false`.
      this.valorEditado = true;
    });
    this.form.get('planoId')!.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Plano novo, pacote novo: as sessões voltam ao pacote cheio dele.
      const plano = this.planoSelecionado;
      this.form.get('aulasPacote')!.setValue(plano ? tamanhoDoPacote(plano) : null, { emitEvent: false });
      if (!this.valorEditado) this.aplicarSugestao();
    });
    // Sessões, início e ausência mudam as aulas reservadas, e com elas a sugestão.
    for (const campo of ['aulasPacote', 'periodoInicio', 'comReserva', 'reservaInicio', 'reservaFim']) {
      this.form.get(campo)!.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        if (!this.valorEditado) this.aplicarSugestao();
      });
    }
    if (this.pacienteId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    this.carregarPlanos();
  }

  carregarPlanos(): void {
    if (this.pacienteId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    this.carregando = true;
    this.planoService.listar(this.pacienteId).subscribe({
      next: planos => {
        this.planos = planos.filter(p => p.ativo);
        this.aplicarPreenchimentoRenovacao();
        this.carregando = false;
      },
      error: () => {
        this.erro = 'Erro ao carregar planos.';
        this.carregando = false;
      }
    });
  }

  /**
   * Pré-preenche plano, valor, início do período e vencimento a partir da
   * query string montada por "Renovar". Parâmetro inválido ou ausente fica de
   * fora, e o campo segue vazio como sem query params; um `planoId` fora dos
   * planos ativos também. Todos os campos continuam editáveis.
   */
  private aplicarPreenchimentoRenovacao(): void {
    const preenchimento = lerPreenchimentoRenovacao(this.route.snapshot.queryParamMap, this.planos);
    if (Object.keys(preenchimento).length === 0) return;
    // Sem eventos: o valor da renovação é o do plano, não uma edição da recepção.
    this.form.patchValue(preenchimento, { emitEvent: false });
    const plano = this.planoSelecionado;
    if (plano) this.form.get('aulasPacote')!.setValue(tamanhoDoPacote(plano), { emitEvent: false });
    if (preenchimento.valor === undefined) this.aplicarSugestao();
    this.renovacao = preenchimento.planoId !== undefined;
  }

  get planoSelecionado(): PlanoResponseDTO | null {
    const planoId = this.form?.get('planoId')?.value;
    return this.planos.find(p => p.id === Number(planoId)) ?? null;
  }

  /** Pacote cheio do plano escolhido: o máximo de sessões da cobrança. */
  get pacoteDoPlano(): number | null {
    const plano = this.planoSelecionado;
    return plano ? tamanhoDoPacote(plano) : null;
  }

  private get sessoes(): number | null {
    const sessoes = this.form.get('aulasPacote')!.value;
    const pacote = this.pacoteDoPlano;
    return pacote !== null && sessoesValidas(sessoes, pacote) ? sessoes : null;
  }

  // Os getters da reserva leem os controles (`getRawValue`), e não `form.value`: num `patchValue`, o
  // `valueChanges` de cada campo dispara antes de o valor do grupo ser atualizado.
  get comReserva(): boolean {
    return this.form.get('comReserva')!.value === true;
  }

  /** Ausência marcada sem as duas datas válidas. */
  get reservaIncompleta(): boolean {
    const { reservaInicio, reservaFim } = this.form.getRawValue();
    return this.comReserva && (!ehDataIsoValida(reservaInicio) || !ehDataIsoValida(reservaFim));
  }

  get reservaInvertida(): boolean {
    const { reservaInicio, reservaFim } = this.form.getRawValue();
    return this.comReserva && ehDataIsoValida(reservaInicio) && ehDataIsoValida(reservaFim) && reservaFim < reservaInicio;
  }

  /** Aulas do pacote que caem na ausência: as que nascem reservadas. `0` sem plano, sessões, início ou ausência válidos. */
  get reservadas(): number {
    const plano = this.planoSelecionado;
    const sessoes = this.sessoes;
    const { periodoInicio, reservaInicio, reservaFim } = this.form.getRawValue();
    if (!this.comReserva || !plano || sessoes === null || !ehDataIsoValida(periodoInicio)) return 0;
    return contarReservadas(plano, periodoInicio, sessoes, reservaInicio, reservaFim);
  }

  /** A API recusa (`422`) a ausência que não contém nenhuma aula do pacote. */
  get reservaSemAula(): boolean {
    return (
      this.comReserva &&
      !this.reservaIncompleta &&
      !this.reservaInvertida &&
      this.sessoes !== null &&
      ehDataIsoValida(this.form.getRawValue().periodoInicio) &&
      this.reservadas === 0
    );
  }

  /**
   * Valor sugerido como a API (carlessopilatesapi#262, #263): proporcional às sessões e, com reserva, as reservadas
   * pelo percentual — `valor × (normais × 100 + reservadas × percentual) ÷ (pacote × 100)`.
   */
  get valorSugerido(): number | null {
    const plano = this.planoSelecionado;
    const sessoes = this.sessoes;
    if (!plano || sessoes === null) return null;
    const reservadas = this.reservadas;
    return valorSugerido(plano.valor, tamanhoDoPacote(plano), sessoes - reservadas, reservadas, this.percentualReserva);
  }

  /** "5 aulas × R$ 50 + 3 reservadas × R$ 35", no lugar do valor por sessão médio. */
  get detalhamento(): { normais: number; reservadas: number; valorNormal: number; valorReservada: number } | null {
    const plano = this.planoSelecionado;
    const sessoes = this.sessoes;
    const reservadas = this.reservadas;
    if (!plano || sessoes === null || reservadas === 0) return null;
    const pacote = tamanhoDoPacote(plano);
    return {
      normais: sessoes - reservadas,
      reservadas,
      valorNormal: valorProporcional(plano.valor, 1, pacote),
      valorReservada: valorDaReservada(plano.valor, pacote, this.percentualReserva)
    };
  }

  get valorPorSessao(): number | null {
    return valorPorSessao(this.form.get('valor')!.value, this.sessoes);
  }

  /** Valor digitado difere da sugestão: mostra a dica com "Usar sugerido". */
  get sugestaoPendente(): boolean {
    const sugestao = this.valorSugerido;
    return this.valorEditado && sugestao !== null && sugestao !== this.form.get('valor')!.value;
  }

  get sessoesForaDaFaixa(): boolean {
    const pacote = this.pacoteDoPlano;
    const sessoes = this.form.get('aulasPacote')!.value;
    return pacote !== null && sessoes !== null && sessoes !== '' && !sessoesValidas(sessoes, pacote);
  }

  /** Com o pacote cheio e sem reserva, a API exige no mínimo o valor do plano; no proporcional e na reserva, é livre. */
  get valorAbaixoDoPlano(): boolean {
    const plano = this.planoSelecionado;
    const valor = this.form.get('valor')!.value;
    return (
      !!plano &&
      !this.comReserva &&
      this.sessoes === tamanhoDoPacote(plano) &&
      typeof valor === 'number' &&
      valor < plano.valor
    );
  }

  aplicarSugestao(): void {
    const sugestao = this.valorSugerido;
    if (sugestao === null) return;
    this.form.get('valor')!.setValue(sugestao, { emitEvent: false });
    this.valorEditado = false;
  }

  /**
   * Período que a cobrança vai cobrir, recalculado a partir do que está no
   * formulário (a equipe pode trocar o início e as sessões). O fim é a última
   * aula do pacote, como a API calcula desde a carlessopilatesapi#243.
   */
  get periodoPrevisto(): { inicio: string; fim: string; sessoes: number } | null {
    const plano = this.planoSelecionado;
    const sessoes = this.sessoes;
    const { periodoInicio } = this.form.value;
    if (!plano || sessoes === null || !ehDataIsoValida(periodoInicio)) return null;
    const fim = fimDoPacote(plano, periodoInicio, sessoes);
    return fim ? { inicio: periodoInicio, fim, sessoes } : null;
  }

  campo(nome: string): AbstractControl | null {
    return this.form.get(nome);
  }

  salvar(): void {
    if (this.pacienteId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    if (
      this.form.invalid ||
      this.sessoesForaDaFaixa ||
      this.valorAbaixoDoPlano ||
      this.reservaIncompleta ||
      this.reservaInvertida
    ) {
      this.form.markAllAsTouched();
      focarPrimeiroInvalido(this.form, this.host);
      return;
    }
    this.salvando = true;
    this.erro = null;
    this.conflitoPeriodo = false;
    const { planoId, valor, aulasPacote, dataVencimento, periodoInicio, reservaInicio, reservaFim } = this.form.value;
    const dto: PagamentoRequestDTO = {
      pacienteId: this.pacienteId,
      planoId: +planoId,
      aulasPacote,
      dataVencimento,
      periodoInicio
    };
    if (this.comReserva) {
      dto.reservaInicio = reservaInicio;
      dto.reservaFim = reservaFim;
    }
    // Com reserva e o valor sugerido intocado, o percentual da tela é estimativa: a API calcula com o verdadeiro.
    if (!(this.comReserva && !this.valorEditado)) dto.valor = valor;
    this.pagamentoService.criar(dto).subscribe({
      next: () => this.router.navigate(['/pagamentos/paciente', this.pacienteId]),
      // A API explica o motivo: no `409`, já existe pagamento do plano com esse
      // início de período (em geral gerado pelo job enquanto a tela estava
      // aberta); no `400`, sessões fora do pacote ou valor abaixo do plano com o pacote cheio.
      error: (err: unknown) => {
        this.erro = extrairMensagemErro(err, 'Erro ao registrar pagamento.');
        this.conflitoPeriodo = err instanceof HttpErrorResponse && err.status === 409;
        this.salvando = false;
      }
    });
  }
}
