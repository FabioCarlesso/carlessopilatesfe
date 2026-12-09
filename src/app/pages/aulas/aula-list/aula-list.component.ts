import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, OnInit } from '@angular/core';
import { CurrencyPipe, DatePipe, formatCurrency, formatDate } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BreadcrumbComponent } from '../../../shared/components/breadcrumb/breadcrumb.component';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PAPEIS } from '../../../core/models/auth';
import { AulaService } from '../../../core/services/aula.service';
import { AuthService } from '../../../core/services/auth.service';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { AulaResponseDTO, PagamentoResponseDTO } from '../../../core/models/plano';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { parseRouteNumberParam } from '../../../shared/utils/route-param';
import { extrairMensagemErro } from '../../../shared/utils/api-error';
import { normalizarHora } from '../../../shared/utils/hora';
import { ConfirmarDialogComponent } from '../../../shared/components/confirmar-dialog/confirmar-dialog.component';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  aceitaAtendimento,
  rotuloAcaoAtendimento,
  SITUACAO_ATENDIMENTO_CLASSE,
  SITUACAO_ATENDIMENTO_DESCRICAO,
  SITUACAO_ATENDIMENTO_LABEL,
  SituacaoAtendimento,
  situacaoAtendimento
} from '../../../shared/utils/atendimento';
import { complementoEstimado } from '../../../shared/utils/cobranca-proporcional';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { consultarConflitoDoFisio } from '../../../shared/utils/conflito-fisio';
import { RemarcarAulaDialogComponent } from '../../../shared/components/remarcar-aula-dialog/remarcar-aula-dialog.component';
import {
  PAGAMENTO_EM_ABERTO_CLASSE,
  PAGAMENTO_EM_ABERTO_LABEL,
  PagamentoEmAberto,
  pagamentoEmAberto
} from '../../../shared/utils/pagamento-aula';

/**
 * Largura a partir da qual a tabela vira cards (mesmo valor do media query do
 * SCSS). Abaixo dela o contêiner não rola na horizontal e, por isso, não deve
 * ser parada de tabulação nem região anunciada (issue #164).
 */
const CARD_MODE_MAX_WIDTH = 640;

@Component({
  selector: 'app-aula-list',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, ConfirmarDialogComponent, RemarcarAulaDialogComponent, BreadcrumbComponent, CarregandoComponent, EmptyStateComponent],
  templateUrl: './aula-list.component.html',
  styleUrl: './aula-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AulaListComponent implements OnInit, OnDestroy {
  pacienteId: number | null = null;
  pagamentoId: number | null = null;
  aulas: AulaResponseDTO[] = [];
  profissionais: ProfissionalResponseDTO[] = [];
  profissionalSelecionadoPorAula: Record<number, number | null> = {};
  selectInvalidoPorAula: Record<number, boolean> = {};
  confirmarAulaId: number | null = null;
  aulaEmRemarcacao: AulaResponseDTO | null = null;
  /** Atribuição em espera de confirmação por cair num horário bloqueado do fisio. */
  conflitoAtribuicao: { aula: AulaResponseDTO; texto: string } | null = null;
  /**
   * Resposta do "Atribuir", exibida na própria linha da aula (issue #266). A
   * faixa do topo ficava fora do viewport com a lista rolada até a aula, e
   * quem clicava não via nem o sucesso nem o `409` de capacidade.
   */
  atribuicaoFeedback: { aulaId: number; texto: string; erro: boolean } | null = null;
  acaoEmAndamento = false;
  loading = false;
  erro: string | null = null;
  sucesso: string | null = null;
  titulo = 'Aulas';
  subtitulo: string | null = null;
  /** Pagamento da rota por pagamento, para o pacote e o aviso de aulas sem profissional. */
  pagamento: PagamentoResponseDTO | null = null;
  /** Aula reservada com o diálogo "Converter em aula" aberto (issue #321). */
  converterAula: AulaResponseDTO | null = null;
  /** Cobrança da aula em conversão, para a estimativa do complemento; `null` enquanto carrega ou se falhar. */
  converterPagamento: PagamentoResponseDTO | null = null;
  /** Valor do complemento digitado pela recepção; `null` deixa a API calcular a diferença. */
  converterValor: number | null = null;
  converterValorInvalido = false;
  converterErro: string | null = null;
  modoCard = false;
  readonly situacaoLabel = SITUACAO_ATENDIMENTO_LABEL;
  readonly situacaoDescricao = SITUACAO_ATENDIMENTO_DESCRICAO;
  readonly situacaoClasse = SITUACAO_ATENDIMENTO_CLASSE;
  private successTimer: ReturnType<typeof setTimeout> | null = null;
  private atribuicaoTimer: ReturnType<typeof setTimeout> | null = null;
  private cardModeQuery: MediaQueryList | null = null;
  private readonly onCardModeChange = (evento: MediaQueryListEvent): void => {
    this.modoCard = evento.matches;
    this.cdr.markForCheck();
  };

  readonly pagamentoLabel = PAGAMENTO_EM_ABERTO_LABEL;
  readonly pagamentoClasse = PAGAMENTO_EM_ABERTO_CLASSE;

  constructor(
    private service: AulaService,
    private pagamentoService: PagamentoService,
    private profissionalService: ProfissionalService,
    private authService: AuthService,
    private bloqueioService: BloqueioAgendaService,
    private route: ActivatedRoute,
    private cdr: ChangeDetectorRef,
    private destroyRef: DestroyRef
  ) {}

  ngOnInit(): void {
    this.cardModeQuery = window.matchMedia(`(max-width: ${CARD_MODE_MAX_WIDTH}px)`);
    this.modoCard = this.cardModeQuery.matches;
    this.cardModeQuery.addEventListener('change', this.onCardModeChange);

    const rawPacienteId = this.route.snapshot.paramMap.get('pacienteId');
    const rawPagamentoId = this.route.snapshot.paramMap.get('pagamentoId');

    this.pacienteId = parseRouteNumberParam(this.route.snapshot.paramMap, 'pacienteId');
    this.pagamentoId = parseRouteNumberParam(this.route.snapshot.paramMap, 'pagamentoId');
    this.titulo = this.pagamentoId !== null ? 'Aulas do Pagamento' : 'Aulas do Paciente';

    if ((rawPacienteId !== null && this.pacienteId === null) || (rawPagamentoId !== null && this.pagamentoId === null)) {
      this.erro = 'Identificador inválido.';
      return;
    }

    if (this.pacienteId === null && this.pagamentoId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }

    this.carregarProfissionais();

    if (this.pagamentoId !== null) {
      this.loading = true;
      this.erro = null;
      this.pagamentoService.buscar(this.pagamentoId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: pagamento => {
          this.pagamento = pagamento;
          this.pacienteId = pagamento.pacienteId;
          // Referência do pagamento + nome do paciente no cabeçalho (issue #143).
          this.subtitulo = pagamento.pacienteNome
            ? `Pagamento #${pagamento.id} · ${pagamento.pacienteNome}`
            : `Pagamento #${pagamento.id}`;
          this.carregar();
        },
        error: () => {
          this.erro = 'Erro ao carregar dados do pagamento.';
          this.loading = false;
          this.cdr.markForCheck();
        }
      });
    } else {
      this.carregar();
    }
  }

  ngOnDestroy(): void {
    if (this.successTimer !== null) {
      clearTimeout(this.successTimer);
    }
    if (this.atribuicaoTimer !== null) {
      clearTimeout(this.atribuicaoTimer);
    }

    this.cardModeQuery?.removeEventListener('change', this.onCardModeChange);
  }

  carregarProfissionais(): void {
    this.profissionalService.listar(0, 100).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: page => {
        this.profissionais = page.content;
        this.cdr.markForCheck();
      },
      error: () => {
        this.erro = 'Erro ao carregar profissionais.';
        this.cdr.markForCheck();
      }
    });
  }

  carregar(): void {
    if (this.pacienteId === null && this.pagamentoId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    this.loading = true;
    this.erro = null;
    const request$ = this.pagamentoId !== null
      ? this.service.listarPorPagamento(this.pagamentoId)
      : this.service.listarPorPaciente(this.pacienteId!);

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: aulas => {
        this.aulas = aulas;
        // Rota por paciente: nome vem do DTO da aula (issue #143). Na rota por pagamento o
        // subtítulo já foi definido com a referência do pagamento e não deve ser sobrescrito.
        if (this.pagamentoId === null) {
          this.subtitulo = aulas[0]?.pacienteNome ?? null;
        }
        this.profissionalSelecionadoPorAula = aulas.reduce<Record<number, number | null>>((acc, aula) => {
          acc[aula.id] = aula.profissionalId ?? null;
          return acc;
        }, {});
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.erro = 'Erro ao carregar aulas.';
        this.loading = false;
        this.cdr.markForCheck();
      }
    });
  }

  /**
   * "3 de 8 aulas realizadas" (carlessopilatesapi#243). O tamanho do pacote vem
   * do pagamento; as realizadas são contadas na lista carregada, e não lidas de
   * `aulasRealizadas`, para acompanhar o "Marcar como Realizada" feito aqui sem
   * buscar o pagamento de novo. `null` sem pagamento ou com a API anterior.
   */
  get resumoPacote(): string | null {
    const pacote = this.pagamento?.aulasPacote;
    if (pacote === undefined || pacote === null) return null;
    const realizadas = this.aulas.filter(aula => aula.realizada).length;
    return `${realizadas} de ${pacote} ${pacote === 1 ? 'aula realizada' : 'aulas realizadas'}`;
  }

  /**
   * Aulas pendentes sem profissional, para o aviso do pagamento (issue #300).
   * Quem liga o aviso é o `aulasSemProfissional` da API — pagamentos anteriores
   * ao fisioterapeuta padrão nasceram todos sem profissional e não são "sobra"
   * de lotação —, mas a contagem é da lista, para o aviso diminuir e sumir à
   * medida que a recepção atribui nesta mesma tela.
   */
  get aulasSemProfissional(): number {
    if ((this.pagamento?.aulasSemProfissional ?? 0) <= 0) return 0;
    return this.aulas.filter(aula => this.aceitaAtribuicao(aula) && (aula.profissionalId ?? null) === null).length;
  }

  /**
   * A aula pendente, a de feriado e a reservada aceitam a atribuição. A de
   * feriado é realizada sem atendimento: o profissional só define quem recebe o
   * repasse, e a API não confere vaga nela (carlessopilatesapi#244). A reservada
   * (issue #321) também gera repasse, mas guarda o horário: a API confere a vaga.
   */
  aceitaAtribuicao(aula: AulaResponseDTO): boolean {
    return !aula.realizada || aula.feriado === true || aula.reservada === true;
  }

  /**
   * "Converter em aula" (issue #321, carlessopilatesapi#263): o paciente que
   * voltou antes usa o horário reservado, e a diferença do percentual vira uma
   * cobrança complementar. É da área de cobrança, como a rota da API.
   */
  podeConverter(aula: AulaResponseDTO): boolean {
    return aula.reservada === true && this.authService.hasAnyRole(PAPEIS.cobranca);
  }

  /** Selo de pagamento em aberto (issue #347), só para quem acessa cobranças. */
  pagamentoEmAberto(aula: AulaResponseDTO): PagamentoEmAberto | null {
    return this.authService.hasAnyRole(PAPEIS.cobranca) ? pagamentoEmAberto(aula) : null;
  }

  /** Estimativa do complemento, a partir da cobrança da aula; a API calcula o valor exato. */
  get complementoSugerido(): number | null {
    return this.converterPagamento ? complementoEstimado(this.converterPagamento) : null;
  }

  solicitarConverter(aula: AulaResponseDTO): void {
    if (this.acaoEmAndamento) return;
    this.converterAula = aula;
    this.converterValor = null;
    this.converterValorInvalido = false;
    this.converterErro = null;
    this.converterPagamento = this.pagamento?.id === aula.pagamentoId ? this.pagamento : null;
    if (this.converterPagamento === null) {
      // Na lista do paciente a cobrança não está carregada: sem ela, o diálogo só perde a estimativa.
      this.pagamentoService.buscar(aula.pagamentoId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: pagamento => {
          if (this.converterAula?.id === aula.id) this.converterPagamento = pagamento;
          this.cdr.markForCheck();
        },
        error: () => this.cdr.markForCheck()
      });
    }
  }

  cancelarConverter(): void {
    if (this.acaoEmAndamento) return;
    this.converterAula = null;
  }

  aoAlterarValorConversao(): void {
    this.converterValorInvalido = false;
    this.converterErro = null;
  }

  confirmarConverter(): void {
    const aula = this.converterAula;
    if (aula === null || this.acaoEmAndamento) return;
    const valor = this.converterValor;
    // Campo vazio chega como `null`; zero ou negativo a API recusaria com 400.
    if (valor !== null && !(typeof valor === 'number' && valor > 0)) {
      this.converterValorInvalido = true;
      return;
    }
    this.acaoEmAndamento = true;
    this.converterErro = null;
    this.service.converterReserva(aula.id, valor).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({ complemento }) => {
        this.acaoEmAndamento = false;
        this.converterAula = null;
        const data = formatDate(aula.data, 'dd/MM/yyyy', 'pt-BR');
        const valorComplemento = formatCurrency(complemento.valor, 'pt-BR', 'R$', 'BRL');
        const vencimento = formatDate(complemento.dataVencimento, 'dd/MM/yyyy', 'pt-BR');
        this.exibirSucesso(
          `Aula de ${data} convertida. Cobrança complementar de ${valorComplemento} criada, com vencimento em ${vencimento}.`
        );
        this.carregar();
      },
      error: (err: unknown) => {
        // O diálogo continua aberto com o motivo: 409 (horário sem vaga ou aula já convertida), 400 (valor inválido).
        this.acaoEmAndamento = false;
        this.converterErro = extrairMensagemErro(err, 'Erro ao converter a aula reservada.');
        this.cdr.markForCheck();
      }
    });
  }

  /** Há aula pendente, e com ela o select de profissional por aula. */
  get temAulaPendente(): boolean {
    return this.aulas.some(aula => !aula.realizada);
  }

  /**
   * "Atender / Evoluir" (issue #303): leva ao atendimento da aula, que realiza
   * e evolui numa tela só. Não aparece na aula de feriado, que a API recusa, nem
   * para quem não registra atendimento — a recepção continua com o "Marcar como
   * Realizada" desta tela.
   */
  podeAtender(aula: AulaResponseDTO): boolean {
    return aceitaAtendimento(aula) && this.authService.hasAnyRole(PAPEIS.clinica);
  }

  rotuloAtender(aula: AulaResponseDTO): string {
    return rotuloAcaoAtendimento(aula);
  }

  /** Nome acessível do link da linha, com a data e o horário da aula, como o select de profissional. */
  rotuloAcessivelAtender(aula: AulaResponseDTO): string {
    const data = formatDate(aula.data, 'dd/MM/yyyy', 'en-US');
    const horario = this.horarioDaAula(aula);
    return `${this.rotuloAtender(aula)}: aula de ${data}${horario ? ` às ${horario}` : ''}`;
  }

  situacaoDaAula(aula: AulaResponseDTO): SituacaoAtendimento | null {
    return situacaoAtendimento(aula);
  }

  trackByAula(_: number, aula: AulaResponseDTO): number {
    return aula.id;
  }

  horarioDaAula(aula: AulaResponseDTO): string | null {
    return normalizarHora(aula.horario);
  }

  /**
   * Nome acessível do select de profissional da linha. O cabeçalho da coluna
   * não é rótulo do campo, e várias linhas podem cair no mesmo dia: data e
   * horário dizem ao leitor de tela de qual aula é o select (issue #150).
   */
  rotuloSelectProfissional(aula: AulaResponseDTO): string {
    const data = formatDate(aula.data, 'dd/MM/yyyy', 'en-US');
    const horario = this.horarioDaAula(aula);
    return `Profissional responsável pela aula de ${data}${horario ? ` às ${horario}` : ''}`;
  }

  /**
   * O select da linha guarda a escolha local para o "Marcar como Realizada";
   * quando ela diverge do profissional gravado na aula, a linha oferece
   * gravá-la sem realizar (issue #266).
   */
  profissionalAlterado(aula: AulaResponseDTO): boolean {
    return (this.profissionalSelecionadoPorAula[aula.id] ?? null) !== (aula.profissionalId ?? null);
  }

  /**
   * Grava o profissional escolhido numa aula pendente, ou o desvincula quando a
   * escolha é "Selecione". Fica separado do "Marcar como Realizada" porque as
   * duas rotas têm regras diferentes: a atribuição confere a capacidade do
   * horário e responde `409` com a ocupação; o `realizar` registra uma aula que
   * já aconteceu e não confere.
   */
  atribuirProfissional(aula: AulaResponseDTO, ignorarBloqueio = false): void {
    if (this.acaoEmAndamento || !this.profissionalAlterado(aula)) return;

    const profissionalId = this.profissionalSelecionadoPorAula[aula.id] ?? null;
    if (profissionalId !== null && !ignorarBloqueio) {
      // Aviso de conflito (issue #333): o fisio bloqueou o horário da aula.
      this.acaoEmAndamento = true;
      consultarConflitoDoFisio(this.bloqueioService, profissionalId, aula.data, normalizarHora(aula.horario))
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(texto => {
          this.acaoEmAndamento = false;
          if (texto === null) this.atribuirProfissional(aula, true);
          else this.conflitoAtribuicao = { aula, texto };
          this.cdr.markForCheck();
        });
      return;
    }
    this.acaoEmAndamento = true;
    this.atribuicaoFeedback = null;
    this.selectInvalidoPorAula[aula.id] = false;
    this.service.atribuirProfissional(aula.id, profissionalId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: atualizada => {
        this.acaoEmAndamento = false;
        // Troca só a linha: recarregar a lista inteira descartaria escolhas
        // ainda não gravadas nas outras linhas.
        this.aulas = this.aulas.map(item => (item.id === atualizada.id ? atualizada : item));
        this.profissionalSelecionadoPorAula[atualizada.id] = atualizada.profissionalId ?? null;
        this.exibirAtribuicao(
          atualizada.id,
          profissionalId === null ? 'Profissional desvinculado.' : 'Profissional atribuído.',
          false
        );
        this.cdr.markForCheck();
      },
      error: err => {
        this.acaoEmAndamento = false;
        // A escolha continua no select: o 409 de capacidade diz por que aquele
        // profissional não cabe no horário, e a recepção decide ali mesmo entre
        // outro profissional e remarcar a aula.
        this.exibirAtribuicao(aula.id, extrairMensagemErro(err, 'Erro ao atribuir profissional.'), true);
        this.cdr.markForCheck();
      }
    });
  }

  confirmarAtribuicaoComConflito(): void {
    const conflito = this.conflitoAtribuicao;
    if (conflito === null) return;
    this.conflitoAtribuicao = null;
    this.atribuirProfissional(conflito.aula, true);
  }

  cancelarAtribuicaoComConflito(): void {
    this.conflitoAtribuicao = null;
  }

  get nomeDoConflitoAtribuicao(): string {
    const conflito = this.conflitoAtribuicao;
    if (conflito === null) return '';
    const id = this.profissionalSelecionadoPorAula[conflito.aula.id];
    return this.profissionais.find(p => p.id === id)?.nome ?? 'O profissional';
  }

  feedbackDaAtribuicao(aula: AulaResponseDTO): { texto: string; erro: boolean } | null {
    return this.atribuicaoFeedback?.aulaId === aula.id ? this.atribuicaoFeedback : null;
  }

  /**
   * O sucesso some sozinho, como a faixa do topo; o erro fica até a próxima
   * escolha, porque é sobre ele que a recepção precisa agir.
   */
  private exibirAtribuicao(aulaId: number, texto: string, erro: boolean): void {
    if (this.atribuicaoTimer !== null) {
      clearTimeout(this.atribuicaoTimer);
      this.atribuicaoTimer = null;
    }
    this.atribuicaoFeedback = { aulaId, texto, erro };
    if (erro) return;
    this.atribuicaoTimer = setTimeout(() => {
      this.atribuicaoFeedback = null;
      this.atribuicaoTimer = null;
      this.cdr.markForCheck();
    }, 4000);
  }

  get aulaEmConfirmacao(): AulaResponseDTO | null {
    if (this.confirmarAulaId === null) return null;
    return this.aulas.find(aula => aula.id === this.confirmarAulaId) ?? null;
  }

  get profissionalEmConfirmacaoNome(): string {
    const aula = this.aulaEmConfirmacao;
    if (aula === null) return '';
    const profissionalId = this.profissionalSelecionadoPorAula[aula.id];
    return this.profissionais.find(profissional => profissional.id === profissionalId)?.nome ?? '';
  }

  aoSelecionarProfissional(id: number): void {
    // A recusa era sobre a escolha anterior; mantê-la ao lado de outra escolha
    // afirmaria de novo algo que deixou de valer.
    if (this.atribuicaoFeedback?.aulaId === id) {
      this.atribuicaoFeedback = null;
    }
    if (!this.selectInvalidoPorAula[id]) return;
    this.selectInvalidoPorAula[id] = false;
    this.erro = null;
  }

  solicitarRealizar(id: number): void {
    if (this.acaoEmAndamento) return;

    const profissionalId = this.profissionalSelecionadoPorAula[id];
    if (!profissionalId) {
      this.selectInvalidoPorAula[id] = true;
      this.erro = 'Selecione um profissional para marcar a aula como realizada.';
      return;
    }

    this.selectInvalidoPorAula[id] = false;
    this.erro = null;
    this.confirmarAulaId = id;
  }

  cancelarConfirmacao(): void {
    if (this.acaoEmAndamento) return;
    this.confirmarAulaId = null;
  }

  confirmarRealizar(): void {
    if (this.confirmarAulaId === null || this.acaoEmAndamento) return;

    const id = this.confirmarAulaId;
    const profissionalId = this.profissionalSelecionadoPorAula[id];
    if (!profissionalId) {
      this.selectInvalidoPorAula[id] = true;
      this.erro = 'Selecione um profissional para marcar a aula como realizada.';
      this.confirmarAulaId = null;
      return;
    }

    this.acaoEmAndamento = true;
    this.service.realizar(id, profissionalId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.acaoEmAndamento = false;
        this.confirmarAulaId = null;
        this.exibirSucesso('Aula marcada como realizada.');
        this.carregar();
      },
      error: () => {
        this.acaoEmAndamento = false;
        this.confirmarAulaId = null;
        this.erro = 'Erro ao marcar aula como realizada.';
        this.cdr.markForCheck();
      }
    });
  }

  solicitarRemarcar(aula: AulaResponseDTO): void {
    if (this.acaoEmAndamento) return;
    this.aulaEmRemarcacao = aula;
    this.erro = null;
  }

  cancelarRemarcar(): void {
    this.aulaEmRemarcacao = null;
  }

  aoConcluirRemarcacao(): void {
    this.aulaEmRemarcacao = null;
    this.exibirSucesso('Aula remarcada.');
    // Recarrega em vez de trocar a aula na lista: a data é o critério de
    // ordenação da listagem, e a aula remarcada muda de lugar.
    this.carregar();
  }

  private exibirSucesso(mensagem: string): void {
    this.sucesso = mensagem;
    if (this.successTimer !== null) {
      clearTimeout(this.successTimer);
    }
    this.successTimer = setTimeout(() => {
      this.sucesso = null;
      this.cdr.markForCheck();
    }, 4000);
  }
}
