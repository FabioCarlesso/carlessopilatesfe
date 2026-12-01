import { AfterViewInit, Component, ElementRef, OnInit, OnDestroy, ChangeDetectionStrategy, inject } from '@angular/core';
import { CurrencyPipe, DatePipe, LowerCasePipe } from '@angular/common';

import { ReactiveFormsModule, FormBuilder, FormGroup, Validators, AbstractControl, ValidationErrors } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BreadcrumbComponent } from '../../../shared/components/breadcrumb/breadcrumb.component';
import { Subscription, catchError, forkJoin, of } from 'rxjs';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { PlanoService } from '../../../core/services/plano.service';
import {
  DiaSemana,
  DIAS_SEMANA_LABEL,
  FREQUENCIA_DIAS,
  FREQUENCIA_LABEL,
  FrequenciaSemanal,
  PagamentoResponseDTO,
  PlanoResponseDTO,
  STATUS_PAGAMENTO_LABEL,
  TIPO_LABEL,
  TipoPagamento
} from '../../../core/models/plano';
import { parseRouteNumberParam } from '../../../shared/utils/route-param';
import { focarPrimeiroCampo, focarPrimeiroInvalido } from '../../../shared/utils/form-focus';
import { hojeIso, somarDias } from '../../../shared/utils/calendario';
import { ehDataIsoValida } from '../../../shared/utils/renovacao-plano';

function diasSemanaValidator(control: AbstractControl): ValidationErrors | null {
  const group = control.parent;
  if (!group) return null;
  const frequencia: FrequenciaSemanal = group.get('frequenciaSemanal')?.value;
  const dias: DiaSemana[] = group.get('diasSemana')?.value ?? [];
  if (!frequencia || !dias.length) return null;
  const esperado = FREQUENCIA_DIAS[frequencia];
  return dias.length === esperado ? null : { diasInvalidos: { esperado, atual: dias.length } };
}

/** Cobrança de maior `periodoFim` ainda vigente ou futura (`periodoFim` ≥ hoje), de qualquer status. */
export function periodoJaCobrado(
  pagamentos: readonly PagamentoResponseDTO[],
  hoje: string
): PagamentoResponseDTO | null {
  let ultimo: PagamentoResponseDTO | null = null;
  for (const pagamento of pagamentos) {
    if (pagamento.periodoFim < hoje) continue;
    if (!ultimo || pagamento.periodoFim > ultimo.periodoFim) ultimo = pagamento;
  }
  return ultimo;
}

@Component({
  selector: 'app-plano-form',
  imports: [ReactiveFormsModule, RouterLink, BreadcrumbComponent, CurrencyPipe, DatePipe, LowerCasePipe],
  templateUrl: './plano-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './plano-form.component.scss'
})
export class PlanoFormComponent implements OnInit, OnDestroy, AfterViewInit {
  form!: FormGroup;
  pacienteId: number | null = null;
  salvando = false;
  erro: string | null = null;
  private subscriptions = new Subscription();
  private readonly pagamentoService = inject(PagamentoService);

  /**
   * Plano ativo do paciente: com ele, salvar é uma troca de plano (issue #323),
   * e a tela explica o que acontece com o período já cobrado.
   */
  planoAtual: PlanoResponseDTO | null = null;
  /** Cobrança vigente ou futura de maior fim: o período que o paciente já tem cobrado. */
  cobrancaVigente: PagamentoResponseDTO | null = null;
  readonly statusLabel = STATUS_PAGAMENTO_LABEL;

  readonly tipos: TipoPagamento[] = ['MENSAL', 'TRIMESTRAL', 'ANUAL'];
  readonly frequencias: FrequenciaSemanal[] = ['UMA_VEZ', 'DUAS_VEZES', 'TRES_VEZES'];
  readonly diasDisponiveis: DiaSemana[] = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
  readonly diasLabel = DIAS_SEMANA_LABEL;
  readonly tipoLabel = TIPO_LABEL;
  readonly frequenciaLabel = FREQUENCIA_LABEL;

  constructor(private fb: FormBuilder, private service: PlanoService, private route: ActivatedRoute, private router: Router, private host: ElementRef<HTMLElement>) {}

  ngAfterViewInit(): void {
    focarPrimeiroCampo(this.host);
  }

  ngOnInit(): void {
    this.pacienteId = parseRouteNumberParam(this.route.snapshot.paramMap, 'pacienteId');
    this.form = this.fb.group({
      tipo: ['', Validators.required],
      valor: [null, [Validators.required, Validators.min(0.01)]],
      frequenciaSemanal: ['', Validators.required],
      dataInicio: ['', Validators.required],
      diasSemana: [[], [Validators.required, diasSemanaValidator]],
      // Opcional (issue #266): sem horário, as aulas geradas nascem sem horário.
      horario: ['']
    });
    this.subscriptions.add(
      this.form.get('frequenciaSemanal')?.valueChanges.subscribe(() => {
        this.form.get('diasSemana')?.updateValueAndValidity();
      })
    );
    if (this.pacienteId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    this.carregarSituacaoAtual(this.pacienteId);
  }

  /**
   * O aviso é só informação: se a consulta falhar, o formulário segue como antes,
   * sem aviso, para não impedir o cadastro do plano.
   */
  private carregarSituacaoAtual(pacienteId: number): void {
    this.subscriptions.add(
      forkJoin({
        ativo: this.service.buscarAtivo(pacienteId),
        pagamentos: this.pagamentoService.listar(pacienteId)
      })
        .pipe(catchError(() => of(null)))
        .subscribe(situacao => {
          if (!situacao) return;
          this.planoAtual = situacao.ativo;
          this.cobrancaVigente = situacao.ativo ? periodoJaCobrado(situacao.pagamentos, hojeIso()) : null;
        })
    );
  }

  /** Dia seguinte ao fim do período já cobrado: onde a primeira cobrança do plano novo deve começar. */
  get inicioDaPrimeiraCobranca(): string | null {
    return this.cobrancaVigente ? somarDias(this.cobrancaVigente.periodoFim, 1) : null;
  }

  /** O início escolhido cai dentro do período já cobrado pelo plano atual. */
  get inicioDentroDoPeriodoCobrado(): boolean {
    const dataInicio = this.form.get('dataInicio')?.value;
    return !!this.cobrancaVigente && ehDataIsoValida(dataInicio) && dataInicio <= this.cobrancaVigente.periodoFim;
  }

  toggleDia(dia: DiaSemana): void {
    const atual: DiaSemana[] = this.form.get('diasSemana')!.value;
    const novo = atual.includes(dia) ? atual.filter(d => d !== dia) : [...atual, dia];
    this.form.get('diasSemana')!.setValue(novo);
  }

  diaSelecionado(dia: DiaSemana): boolean {
    return (this.form.get('diasSemana')!.value as DiaSemana[]).includes(dia);
  }

  diasEsperados(): number {
    const f: FrequenciaSemanal = this.form.get('frequenciaSemanal')?.value;
    return f ? FREQUENCIA_DIAS[f] : 0;
  }

  campo(nome: string): AbstractControl | null {
    return this.form.get(nome);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  salvar(): void {
    if (this.pacienteId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focarPrimeiroInvalido(this.form, this.host);
      return;
    }
    this.salvando = true;
    this.erro = null;
    // Campo vazio vai como `null`, e não como `""`: a string vazia não é um
    // `LocalTime` válido para a API.
    const horario = this.form.value.horario || null;
    this.service.criar({ ...this.form.value, horario, pacienteId: this.pacienteId }).subscribe({
      next: () => this.router.navigate(['/planos/paciente', this.pacienteId]),
      error: () => {
        this.erro = 'Erro ao salvar plano.';
        this.salvando = false;
      }
    });
  }
}
