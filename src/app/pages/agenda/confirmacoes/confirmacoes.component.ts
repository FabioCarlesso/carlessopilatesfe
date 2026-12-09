import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnDestroy,
  OnInit,
  signal
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { BloqueioAgendaResponseDTO } from '../../../core/models/bloqueio-agenda';
import {
  AulaResponseDTO,
  DESFECHO_AUSENCIA_LABEL,
  STATUS_CONFIRMACAO_LABEL,
  StatusConfirmacao
} from '../../../core/models/plano';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { AulaService } from '../../../core/services/aula.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { AulaDoNaoVem, NaoVemDialogComponent } from '../../../shared/components/nao-vem-dialog/nao-vem-dialog.component';
import { RemarcarAulaDialogComponent } from '../../../shared/components/remarcar-aula-dialog/remarcar-aula-dialog.component';
import { corDoProfissional, CorProfissional, mapaDeCores } from '../../../shared/utils/agenda-recepcao';
import { extrairMensagemErro } from '../../../shared/utils/api-error';
import { ocorrenciaComoBloqueio } from '../../../shared/utils/bloqueio-agenda';
import {
  DIAS_SEMANA_EXTENSO,
  formatarDiaExtenso,
  hojeIso,
  paraData,
  posicaoNoPacote,
  somarDias
} from '../../../shared/utils/calendario';
import {
  aceitaConfirmacao,
  agruparPorHorario,
  contarConfirmacoes,
  descreverMarcacao,
  estudioFechado,
  GrupoHorario,
  JANELA_PROXIMO_DIA_UTIL,
  linkWhatsApp,
  podeMarcarNaoVem,
  proximoDiaUtil,
  statusDaAula
} from '../../../shared/utils/confirmacao';
import { normalizarHora } from '../../../shared/utils/hora';
import { formatarTelefone } from '../../../shared/utils/mascara';
import {
  PAGAMENTO_EM_ABERTO_CLASSE,
  PAGAMENTO_EM_ABERTO_LABEL,
  pagamentoEmAberto
} from '../../../shared/utils/pagamento-aula';

/** Tamanho da página de profissionais: o quadro do estúdio cabe numa só, como na agenda. */
const TAMANHO_PAGINA_PROFISSIONAIS = 100;

interface DiaConfirmacao {
  dia: string;
  /** "Hoje" ou "Próximo dia útil". */
  papel: string;
  /** "sexta-feira, 4 de dezembro de 2026". */
  rotulo: string;
}

/**
 * Confirmações do dia (issue #334): as aulas de hoje e do próximo dia útil,
 * com o atalho do WhatsApp, as ações Confirmar, Não vem e Desfazer, e as
 * reposições pendentes. Substitui a rotina da planilha da recepção — verde
 * para quem confirmou, riscado para quem não vem.
 *
 * A tela é de `ADMIN` e `RECEPCAO`, os papéis que a API deixa marcar
 * (carlessopilatesapi#275). Cada ação devolve a aula atualizada, que substitui
 * a da lista sem recarregar o resto: a recepção percorre a lista de cima para
 * baixo e não pode perder a posição a cada clique.
 */
@Component({
  selector: 'app-confirmacoes',
  imports: [FormsModule, RouterLink, CarregandoComponent, NaoVemDialogComponent, RemarcarAulaDialogComponent],
  templateUrl: './confirmacoes.component.html',
  styleUrl: './confirmacoes.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ConfirmacoesComponent implements OnInit, OnDestroy {
  /** Selo de pagamento em aberto (issue #347). */
  readonly pagamentoEmAberto = pagamentoEmAberto;
  readonly pagamentoLabel = PAGAMENTO_EM_ABERTO_LABEL;
  readonly pagamentoClasse = PAGAMENTO_EM_ABERTO_CLASSE;

  private readonly aulaService = inject(AulaService);
  private readonly bloqueioService = inject(BloqueioAgendaService);
  private readonly profissionalService = inject(ProfissionalService);
  private readonly destroyRef = inject(DestroyRef);

  /** Resolvida uma vez; o spec a sobrescreve antes do `ngOnInit`. */
  hoje = hojeIso();

  readonly loading = signal(false);
  readonly erro = signal<string | null>(null);
  readonly sucesso = signal<string | null>(null);

  private readonly aulas = signal<AulaResponseDTO[]>([]);
  private readonly profissionais = signal<ProfissionalResponseDTO[]>([]);
  readonly dias = signal<DiaConfirmacao[]>([]);
  readonly diaSelecionado = signal<string | null>(null);

  /** Aula com uma ação em andamento: trava só os botões dela. */
  readonly aulaEmAcao = signal<number | null>(null);
  /** Resposta da ação na própria linha: a faixa do topo fica fora da tela com a lista rolada. */
  readonly feedback = signal<{ aulaId: number; texto: string; erro: boolean } | null>(null);
  readonly naoVem = signal<AulaDoNaoVem | null>(null);

  readonly reposicoes = signal<AulaResponseDTO[]>([]);
  readonly reposicoesLoading = signal(false);
  readonly reposicoesErro = signal<string | null>(null);
  readonly filtroReposicao = signal('');
  /** Reposição com o diálogo "Remarcar" aberto (issue #349). */
  readonly remarcar = signal<AulaResponseDTO | null>(null);
  /** Resultado da remarcação, junto da lista: a linha sai dela e a faixa do topo está fora da tela. */
  readonly reposicaoFeedback = signal<string | null>(null);

  readonly statusLabel = STATUS_CONFIRMACAO_LABEL;
  readonly desfechoLabel = DESFECHO_AUSENCIA_LABEL;

  private successTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly cores = computed(() => mapaDeCores(this.profissionais()));

  /** Aulas do dia escolhido que aceitam confirmação (fora a de feriado e a reservada). */
  readonly aulasDoDia = computed(() => {
    const dia = this.diaSelecionado();
    return this.aulas().filter(aula => aula.data.slice(0, 10) === dia && aceitaConfirmacao(aula));
  });

  readonly grupos = computed<GrupoHorario[]>(() => agruparPorHorario(this.aulasDoDia()));
  readonly contadores = computed(() => contarConfirmacoes(this.aulasDoDia()));

  readonly reposicoesFiltradas = computed(() => {
    const termo = normalizarBusca(this.filtroReposicao());
    if (!termo) return this.reposicoes();
    return this.reposicoes().filter(aula => normalizarBusca(aula.pacienteNome).includes(termo));
  });

  ngOnInit(): void {
    this.carregar();
    this.carregarReposicoes();
  }

  ngOnDestroy(): void {
    if (this.successTimer !== null) clearTimeout(this.successTimer);
  }

  /**
   * Carrega a janela de hoje até {@link JANELA_PROXIMO_DIA_UTIL} dias à frente:
   * é dela que sai o próximo dia útil (o sábado só conta com aula, e o dia de
   * feriado do estúdio é pulado). Os bloqueios e os profissionais são
   * acessórios — sem eles, nenhum dia é pulado por feriado e as cores caem na
   * derivada do id —, então a falha deles não derruba a tela.
   *
   * `silencioso` atualiza por trás: sem o "carregando" e, se falhar, com o que
   * já está na tela.
   */
  carregar(silencioso = false): void {
    const fim = somarDias(this.hoje, JANELA_PROXIMO_DIA_UTIL);
    if (!silencioso) {
      this.loading.set(true);
      this.erro.set(null);
    }
    forkJoin({
      aulas: this.aulaService.listarPorPeriodo(this.hoje, fim),
      bloqueios: this.bloqueioService.listarOcorrencias(this.hoje, fim).pipe(
        map(ocorrencias => ocorrencias.map(ocorrenciaComoBloqueio)),
        catchError(() => of([] as BloqueioAgendaResponseDTO[]))
      ),
      profissionais: this.profissionalService.listar(0, TAMANHO_PAGINA_PROFISSIONAIS).pipe(
        map(pagina => pagina.content),
        catchError(() => of([] as ProfissionalResponseDTO[]))
      )
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ aulas, bloqueios, profissionais }) => {
          this.aulas.set(aulas);
          this.profissionais.set(profissionais);
          const comAula = new Set(aulas.filter(aceitaConfirmacao).map(aula => aula.data.slice(0, 10)));
          const proximo = proximoDiaUtil(
            this.hoje,
            dia => comAula.has(dia),
            dia => estudioFechado(bloqueios, dia)
          );
          const dias: DiaConfirmacao[] = [{ dia: this.hoje, papel: 'Hoje', rotulo: rotuloDoDia(this.hoje) }];
          if (proximo !== null) dias.push({ dia: proximo, papel: 'Próximo dia útil', rotulo: rotuloDoDia(proximo) });
          this.dias.set(dias);
          // Mantém o dia escolhido numa recarga; na primeira, abre em hoje.
          if (!dias.some(d => d.dia === this.diaSelecionado())) this.diaSelecionado.set(this.hoje);
          this.loading.set(false);
        },
        error: err => {
          if (silencioso) return;
          this.aulas.set([]);
          this.dias.set([]);
          this.erro.set(extrairMensagemErro(err, 'Não foi possível carregar as aulas para confirmar.'));
          this.loading.set(false);
        }
      });
  }

  carregarReposicoes(): void {
    this.reposicoesLoading.set(true);
    this.reposicoesErro.set(null);
    this.aulaService.listarReposicoesPendentes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: aulas => {
          this.reposicoes.set(aulas);
          this.reposicoesLoading.set(false);
        },
        error: err => {
          this.reposicoes.set([]);
          this.reposicoesErro.set(extrairMensagemErro(err, 'Não foi possível carregar as reposições pendentes.'));
          this.reposicoesLoading.set(false);
        }
      });
  }

  escolherDia(dia: string): void {
    this.diaSelecionado.set(dia);
    this.feedback.set(null);
  }

  contadoresDe(dia: string): ReturnType<typeof contarConfirmacoes> {
    return contarConfirmacoes(this.aulas().filter(aula => aula.data.slice(0, 10) === dia));
  }

  // ---------------------------------------------------------------------------
  // Leitura da linha
  // ---------------------------------------------------------------------------

  status(aula: AulaResponseDTO): StatusConfirmacao {
    return statusDaAula(aula);
  }

  whatsapp(aula: AulaResponseDTO): string | null {
    return linkWhatsApp(aula.pacienteTelefone);
  }

  telefone(aula: AulaResponseDTO): string {
    return formatarTelefone(aula.pacienteTelefone);
  }

  posicao(aula: AulaResponseDTO): string | null {
    return posicaoNoPacote(aula);
  }

  marcacao(aula: AulaResponseDTO): string | null {
    return descreverMarcacao(aula);
  }

  cor(profissionalId: number | null): CorProfissional {
    return corDoProfissional(profissionalId, this.cores());
  }

  estiloDaCor(profissionalId: number | null): Record<string, string> {
    const cor = this.cor(profissionalId);
    return {
      '--cf-destaque-claro': cor.claro.destaque,
      '--cf-destaque-escuro': cor.escuro.destaque
    };
  }

  podeConfirmar(aula: AulaResponseDTO): boolean {
    return this.status(aula) === 'PENDENTE';
  }

  podeNaoVem(aula: AulaResponseDTO): boolean {
    return podeMarcarNaoVem(aula);
  }

  podeDesfazer(aula: AulaResponseDTO): boolean {
    return this.status(aula) !== 'PENDENTE';
  }

  quando(aula: AulaResponseDTO): string {
    const horario = normalizarHora(aula.horario);
    const dia = formatarDiaExtenso(aula.data.slice(0, 10));
    return horario ? `${dia} às ${horario}` : dia;
  }

  /** Rótulo acessível do botão do WhatsApp: o mesmo texto para toda linha não diria de quem é. */
  rotuloWhatsapp(aula: AulaResponseDTO): string {
    return `WhatsApp de ${aula.pacienteNome}`;
  }

  // ---------------------------------------------------------------------------
  // Ações
  // ---------------------------------------------------------------------------

  confirmar(aula: AulaResponseDTO): void {
    this.marcar(aula, 'CONFIRMADA', 'Aula confirmada.');
  }

  desfazer(aula: AulaResponseDTO): void {
    this.marcar(aula, 'PENDENTE', 'Confirmação desfeita: a aula voltou a pendente.');
  }

  abrirNaoVem(aula: AulaResponseDTO): void {
    if (this.aulaEmAcao() !== null) return;
    this.feedback.set(null);
    this.naoVem.set({ id: aula.id, paciente: aula.pacienteNome, quando: this.quando(aula) });
  }

  fecharNaoVem(): void {
    this.naoVem.set(null);
  }

  aoConcluirNaoVem(aula: AulaResponseDTO): void {
    this.naoVem.set(null);
    this.substituir(aula);
    const texto = aula.desfechoAusencia === 'REPOSICAO'
      ? 'Ausência registrada: a aula foi para as reposições pendentes.'
      : 'Ausência registrada: a aula foi dada como realizada.';
    this.feedback.set({ aulaId: aula.id, texto, erro: false });
    this.exibirSucesso(texto);
    this.carregarReposicoes();
  }

  /** O `409` do diálogo quer dizer que a aula mudou: a lista por trás é recarregada. */
  aoRecusarNaoVem(): void {
    this.carregar();
  }

  abrirRemarcar(aula: AulaResponseDTO): void {
    if (this.aulaEmAcao() !== null) return;
    this.reposicaoFeedback.set(null);
    this.remarcar.set(aula);
  }

  fecharRemarcar(): void {
    this.remarcar.set(null);
  }

  /**
   * A aula remarcada deixa de ser pendente e sai da lista na hora. As aulas do
   * dia são recarregadas sem o "carregando": a reposição pode ter caído em hoje
   * ou no próximo dia útil, e apagar a tela perderia a posição da recepção.
   */
  aoConcluirRemarcacao(aula: AulaResponseDTO): void {
    this.remarcar.set(null);
    this.reposicoes.update(aulas => aulas.filter(pendente => pendente.id !== aula.id));
    this.substituir(aula);
    const texto = `Aula de ${aula.pacienteNome} remarcada para ${this.quando(aula)}.`;
    this.reposicaoFeedback.set(texto);
    this.exibirSucesso(texto);
    this.carregar(true);
  }

  private marcar(aula: AulaResponseDTO, status: 'CONFIRMADA' | 'PENDENTE', mensagem: string): void {
    if (this.aulaEmAcao() !== null) return;
    const eraReposicao = this.status(aula) === 'NAO_VEM' && aula.desfechoAusencia === 'REPOSICAO';
    this.aulaEmAcao.set(aula.id);
    this.feedback.set(null);
    this.aulaService.confirmar(aula.id, { status })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: atualizada => {
          this.aulaEmAcao.set(null);
          this.substituir(atualizada);
          this.feedback.set({ aulaId: aula.id, texto: mensagem, erro: false });
          this.exibirSucesso(mensagem);
          if (eraReposicao) this.carregarReposicoes();
        },
        error: err => {
          this.aulaEmAcao.set(null);
          this.feedback.set({
            aulaId: aula.id,
            texto: extrairMensagemErro(err, 'Não foi possível registrar a confirmação.'),
            erro: true
          });
        }
      });
  }

  private substituir(atualizada: AulaResponseDTO): void {
    this.aulas.update(aulas => aulas.map(aula => (aula.id === atualizada.id ? atualizada : aula)));
  }

  private exibirSucesso(mensagem: string): void {
    this.sucesso.set(mensagem);
    if (this.successTimer !== null) clearTimeout(this.successTimer);
    this.successTimer = setTimeout(() => this.sucesso.set(null), 4000);
  }
}

/** "Sexta-feira, 4 de dezembro de 2026". */
function rotuloDoDia(dia: string): string {
  const semana = DIAS_SEMANA_EXTENSO[paraData(dia).getDay()];
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${formatarDiaExtenso(dia)}`;
}

/** Busca sem acento e sem caixa: "joao" acha "João". */
function normalizarBusca(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
