import { ChangeDetectionStrategy, Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  BLOQUEIO_PERIODO_MAX_DIAS,
  BloqueioAgendaResponseDTO
} from '../../../../core/models/bloqueio-agenda';
import { BloqueioAgendaService } from '../../../../core/services/bloqueio-agenda.service';
import { ConfirmarDialogComponent } from '../../../../shared/components/confirmar-dialog/confirmar-dialog.component';
import { LocalDatePipe } from '../../../../shared/pipes/local-date.pipe';
import { extrairMensagemErro } from '../../../../shared/utils/api-error';
import {
  descreverQuando,
  ehDoEstudio,
  ehRecorrente,
  formatarFaixaHoraria,
  formatarPeriodo,
  motivoDoBloqueio,
  rotuloTipoBloqueio
} from '../../../../shared/utils/bloqueio-agenda';
import { ProfissionalResponseDTO } from '../../../../core/models/profissional';
import { ProfissionalService } from '../../../../core/services/profissional.service';
import { diasEntre, hojeIso } from '../../../../shared/utils/calendario';
import { CarregandoComponent } from '../../../../shared/components/carregando/carregando.component';
import { EmptyStateComponent } from '../../../../shared/components/empty-state/empty-state.component';

/**
 * Cadastro de bloqueios de agenda (issue #135): feriados, manutenções e eventos
 * em que o estúdio não funciona.
 *
 * A listagem é **por período**, como a da agenda: `GET /api/bloqueios` não é
 * paginado e exige as duas pontas. O período abre no **ano corrente** porque é
 * assim que feriado se cadastra e se confere — de uma vez, para o ano inteiro —,
 * e é justamente por isso que a API aceita aqui 366 dias em vez dos 92 da
 * agenda.
 */
@Component({
  selector: 'app-bloqueio-list',
  imports: [FormsModule, RouterLink, ConfirmarDialogComponent, LocalDatePipe, CarregandoComponent, EmptyStateComponent],
  templateUrl: './bloqueio-list.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './bloqueio-list.component.scss'
})
export class BloqueioListComponent implements OnInit, OnDestroy {
  private readonly hoje = hojeIso();

  periodo = {
    inicio: `${this.hoje.slice(0, 4)}-01-01`,
    fim: `${this.hoje.slice(0, 4)}-12-31`
  };

  bloqueios: BloqueioAgendaResponseDTO[] = [];
  /**
   * Agenda filtrada (issue #333): todas, só o estúdio, ou um fisio. Recorte no
   * cliente sobre o período carregado — a API filtra por fisio, mas não tem
   * "só o estúdio".
   */
  filtroAgenda: 'todas' | 'estudio' | number = 'todas';
  profissionais: ProfissionalResponseDTO[] = [];
  /**
   * Período que de fato produziu a lista na tela. Separado de `periodo`, que o
   * `[(ngModel)]` move a cada tecla: o rodapé existe para explicar por que um
   * feriado não está na lista, e ler "4 bloqueios entre 01/01/2027 e 31/12/2026"
   * sobre linhas de 2026 faria exatamente o contrário.
   */
  periodoAplicado: { inicio: string; fim: string } = { ...this.periodo };
  loading = false;
  erro: string | null = null;
  sucesso: string | null = null;
  /** Bloqueio aguardando confirmação de exclusão; `null` com o diálogo fechado. */
  confirmacao: BloqueioAgendaResponseDTO | null = null;
  acaoEmAndamento = false;

  private successTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private service: BloqueioAgendaService,
    private profissionalService: ProfissionalService,
    private destroyRef: DestroyRef
  ) {}

  ngOnInit(): void {
    this.carregar();
    // Só alimenta o filtro; sem a lista, o filtro fica com "Todas" e "Estúdio".
    this.profissionalService.listar(0, 100)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: page => (this.profissionais = page.content), error: () => (this.profissionais = []) });
  }

  get bloqueiosFiltrados(): BloqueioAgendaResponseDTO[] {
    const filtro = this.filtroAgenda;
    if (filtro === 'todas') return this.bloqueios;
    if (filtro === 'estudio') return this.bloqueios.filter(ehDoEstudio);
    return this.bloqueios.filter(bloqueio => bloqueio.profissionalId === filtro);
  }

  agenda(bloqueio: BloqueioAgendaResponseDTO): string {
    return ehDoEstudio(bloqueio) ? 'Estúdio inteiro' : bloqueio.profissionalNome ?? `Profissional ${bloqueio.profissionalId}`;
  }

  /** "Toda terça, 18:00–19:00, a partir de 07/12/2026, sem data final" no recorrente. */
  recorrencia(bloqueio: BloqueioAgendaResponseDTO): string | null {
    return ehRecorrente(bloqueio) ? descreverQuando(bloqueio) : null;
  }

  motivo(bloqueio: BloqueioAgendaResponseDTO): string {
    return bloqueio.motivo?.trim() ? bloqueio.motivo : '—';
  }

  ngOnDestroy(): void {
    if (this.successTimer !== null) clearTimeout(this.successTimer);
  }

  carregar(): void {
    const invalido = this.validarPeriodo();
    if (invalido !== null) {
      this.bloqueios = [];
      this.erro = invalido;
      this.loading = false;
      return;
    }

    this.loading = true;
    this.erro = null;

    this.service.listarPorPeriodo(this.periodo.inicio, this.periodo.fim)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: bloqueios => {
          this.bloqueios = bloqueios;
          this.periodoAplicado = { ...this.periodo };
          this.loading = false;
        },
        error: err => {
          this.bloqueios = [];
          this.erro = extrairMensagemErro(err, 'Erro ao carregar bloqueios.');
          this.loading = false;
        }
      });
  }

  /**
   * Recusa localmente o que a API recusaria com `400`, para que um período
   * digitado ao contrário devolva a mensagem na hora em vez de custar uma ida
   * ao servidor.
   */
  private validarPeriodo(): string | null {
    const { inicio, fim } = this.periodo;
    if (!inicio || !fim) return 'Informe o período inicial e o final.';
    if (fim < inicio) return 'O período inicial não pode ser posterior ao final.';

    const dias = diasEntre(inicio, fim) + 1;
    if (dias > BLOQUEIO_PERIODO_MAX_DIAS) {
      return `A consulta por período é limitada a ${BLOQUEIO_PERIODO_MAX_DIAS} dias.`;
    }
    return null;
  }

  faixaHoraria(bloqueio: BloqueioAgendaResponseDTO): string {
    return formatarFaixaHoraria(bloqueio);
  }

  periodoDoBloqueio(bloqueio: BloqueioAgendaResponseDTO): string {
    return formatarPeriodo(bloqueio);
  }

  rotuloTipo(bloqueio: BloqueioAgendaResponseDTO): string {
    return rotuloTipoBloqueio(bloqueio);
  }

  confirmarExclusao(bloqueio: BloqueioAgendaResponseDTO): void {
    this.erro = null;
    this.confirmacao = bloqueio;
  }

  cancelarConfirmacao(): void {
    if (this.acaoEmAndamento) return;
    this.confirmacao = null;
  }

  get mensagemConfirmacao(): string {
    const bloqueio = this.confirmacao;
    if (bloqueio === null) return '';
    return `Confirma a exclusão do bloqueio "${motivoDoBloqueio(bloqueio)}" (${formatarPeriodo(bloqueio)})? `
      + 'Esta ação não pode ser desfeita.';
  }

  executarExclusao(): void {
    const bloqueio = this.confirmacao;
    if (bloqueio === null || this.acaoEmAndamento) return;

    this.acaoEmAndamento = true;
    this.service.excluir(bloqueio.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.confirmacao = null;
          this.acaoEmAndamento = false;
          this.exibirSucesso('Bloqueio excluído com sucesso.');
          this.carregar();
        },
        error: err => {
          this.erro = extrairMensagemErro(err, 'Erro ao excluir bloqueio.');
          this.confirmacao = null;
          this.acaoEmAndamento = false;
        }
      });
  }

  private exibirSucesso(mensagem: string): void {
    this.sucesso = mensagem;
    if (this.successTimer !== null) clearTimeout(this.successTimer);
    this.successTimer = setTimeout(() => { this.sucesso = null; }, 4000);
  }
}
