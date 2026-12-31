import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { PAPEIS } from '../../../core/models/auth';
import { NotaFiscalPagamentoResumoDTO, SituacaoNotaFiscal } from '../../../core/models/nota-fiscal';
import { AuthService } from '../../../core/services/auth.service';
import { ConfiguracaoFiscalService } from '../../../core/services/configuracao-fiscal.service';
import { NotaFiscalService } from '../../../core/services/nota-fiscal.service';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { extrairMensagemErro } from '../../../shared/utils/api-error';
import { hojeIso } from '../../../shared/utils/calendario';
import { SITUACAO_NOTA_CLASSE, SITUACAO_NOTA_LABEL } from '../../../shared/utils/campos-fiscais';
import { formatCompetencia } from '../../../shared/utils/competencia-mask';

const MES_VALIDO = /^(0[1-9]|1[0-2])\/\d{4}$/;
const SITUACOES: readonly SituacaoNotaFiscal[] = ['PENDENTE', 'RASCUNHO', 'EMITIDA'];

/** Notas dos pagamentos confirmados num mês: o que falta conferir e o que já foi emitido (issue #366). */
@Component({
  selector: 'app-nota-fiscal-list',
  imports: [CurrencyPipe, LocalDatePipe, ReactiveFormsModule, RouterLink, CarregandoComponent, EmptyStateComponent],
  templateUrl: './nota-fiscal-list.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './nota-fiscal-list.component.scss'
})
export class NotaFiscalListComponent implements OnInit {
  private readonly service = inject(NotaFiscalService);
  private readonly configuracaoService = inject(ConfiguracaoFiscalService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly authService = inject(AuthService);
  readonly papeis = PAPEIS;
  readonly situacoes = SITUACOES;
  readonly rotulo = SITUACAO_NOTA_LABEL;
  readonly classe = SITUACAO_NOTA_CLASSE;

  readonly form = new FormGroup({
    mes: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(MES_VALIDO)] }),
    situacao: new FormControl<SituacaoNotaFiscal | null>(null)
  });
  /** Todas as notas do mês consultado: a situação é filtrada na tela, para os totais serem sempre do mês. */
  notas: NotaFiscalPagamentoResumoDTO[] = [];
  mesConsultado: string | null = null;
  loading = false;
  erro: string | null = null;
  semConfiguracao = false;
  private consulta?: Subscription;

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const mes = params.get('mes') ?? '';
    const situacao = params.get('situacao') as SituacaoNotaFiscal;
    const [ano, mesAtual] = hojeIso().split('-');
    this.form.setValue({
      mes: MES_VALIDO.test(mes) ? mes : `${mesAtual}/${ano}`,
      situacao: SITUACOES.includes(situacao) ? situacao : null
    });
    this.consultar();
    // Sem a orientação a lista continua útil: a falha aqui não vira erro da tela.
    this.configuracaoService.buscar().subscribe({
      next: configuracao => (this.semConfiguracao = !configuracao),
      error: () => undefined
    });
  }

  get visiveis(): NotaFiscalPagamentoResumoDTO[] {
    const situacao = this.form.controls.situacao.value;
    return situacao ? this.notas.filter(nota => nota.situacao === situacao) : this.notas;
  }

  /** Mês e situação que a tela da nota devolve ao voltar. */
  get filtros(): { mes: string | null; situacao: SituacaoNotaFiscal | null } {
    return { mes: this.mesConsultado, situacao: this.form.controls.situacao.value };
  }

  quantidade(situacao: SituacaoNotaFiscal): number {
    return this.notas.filter(nota => nota.situacao === situacao).length;
  }

  total(situacao: SituacaoNotaFiscal): number {
    return this.notas
      .filter(nota => nota.situacao === situacao)
      .reduce((soma, nota) => soma + (nota.valorNota ?? 0), 0);
  }

  formatarMes(): void {
    const controle = this.form.controls.mes;
    const formatado = formatCompetencia(controle.value);
    if (formatado !== controle.value) controle.setValue(formatado);
  }

  consultar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const mes = this.form.controls.mes.value;
    this.consulta?.unsubscribe();
    this.loading = true;
    this.erro = null;
    this.notas = [];
    this.mesConsultado = null;
    this.consulta = this.service.listar(mes).subscribe({
      next: notas => {
        this.notas = notas;
        this.mesConsultado = mes;
        this.loading = false;
        this.guardarFiltros();
      },
      error: (err: unknown) => {
        this.erro = extrairMensagemErro(err, 'Erro ao carregar as notas do mês.');
        this.loading = false;
      }
    });
  }

  /** Deixa o filtro na URL, para recarregar a página ou voltar da nota no mesmo ponto. */
  guardarFiltros(): void {
    if (!this.mesConsultado) return;
    this.router.navigate([], { relativeTo: this.route, queryParams: this.filtros, replaceUrl: true });
  }
}
