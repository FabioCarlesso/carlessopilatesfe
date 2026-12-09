import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  signal,
  ViewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, distinctUntilChanged, forkJoin, map, Observable, of } from 'rxjs';
import { BloqueioAgendaResponseDTO } from '../../../core/models/bloqueio-agenda';
import { ListaEsperaResponseDTO } from '../../../core/models/lista-espera';
import {
  AulaResponseDTO,
  DESFECHO_AUSENCIA_LABEL,
  MODALIDADE_AULA_LABEL,
  StatusConfirmacao
} from '../../../core/models/plano';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { SessaoResponseDTO, SessaoTipo, SESSAO_TIPO_LABEL } from '../../../core/models/sessao';
import { PAPEIS, abreNaAgenda } from '../../../core/models/auth';
import { AulaService } from '../../../core/services/aula.service';
import { AuthService } from '../../../core/services/auth.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { ListaEsperaService } from '../../../core/services/lista-espera.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { SessaoService } from '../../../core/services/sessao.service';
import { ConfirmarDialogComponent } from '../../../shared/components/confirmar-dialog/confirmar-dialog.component';
import { AulaDoNaoVem, NaoVemDialogComponent } from '../../../shared/components/nao-vem-dialog/nao-vem-dialog.component';
import {
  AulaDaRemarcacao,
  RemarcarAulaDialogComponent
} from '../../../shared/components/remarcar-aula-dialog/remarcar-aula-dialog.component';
import { AulaDetalhesFormComponent } from '../../../shared/components/aula-detalhes-form/aula-detalhes-form.component';
import { lerPreferenciaAberto, QuadroRecadosComponent } from '../../../shared/components/quadro-recados/quadro-recados.component';
import { descreverMarcacao } from '../../../shared/utils/confirmacao';
import { diaDosRecados } from '../../../shared/utils/recados';
import { extrairMensagemErro } from '../../../shared/utils/api-error';
import { normalizarHora } from '../../../shared/utils/hora';
import {
  agruparBloqueiosPorDia,
  bloqueiosDaAgenda,
  descreverBloqueio,
  ehDoEstudio,
  ocorrenciaComoBloqueio,
  podeAlterarBloqueio,
  rotuloCurtoBloqueio
} from '../../../shared/utils/bloqueio-agenda';
import {
  BloqueioDialogComponent,
  BloqueioDialogInicial
} from '../../../shared/components/bloqueio-dialog/bloqueio-dialog.component';
import { ehDataIsoValida } from '../../../shared/utils/renovacao-plano';
import { avisoDeInteressados, faixaDoAgendamento } from '../../../shared/utils/lista-espera';
import {
  CALENDARIO_STATUS_LABEL,
  CalendarioDia,
  CalendarioEvento,
  CalendarioGrade,
  CalendarioOrigem,
  CalendarioStatus,
  DIAS_SEMANA_ABREVIADO,
  DIAS_SEMANA_EXTENSO,
  etiquetaModalidade,
  formatarDiaExtenso,
  hojeIso,
  intervaloDoPeriodo,
  mapearEventosComPaciente,
  montarGrade,
  navegarPeriodo,
  paraData,
  temDetalhesAula
} from '../../../shared/utils/calendario';
import {
  PAGAMENTO_EM_ABERTO_CLASSE,
  PAGAMENTO_EM_ABERTO_CURTO,
  PAGAMENTO_EM_ABERTO_LABEL
} from '../../../shared/utils/pagamento-aula';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { AgendaRecepcaoComponent } from '../agenda-recepcao/agenda-recepcao.component';
import {
  rotuloAcaoPorSituacao,
  SITUACAO_ATENDIMENTO_CLASSE,
  SITUACAO_ATENDIMENTO_DESCRICAO,
  SITUACAO_ATENDIMENTO_LABEL,
  SITUACAO_ATENDIMENTO_MARCA
} from '../../../shared/utils/atendimento';
import {
  colunasDaImpressao,
  formatarGeradoEm,
  LinhaImpressao,
  montarLinhasDaSemana,
  nomeDoArquivoDaImpressao,
  nomeParaFolha,
  ordenarEventosDoDia,
  regraDePagina,
  siglasDosProfissionais
} from '../../../shared/utils/agenda-impressao';
import {
  corDoProfissional,
  CorProfissional,
  mapaDeCores,
  nomesCurtosDosProfissionais,
  ROTULO_SEM_PROFISSIONAL
} from '../../../shared/utils/agenda-recepcao';

/**
 * Classe do `body` enquanto a agenda está aberta: é ela que, no `@media print`
 * global, esconde a navbar e o resto da casca da aplicação. Fica no `body` (e
 * não só no clique do botão) para que o Ctrl+P do navegador imprima a mesma
 * folha que o botão **Imprimir**.
 */
export const CLASSE_BODY_IMPRIMIVEL = 'agenda-imprimivel';
/** `id` do `<style>` com a regra `@page` da vista atual. */
export const ID_ESTILO_PAGINA = 'agenda-impressao-pagina';

/** Fisio na legenda da folha impressa (issue #358). */
export interface LegendaImpressao {
  profissionalId: number | null;
  sigla: string;
  nome: string;
  estilo: Record<string, string>;
}

/**
 * Visões da agenda do estúdio. O calendário do paciente também oferece a
 * mensal, que aqui ficaria ilegível: um mês inteiro de atendimentos de **todos**
 * os pacientes não cabe numa célula de 92px.
 *
 * A `recepcao` (issue #332) é a semana como a planilha da recepção — horário ×
 * dia, com uma sub-linha e uma cor por fisio. O período dela é a semana.
 */
export type AgendaVisao = 'semanal' | 'diaria' | 'recepcao';

const VISOES: readonly AgendaVisao[] = ['semanal', 'diaria', 'recepcao'];

/**
 * Onde fica a última visão escolhida: a recepção abre a agenda o dia todo e não
 * deveria trocar de visão a cada entrada na tela.
 */
export const CHAVE_VISAO_AGENDA = 'carlesso.agenda-visao';

/** Visão salva, ou `semanal` quando não há uma válida (ou o `localStorage` falha). */
export function visaoSalva(armazenamento: Pick<Storage, 'getItem'> | null): AgendaVisao {
  try {
    const valor = armazenamento?.getItem(CHAVE_VISAO_AGENDA);
    return VISOES.includes(valor as AgendaVisao) ? (valor as AgendaVisao) : 'semanal';
  } catch {
    return 'semanal';
  }
}

/**
 * O filtro de tipo mistura o tipo da sessão com a origem "aula": para quem
 * olha a agenda, "Pilates", "Fisioterapia" e "Aula" são três coisas na mesma
 * escala, e não dois eixos.
 */
export type AgendaFiltroTipo = 'todos' | SessaoTipo | 'AULA';
export type AgendaFiltroStatus = 'todos' | CalendarioStatus;
type AgendaAcao = 'realizar' | 'cancelar';

/** Página de profissionais grande o bastante para caber o quadro do estúdio. */
const TAMANHO_PAGINA_PROFISSIONAIS = 100;

/**
 * Agenda geral do estúdio (issue #125): todas as aulas e sessões do período, de
 * todos os pacientes. Até aqui as duas coleções só podiam ser consultadas
 * **por paciente**, e responder "o que acontece no estúdio esta semana?" exigia
 * varrer paciente por paciente.
 *
 * Diferente do calendário do paciente (issue #119), que carrega o prontuário
 * inteiro de uma vez e recorta no cliente, aqui a coleção é **do período**:
 * trocar de semana ou de dia busca de novo, porque o estúdio inteiro num ano
 * não caberia numa resposta só (a API limita o período a 92 dias e a resposta a
 * 5000 registros). Já os filtros são recorte no cliente, sobre o que o período
 * trouxe: não custam ida ao servidor e permitem o filtro combinado "Aula", que
 * nenhum par de parâmetros do endpoint expressa.
 */
@Component({
  selector: 'app-agenda',
  imports: [
    FormsModule,
    RouterLink,
    ConfirmarDialogComponent,
    CarregandoComponent,
    AgendaRecepcaoComponent,
    BloqueioDialogComponent,
    NaoVemDialogComponent,
    RemarcarAulaDialogComponent,
    AulaDetalhesFormComponent,
    QuadroRecadosComponent
  ],
  templateUrl: './agenda.component.html',
  styleUrl: './agenda.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AgendaComponent implements OnInit, OnDestroy {
  /** Restaurada do `localStorage` no `ngOnInit`, antes da primeira carga. */
  visao: AgendaVisao = 'semanal';
  /**
   * Data do relógio, resolvida uma vez na inicialização. Não é lida no template
   * (que a reavaliaria a cada ciclo de detecção de mudanças) nem dentro das
   * funções de grade, que a recebem por parâmetro para o spec poder fixá-la.
   */
  readonly hoje = hojeIso();
  /** Dia âncora do período exibido; começa em hoje e é o que a navegação move. */
  referencia = this.hoje;

  /** Tudo o que o período trouxe, antes do recorte dos filtros. */
  eventos: CalendarioEvento[] = [];
  grade: CalendarioGrade = montarGrade('semanal', this.referencia, [], this.hoje);
  profissionais: ProfissionalResponseDTO[] = [];

  /**
   * Bloqueios do período (issue #135): feriados, manutenções e eventos em que o
   * estúdio não funciona, e os da agenda de cada fisio (issue #333). Chegam como
   * **ocorrências** — um item por dia, já com a recorrência expandida pela API —
   * no formato do bloqueio (`ocorrenciaComoBloqueio`). Não passam pelos
   * filtros, que recortam **eventos**.
   */
  bloqueios: BloqueioAgendaResponseDTO[] = [];
  /** Diálogo de bloqueio aberto (issue #333): criar (`id` nulo) ou editar. */
  bloqueioDialog: { id: number | null; inicial: BloqueioDialogInicial | null; data: string | null } | null = null;
  /**
   * Índice `dia -> bloqueios`, montado uma vez por carga em vez de refiltrado em
   * cada célula da grade — com `OnPush` o filtro seria refeito a cada ciclo de
   * detecção de mudanças.
   */
  private bloqueiosPorDia = new Map<string, BloqueioAgendaResponseDTO[]>();

  filtro: { profissionalId: 'todos' | number; tipo: AgendaFiltroTipo; status: AgendaFiltroStatus } = {
    profissionalId: 'todos',
    tipo: 'todos',
    status: 'todos'
  };
  filtrosAbertos = false;

  loading = false;
  /**
   * Falha da **carga** do período: esconde a grade, que não teria o que
   * mostrar. Separada de `erroAcao` de propósito — uma ação que falha não pode
   * apagar da tela a agenda que continua válida.
   */
  erro: string | null = null;
  erroAcao: string | null = null;
  sucesso: string | null = null;

  /** Evento aberto no painel de detalhe; `null` com o painel fechado. */
  eventoSelecionado: CalendarioEvento | null = null;
  /**
   * Profissional escolhido para concluir uma aula que ainda não tem um. O
   * `PATCH /aulas/{id}/realizar` exige o profissional, e a aula pode chegar sem
   * nenhum atribuído.
   */
  profissionalDaAcao: number | null = null;
  profissionalInvalido = false;
  acaoPendente: AgendaAcao | null = null;
  acaoEmAndamento = false;
  /**
   * Interessados na faixa da sessão que está para ser cancelada (issue #137).
   * Consultados ao pedir a confirmação e limpos ao fechá-la: a fila muda, e uma
   * lista guardada da confirmação anterior descreveria outro horário.
   */
  interessados: ListaEsperaResponseDTO[] = [];

  private successTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Agenda impressa (issue #291). As duas coleções derivam da mesma grade da
   * tela, já recortada pelos filtros, e são remontadas junto com ela em
   * `atualizarGrade` — a folha não pode mostrar um período ou um profissional
   * diferente do que está na tela.
   */
  linhasImpressao: LinhaImpressao[] = [];
  diasImpressao: CalendarioDia[] = [];
  /** Data e hora do cabeçalho da folha; renovada a cada impressão, pelo botão ou pelo Ctrl+P. */
  geradoEm = formatarGeradoEm();
  /**
   * Fisios que aparecem na folha, com sigla e cor (issue #358). A cor é a mesma
   * da Recepção, sempre nos tons do tema claro: a folha é branca mesmo com o
   * tema escuro.
   */
  legendaImpressao: LegendaImpressao[] = [];
  private siglasImpressao = new Map<number | null, string>();
  private estilosImpressao = new Map<number | null, Record<string, string>>();
  /** Título da aba antes da impressão, devolvido no `afterprint`. */
  private tituloAntesDaImpressao: string | null = null;
  private readonly aoIniciarImpressao = () => this.prepararTituloDaImpressao();
  private readonly aoTerminarImpressao = () => this.restaurarTitulo();

  private readonly documento = inject(DOCUMENT);
  private readonly route = inject(ActivatedRoute);
  private estiloPagina: HTMLStyleElement | null = null;

  readonly diasSemana = DIAS_SEMANA_ABREVIADO.map((abreviado, indice) => ({
    abreviado,
    extenso: DIAS_SEMANA_EXTENSO[indice]
  }));

  readonly opcoesTipo: { valor: AgendaFiltroTipo; rotulo: string }[] = [
    { valor: 'PILATES', rotulo: SESSAO_TIPO_LABEL.PILATES },
    { valor: 'FISIOTERAPIA', rotulo: SESSAO_TIPO_LABEL.FISIOTERAPIA },
    { valor: 'AULA', rotulo: 'Aula' }
  ];

  readonly opcoesStatus: { valor: CalendarioStatus; rotulo: string }[] = [
    { valor: 'AGENDADA', rotulo: CALENDARIO_STATUS_LABEL.AGENDADA },
    { valor: 'REALIZADA', rotulo: CALENDARIO_STATUS_LABEL.REALIZADA },
    { valor: 'CANCELADA', rotulo: CALENDARIO_STATUS_LABEL.CANCELADA }
  ];

  /**
   * A forma do chip diz a origem e a cor diz a situação, como no calendário do
   * paciente. Ficam em mapas, e não concatenados no template, para que
   * `evento-SESSAO` não vire nome de classe.
   */
  private readonly classeOrigem: Record<CalendarioOrigem, string> = {
    SESSAO: 'evento-sessao',
    AULA: 'evento-aula'
  };

  private readonly classeStatus: Record<CalendarioStatus, string> = {
    AGENDADA: 'evento-agendada',
    REALIZADA: 'evento-realizada',
    CANCELADA: 'evento-cancelada'
  };

  /**
   * As cinco combinações que de fato aparecem: a aula não tem cancelamento na
   * API (só o booleano `realizada`), e anunciar uma "aula cancelada" que nunca
   * chega a existir só confundiria a leitura da grade.
   */
  readonly legenda = [
    { chave: 'sessao-agendada', origem: 'SESSAO' as const, status: 'AGENDADA' as const, rotulo: 'Sessão agendada' },
    { chave: 'sessao-realizada', origem: 'SESSAO' as const, status: 'REALIZADA' as const, rotulo: 'Sessão realizada' },
    { chave: 'sessao-cancelada', origem: 'SESSAO' as const, status: 'CANCELADA' as const, rotulo: 'Sessão cancelada' },
    { chave: 'aula-agendada', origem: 'AULA' as const, status: 'AGENDADA' as const, rotulo: 'Aula agendada' },
    { chave: 'aula-realizada', origem: 'AULA' as const, status: 'REALIZADA' as const, rotulo: 'Aula realizada' }
  ].map(item => ({
    ...item,
    classes: `evento-marca ${this.classeOrigem[item.origem]} ${this.classeStatus[item.status]}`
  }));

  /** Indicador do atendimento da aula (issue #303): badge na lista e no painel, marca curta no chip. */
  readonly situacaoLabel = SITUACAO_ATENDIMENTO_LABEL;
  readonly situacaoDescricao = SITUACAO_ATENDIMENTO_DESCRICAO;
  readonly situacaoClasse = SITUACAO_ATENDIMENTO_CLASSE;
  readonly situacaoMarca = SITUACAO_ATENDIMENTO_MARCA;
  readonly legendaAtendimento = [
    { marca: SITUACAO_ATENDIMENTO_MARCA.EVOLUIDA, rotulo: 'Aula evoluída' },
    { marca: SITUACAO_ATENDIMENTO_MARCA.SEM_EVOLUCAO, rotulo: 'Aula realizada sem evolução' }
  ];
  readonly desfechoLabel = DESFECHO_AUSENCIA_LABEL;
  readonly modalidadeLabel = MODALIDADE_AULA_LABEL;
  readonly etiquetaModalidade = etiquetaModalidade;
  readonly temDetalhes = temDetalhesAula;
  readonly pagamentoLabel = PAGAMENTO_EM_ABERTO_LABEL;
  readonly pagamentoCurto = PAGAMENTO_EM_ABERTO_CURTO;
  readonly pagamentoClasse = PAGAMENTO_EM_ABERTO_CLASSE;

  /** Aula com o diálogo "Não vem" aberto (issue #334). */
  naoVemAlvo: AulaDoNaoVem | null = null;

  /** Aula com o diálogo "Remarcar" aberto (issue #349). */
  remarcarAlvo: AulaDaRemarcacao | null = null;

  /**
   * Elemento que abriu o painel, para devolver o foco ao fechar — mesmo
   * contrato do `ConfirmarDialogComponent`. Sem isso o Tab seguinte recomeça do
   * topo da página, já que fechar destrói o elemento que estava focado.
   */
  private disparadorDoPainel: HTMLElement | null = null;

  /**
   * O painel de detalhe abre longe do chip clicado (fica sob a barra de
   * período), então o foco precisa ir junto — senão o Tab seguinte continuaria
   * de onde estava e o leitor de tela não anunciaria nada. O setter dispara na
   * resolução da query, isto é, **quando o painel entra no DOM**: trocar de
   * evento com o painel já aberto não o reexecuta, e é o `aria-live` do painel
   * que anuncia o conteúdo novo nesse caso.
   */
  @ViewChild('painelDetalhe') set painelDetalhe(painel: ElementRef<HTMLElement> | undefined) {
    painel?.nativeElement.focus();
  }

  constructor(
    private sessaoService: SessaoService,
    private aulaService: AulaService,
    private profissionalService: ProfissionalService,
    private bloqueioService: BloqueioAgendaService,
    private listaEsperaService: ListaEsperaService,
    private authService: AuthService,
    private destroyRef: DestroyRef,
    private cdr: ChangeDetectorRef
  ) {}

  /**
   * Período que a visão carrega: a Recepção é a semana, com outra leitura. É ele
   * — e não a visão — que vai para a grade, a navegação e a folha impressa.
   */
  get periodo(): 'semanal' | 'diaria' {
    return this.visao === 'diaria' ? 'diaria' : 'semanal';
  }

  private armazenamento(): Storage | null {
    try {
      return this.documento.defaultView?.localStorage ?? null;
    } catch {
      return null;
    }
  }

  ngOnInit(): void {
    this.visao = visaoSalva(this.armazenamento());
    this.documento.body.classList.add(CLASSE_BODY_IMPRIMIVEL);
    this.estiloPagina = this.documento.createElement('style');
    this.estiloPagina.id = ID_ESTILO_PAGINA;
    this.estiloPagina.textContent = regraDePagina(this.periodo);
    this.documento.head.appendChild(this.estiloPagina);
    // `beforeprint`/`afterprint` cobrem o botão e o Ctrl+P (issue #358).
    this.documento.defaultView?.addEventListener('beforeprint', this.aoIniciarImpressao);
    this.documento.defaultView?.addEventListener('afterprint', this.aoTerminarImpressao);

    this.aplicarFiltroDoProfissionalLogado();
    this.carregarProfissionais();
    this.abrirNaDataDaUrl();
  }

  /**
   * `/agenda?data=yyyy-MM-dd` abre no período daquele dia (issue #356); data
   * ausente ou inválida abre no atual. Escuta em vez de ler uma vez porque o
   * Angular reaproveita a tela quando só a query muda: sem isso, o item
   * "Agenda" do menu não sairia da semana aberta pelo link.
   */
  private abrirNaDataDaUrl(): void {
    this.route.queryParamMap
      .pipe(
        map(params => params.get('data')),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(data => {
        this.referencia = ehDataIsoValida(data) ? data : this.hoje;
        this.carregar();
      });
  }

  /**
   * Quem só atende abre a agenda já filtrada nos próprios atendimentos (#312):
   * o profissional vinculado ao usuário vem na sessão (login/refresh, o mesmo
   * dado de `GET /users/me`). O filtro continua livre — "Limpar filtros" ou
   * "Todos os profissionais" mostram o estúdio inteiro. Sem vínculo, ou para
   * o admin que também atende, a agenda abre sem filtro, como antes.
   */
  private aplicarFiltroDoProfissionalLogado(): void {
    if (!abreNaAgenda(this.authService.getCurrentUserRoles())) return;
    const profissionalId = this.authService.getProfissionalVinculadoId();
    if (profissionalId === null) return;
    this.filtro = { ...this.filtro, profissionalId };
  }

  ngOnDestroy(): void {
    if (this.successTimer !== null) clearTimeout(this.successTimer);
    // Sem isto a regra `@page` e o esconderijo da navbar vazariam para a
    // impressão de qualquer outra tela.
    this.documento.body.classList.remove(CLASSE_BODY_IMPRIMIVEL);
    this.estiloPagina?.remove();
    this.estiloPagina = null;
    this.documento.defaultView?.removeEventListener('beforeprint', this.aoIniciarImpressao);
    this.documento.defaultView?.removeEventListener('afterprint', this.aoTerminarImpressao);
    this.restaurarTitulo();
  }

  /**
   * Abre a impressão do navegador com o período e os filtros da tela. A folha
   * já está no DOM, escondida pelo CSS de tela; só falta renovar a hora do
   * cabeçalho antes de o navegador fotografar a página — daí o
   * `detectChanges` síncrono, já que `print()` bloqueia antes do próximo ciclo.
   */
  imprimir(): void {
    if (this.loading || this.erro) return;
    this.geradoEm = formatarGeradoEm();
    this.cdr.detectChanges();
    this.documento.defaultView?.print();
  }

  /**
   * Nome que o Chrome sugere para o PDF (issue #358): ele usa o título do
   * documento, então o título vira o período durante a impressão. Também renova
   * a hora do cabeçalho, para o Ctrl+P sair igual ao botão.
   */
  get nomeDoArquivo(): string {
    const doPeriodo = this.grade.dias.filter(dia => dia.doPeriodo);
    const inicio = doPeriodo[0]?.dia ?? this.referencia;
    const fim = doPeriodo[doPeriodo.length - 1]?.dia ?? this.referencia;
    let profissional: string | null = null;
    if (this.filtro.profissionalId !== 'todos') {
      const id = this.filtro.profissionalId;
      const curtos = nomesCurtosDosProfissionais(
        this.profissionais.map(p => ({ profissionalId: p.id, profissional: p.nome }))
      );
      profissional = curtos.get(id) ?? this.profissionais.find(p => p.id === id)?.nome ?? null;
    }
    return nomeDoArquivoDaImpressao(inicio, fim, profissional);
  }

  private prepararTituloDaImpressao(): void {
    if (this.tituloAntesDaImpressao === null) this.tituloAntesDaImpressao = this.documento.title;
    this.documento.title = this.nomeDoArquivo;
    this.geradoEm = formatarGeradoEm();
    this.cdr.detectChanges();
  }

  private restaurarTitulo(): void {
    if (this.tituloAntesDaImpressao === null) return;
    this.documento.title = this.tituloAntesDaImpressao;
    this.tituloAntesDaImpressao = null;
  }

  /** Nome do profissional filtrado, para o cabeçalho da folha. */
  get profissionalDaImpressao(): string {
    if (this.filtro.profissionalId === 'todos') return 'Todos os profissionais';
    return this.profissionais.find(p => p.id === this.filtro.profissionalId)?.nome ?? 'Profissional selecionado';
  }

  /** Tipo e situação filtrados; vazio quando só o profissional (ou nada) está filtrado. */
  get outrosFiltrosDaImpressao(): string {
    const partes: string[] = [];
    if (this.filtro.tipo !== 'todos') {
      partes.push(this.opcoesTipo.find(o => o.valor === this.filtro.tipo)?.rotulo ?? String(this.filtro.tipo));
    }
    if (this.filtro.status !== 'todos') {
      partes.push(CALENDARIO_STATUS_LABEL[this.filtro.status]);
    }
    return partes.join(' · ');
  }

  /** "Agenda semanal" ou "Agenda do dia", no título da folha. */
  get tituloDaImpressao(): string {
    return this.periodo === 'semanal' ? 'Agenda semanal' : 'Agenda do dia';
  }

  /**
   * Só alimenta o filtro por profissional e o select de conclusão da aula. Uma
   * falha aqui não impede de ler a agenda, então não acende a faixa de erro —
   * as duas listas simplesmente ficam vazias.
   */
  private carregarProfissionais(): void {
    this.profissionalService.listar(0, TAMANHO_PAGINA_PROFISSIONAIS)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
      next: page => {
        this.profissionais = page.content;
        // As cores e as siglas da folha dependem da lista (issue #358).
        this.montarFolha();
        this.cdr.markForCheck();
      },
      error: () => {
        this.profissionais = [];
        this.cdr.markForCheck();
      }
    });
  }

  carregar(): void {
    const { inicio, fim } = intervaloDoPeriodo(this.periodo, this.referencia);

    this.loading = true;
    this.erro = null;
    this.erroAcao = null;
    this.fecharDetalhe();

    forkJoin({
      sessoes: this.sessaoService.listarPorPeriodo(inicio, fim),
      aulas: this.aulaService.listarPorPeriodo(inicio, fim),
      // Os bloqueios entram no mesmo `forkJoin` para não dessincronizar do
      // período, mas com a falha absorvida: eles são um aviso sobre a agenda, e
      // derrubar a grade inteira porque o feriado não carregou trocaria a
      // informação principal pela acessória. Sem eles a agenda apenas deixa de
      // marcar os dias bloqueados.
      bloqueios: this.carregarBloqueios(inicio, fim)
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ sessoes, aulas, bloqueios }: {
          sessoes: SessaoResponseDTO[];
          aulas: AulaResponseDTO[];
          bloqueios: BloqueioAgendaResponseDTO[];
        }) => {
          this.eventos = mapearEventosComPaciente(sessoes, aulas, this.authService.hasAnyRole(PAPEIS.cobranca));
          this.bloqueios = bloqueios;
          this.atualizarGrade();
          this.loading = false;
          this.cdr.markForCheck();
        },
        // O `forkJoin` colapsa as duas falhas num ramo só, então a mensagem não
        // pode culpar nenhuma das duas listagens em particular.
        error: err => {
          this.eventos = [];
          this.bloqueios = [];
          this.atualizarGrade();
          this.erro = extrairMensagemErro(err, 'Não foi possível carregar a agenda.');
          this.loading = false;
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Ocorrências do período, de todos os fisios e do estúdio. Se a API ainda não
   * tiver a rota (anterior à carlessopilatesapi#274), cai na listagem antiga,
   * que só tem bloqueios avulsos do estúdio — melhor do que perder o feriado.
   */
  private carregarBloqueios(inicio: string, fim: string): Observable<BloqueioAgendaResponseDTO[]> {
    return this.bloqueioService.listarOcorrencias(inicio, fim).pipe(
      map(ocorrencias => ocorrencias.map(ocorrenciaComoBloqueio)),
      catchError(() =>
        this.bloqueioService.listarPorPeriodo(inicio, fim).pipe(
          catchError(() => of([] as BloqueioAgendaResponseDTO[]))
        )
      )
    );
  }

  /**
   * Bloqueios que as visões semanal e diária marcam no dia: os do estúdio e,
   * com o filtro num fisio, os dele. Sem filtro, o bloqueio de um fisio não
   * pinta o dia inteiro do estúdio (issue #333) — ele aparece na Recepção, na
   * linha do fisio.
   */
  private bloqueiosVisiveis(): BloqueioAgendaResponseDTO[] {
    const profissionalId = this.filtro.profissionalId === 'todos' ? null : this.filtro.profissionalId;
    return bloqueiosDaAgenda(this.bloqueios, profissionalId);
  }

  /**
   * Único ponto que remonta a grade: visão, navegação, filtros e carga passam
   * todos por aqui, então não há como o cabeçalho anunciar um período e as
   * células mostrarem outro. Com `OnPush` o `markForCheck` é obrigatório — os
   * cliques já marcam a view suja, mas a remontagem disparada pela carga não
   * marcaria.
   */
  private atualizarGrade(): void {
    this.grade = montarGrade(this.periodo, this.referencia, this.eventosFiltrados(), this.hoje);
    this.bloqueiosPorDia = agruparBloqueiosPorDia(this.bloqueiosVisiveis(), this.grade.dias.map(dia => dia.dia));
    this.montarFolha();
    if (this.estiloPagina) this.estiloPagina.textContent = regraDePagina(this.periodo);
    this.cdr.markForCheck();
  }

  /**
   * Folha impressa: colunas (sem o domingo vazio), linhas, legenda, siglas e
   * cores. Sai da mesma grade da tela, então não diverge dela.
   */
  private montarFolha(): void {
    this.diasImpressao = this.periodo === 'semanal'
      ? colunasDaImpressao(this.grade.dias, dia => this.bloqueiosDoDia(dia).length > 0)
      : this.grade.dias.filter(dia => dia.doPeriodo);
    this.linhasImpressao = this.periodo === 'semanal' ? montarLinhasDaSemana(this.diasImpressao) : [];

    const nomes = new Map<number | null, string>();
    for (const dia of this.diasImpressao) {
      for (const evento of dia.eventos) {
        if (nomes.has(evento.profissionalId)) continue;
        const cadastro = this.profissionais.find(p => p.id === evento.profissionalId)?.nome;
        nomes.set(
          evento.profissionalId,
          evento.profissionalId === null ? ROTULO_SEM_PROFISSIONAL : cadastro ?? evento.profissional ?? `Profissional ${evento.profissionalId}`
        );
      }
    }
    const presentes = [...nomes.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : a - b));
    this.siglasImpressao = siglasDosProfissionais(presentes.map(id => ({ profissionalId: id, profissional: nomes.get(id) as string })));
    const cores = mapaDeCores(this.profissionais);
    this.estilosImpressao = new Map(presentes.map(id => [id, this.estiloDaCorImpressa(corDoProfissional(id, cores))]));
    this.legendaImpressao = presentes.map(id => ({
      profissionalId: id,
      sigla: this.siglasImpressao.get(id) as string,
      nome: nomeParaFolha(nomes.get(id)),
      estilo: this.estilosImpressao.get(id) as Record<string, string>
    }));
  }

  private estiloDaCorImpressa(cor: CorProfissional): Record<string, string> {
    return {
      '--imp-fundo': cor.claro.fundo,
      '--imp-texto': cor.claro.texto,
      '--imp-destaque': cor.claro.destaque
    };
  }

  /** Sigla do fisio do evento na folha. */
  siglaNaFolha(evento: CalendarioEvento): string {
    return this.siglasImpressao.get(evento.profissionalId) ?? '';
  }

  /** Cor do fisio do evento na folha, nos tons do tema claro. */
  estiloNaFolha(evento: CalendarioEvento): Record<string, string> | null {
    return this.estilosImpressao.get(evento.profissionalId) ?? null;
  }

  /** "Seg 07": o rótulo sai da data, porque a coluna do domingo pode ir para o fim ou sumir. */
  cabecalhoDoDiaImpresso(dia: CalendarioDia): string {
    return `${DIAS_SEMANA_ABREVIADO[paraData(dia.dia).getDay()]} ${String(dia.numero).padStart(2, '0')}`;
  }

  /** "MARIA DA SILVA" vira "Maria da Silva" só na folha. */
  nomeNaFolha(nome: string | null | undefined): string {
    return nomeParaFolha(nome);
  }

  /** Recorte no cliente sobre o que o período trouxe. */
  private eventosFiltrados(): CalendarioEvento[] {
    return this.eventos.filter(evento => {
      if (this.filtro.profissionalId !== 'todos' && evento.profissionalId !== this.filtro.profissionalId) return false;
      if (this.filtro.status !== 'todos' && evento.status !== this.filtro.status) return false;
      if (this.filtro.tipo === 'todos') return true;
      // "Aula" é a própria origem; os demais valores são o tipo da sessão.
      if (this.filtro.tipo === 'AULA') return evento.origem === 'AULA';
      return evento.tipo === this.filtro.tipo;
    });
  }

  aplicarFiltros(): void {
    this.fecharDetalhe();
    this.atualizarGrade();
  }

  limparFiltros(): void {
    this.filtro = { profissionalId: 'todos', tipo: 'todos', status: 'todos' };
    this.aplicarFiltros();
  }

  get temFiltroAtivo(): boolean {
    return this.filtrosAtivos > 0;
  }

  get filtrosAtivos(): number {
    return [this.filtro.profissionalId, this.filtro.tipo, this.filtro.status]
      .filter(valor => valor !== 'todos').length;
  }

  alternarFiltros(): void {
    this.filtrosAbertos = !this.filtrosAbertos;
  }

  /**
   * Trocar de visão preserva o dia âncora — sair da semana do dia 20 abre
   * exatamente o dia 20 — e busca de novo: o período mudou de tamanho.
   */
  alterarVisao(visao: AgendaVisao): void {
    if (this.visao === visao) return;
    const periodoAnterior = this.periodo;
    this.visao = visao;
    try {
      this.armazenamento()?.setItem(CHAVE_VISAO_AGENDA, visao);
    } catch {
      // Sem `localStorage` (modo privado, cota): a escolha vale só nesta tela.
    }
    // Semanal e Recepção mostram o mesmo período: trocar entre elas não busca
    // de novo, só fecha o painel, cujo evento pode não ter chip na outra leitura.
    if (this.periodo === periodoAnterior) {
      this.fecharDetalhe();
      this.atualizarGrade();
      return;
    }
    this.carregar();
  }

  navegar(direcao: -1 | 1): void {
    this.referencia = navegarPeriodo(this.periodo, this.referencia, direcao);
    this.carregar();
  }

  irParaHoje(): void {
    if (this.noPeriodoAtual) return;
    this.referencia = this.hoje;
    this.carregar();
  }

  get noPeriodoAtual(): boolean {
    return this.grade.dias.some(dia => dia.hoje && dia.doPeriodo);
  }

  get rotuloAnterior(): string {
    return this.periodo === 'diaria' ? 'Dia anterior' : 'Semana anterior';
  }

  get rotuloProximo(): string {
    return this.periodo === 'diaria' ? 'Próximo dia' : 'Próxima semana';
  }

  /**
   * Dias do período que têm evento **ou bloqueio**. É a lista da visão diária e
   * do mobile, onde a grade de 7 colunas não cabe. Sai da mesma `grade.dias` da
   * grade, então as duas leituras não podem divergir. O bloqueio entra no
   * critério porque um feriado sem nenhuma aula marcada é justamente o que
   * precisa aparecer — na visão diária ele seria a única coisa a mostrar.
   */
  get diasDaLista(): CalendarioDia[] {
    return this.grade.dias.filter(
      dia => dia.doPeriodo && (dia.eventos.length > 0 || this.bloqueiosDoDia(dia).length > 0)
    );
  }

  /** Bloqueios que cobrem a célula; lista vazia no dia sem bloqueio. */
  bloqueiosDoDia(dia: CalendarioDia): BloqueioAgendaResponseDTO[] {
    return this.bloqueiosPorDia.get(dia.dia) ?? [];
  }

  /**
   * Frase dos bloqueios do dia, usada no `title` do marcador, no rótulo
   * acessível da célula e na lista: o marcador é visual, e sem ela o leitor de
   * tela anunciaria um dia comum.
   */
  rotuloBloqueios(dia: CalendarioDia): string {
    const doDia = this.bloqueiosDoDia(dia);
    if (doDia.length === 0) return '';
    const prefixo = doDia.every(ehDoEstudio) ? 'Estúdio bloqueado' : 'Bloqueado';
    return `${prefixo}: ${doDia.map(descreverBloqueio).join('; ')}`;
  }

  /**
   * Marca curta da célula da grade, onde não cabe a frase inteira: o motivo do
   * primeiro bloqueio e, quando há mais de um no mesmo dia, quantos ficaram de
   * fora. A descrição completa continua no `title` e no rótulo da célula.
   */
  marcaBloqueio(dia: CalendarioDia): string {
    const doDia = this.bloqueiosDoDia(dia);
    if (doDia.length === 0) return '';
    const primeiro = rotuloCurtoBloqueio(doDia[0]);
    return doDia.length === 1 ? primeiro : `${primeiro} +${doDia.length - 1}`;
  }

  /** Rótulo acessível da célula, com o bloqueio quando houver. */
  rotuloDaCelula(dia: CalendarioDia): string {
    const base = dia.hoje ? `${dia.rotulo}, hoje` : dia.rotulo;
    const bloqueio = this.rotuloBloqueios(dia);
    return bloqueio ? `${base}. ${bloqueio}` : base;
  }

  /** Dias bloqueados dentro do período, para o resumo da região viva. */
  get diasBloqueados(): number {
    return this.grade.dias.filter(dia => dia.doPeriodo && this.bloqueiosDoDia(dia).length > 0).length;
  }

  /**
   * Texto da região viva que anuncia o período. Sem ele a navegação é silenciosa
   * para o leitor de tela: a grade inteira troca de conteúdo sem nenhum retorno.
   */
  get resumoPeriodo(): string {
    if (this.loading || this.erro) return '';
    const total = this.grade.totalEventos;
    const recorte = this.temFiltroAtivo ? ' (com filtros)' : '';
    const bloqueados = this.diasBloqueados;
    const aviso = bloqueados === 0
      ? ''
      : ` ${bloqueados} ${bloqueados === 1 ? 'dia bloqueado' : 'dias bloqueados'} no período.`;
    if (total === 0) return `${this.grade.titulo}: nenhuma sessão ou aula no período${recorte}.${aviso}`;
    return `${this.grade.titulo}: ${total} ${total === 1 ? 'evento' : 'eventos'} no período${recorte}.${aviso}`;
  }

  /**
   * Os dois mapas são totais sobre as uniões declaradas, mas o tipo não vale
   * como garantia do que chega no JSON: o mapeamento já trata uma situação fora
   * da união e cairia aqui como `undefined`, virando a classe literal
   * `"undefined"` no DOM. A classe ausente é omitida — sem os tokens de situação
   * o chip degrada para um contorno neutro em `currentColor`, e a situação real
   * continua escrita no `aria-label` e na linha da agenda.
   */
  classesDoEvento(evento: CalendarioEvento, base: string): string {
    return [
      base,
      this.classeOrigem[evento.origem],
      this.classeStatus[evento.status],
      // O riscado da planilha (issue #334): quem avisou que não vem.
      evento.confirmacao === 'NAO_VEM' ? 'evento-nao-vem' : ''
    ]
      .filter(Boolean)
      .join(' ');
  }

  // ---------------------------------------------------------------------------
  // Confirmação e ausência da aula (issue #334)
  // ---------------------------------------------------------------------------

  /**
   * Confirmar, Não vem e Desfazer no painel: só `ADMIN` e `RECEPCAO`, os papéis
   * que a API deixa marcar — o fisio vê o ✓ e o riscado, mas não marca —, e só
   * na aula que aceita confirmação (nem de feriado, nem reservada).
   */
  get podeMarcarConfirmacao(): boolean {
    const evento = this.eventoSelecionado;
    return (
      evento?.origem === 'AULA' &&
      !evento.feriado &&
      !evento.reservada &&
      this.authService.hasAnyRole(PAPEIS.confirmacao)
    );
  }

  /** Link para a tela de confirmações, para quem marca. */
  get podeAbrirConfirmacoes(): boolean {
    return this.authService.hasAnyRole(PAPEIS.confirmacao);
  }

  get confirmacaoDoSelecionado(): StatusConfirmacao {
    return this.eventoSelecionado?.confirmacao ?? 'PENDENTE';
  }

  /** "Não vem" só na aula ainda não dada e sem atendimento (a API recusa as outras com `409`). */
  get podeNaoVem(): boolean {
    const evento = this.eventoSelecionado;
    return (
      this.podeMarcarConfirmacao &&
      this.confirmacaoDoSelecionado !== 'NAO_VEM' &&
      evento?.status === 'AGENDADA' &&
      // Sem sessão vinculada: a aula pendente vem como `SEM_ATENDIMENTO` (ou
      // sem situação, com a API anterior); com sessão, a API recusa o `NAO_VEM`.
      (evento.atendimento ?? 'SEM_ATENDIMENTO') === 'SEM_ATENDIMENTO'
    );
  }

  /** "Confirmada por recepcao@… em 03/12 às 14:05", no painel. */
  marcacaoDoEvento(evento: CalendarioEvento): string | null {
    return descreverMarcacao({
      statusConfirmacao: evento.confirmacao ?? 'PENDENTE',
      confirmacaoPor: evento.confirmacaoPor ?? null,
      confirmacaoEm: evento.confirmacaoEm ?? null
    });
  }

  marcarConfirmacao(status: 'CONFIRMADA' | 'PENDENTE'): void {
    const evento = this.eventoSelecionado;
    if (evento === null || evento.origem !== 'AULA' || this.acaoEmAndamento) return;
    this.acaoEmAndamento = true;
    this.erroAcao = null;
    this.aulaService.confirmar(evento.id, { status })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.acaoEmAndamento = false;
          this.eventoSelecionado = null;
          this.disparadorDoPainel = null;
          this.exibirSucesso(status === 'CONFIRMADA' ? 'Aula confirmada.' : 'Confirmação desfeita: a aula voltou a pendente.');
          this.carregar();
          this.cdr.markForCheck();
        },
        error: err => {
          this.acaoEmAndamento = false;
          this.erroAcao = extrairMensagemErro(err, 'Não foi possível registrar a confirmação.');
          this.cdr.markForCheck();
        }
      });
  }

  abrirNaoVem(): void {
    const evento = this.eventoSelecionado;
    if (evento === null || this.acaoEmAndamento) return;
    this.erroAcao = null;
    this.naoVemAlvo = { id: evento.id, paciente: evento.paciente ?? evento.titulo, quando: this.dataDoDetalhe };
  }

  fecharNaoVem(): void {
    this.naoVemAlvo = null;
  }

  aoConcluirNaoVem(aula: AulaResponseDTO): void {
    this.naoVemAlvo = null;
    this.eventoSelecionado = null;
    this.disparadorDoPainel = null;
    this.exibirSucesso(
      aula.desfechoAusencia === 'REPOSICAO'
        ? 'Ausência registrada: a aula foi para as reposições pendentes.'
        : 'Ausência registrada: a aula foi dada como realizada.'
    );
    this.carregar();
  }

  /** O `409` do diálogo quer dizer que a aula mudou: a grade é recarregada por trás. */
  aoRecusarNaoVem(): void {
    this.carregar();
  }

  // ---------------------------------------------------------------------------
  // Remarcação da aula (issue #349)
  // ---------------------------------------------------------------------------

  /**
   * Todos os papéis da agenda remarcam, inclusive o fisio, que não marca a
   * confirmação. A API recusa a aula realizada (a de feriado é uma) e a
   * reservada; a sessão segue em "Editar/reagendar".
   */
  get podeRemarcar(): boolean {
    const evento = this.eventoSelecionado;
    return (
      evento?.origem === 'AULA' &&
      evento.status === 'AGENDADA' &&
      !evento.reservada &&
      this.authService.hasAnyRole(PAPEIS.agenda)
    );
  }

  abrirRemarcar(): void {
    const evento = this.eventoSelecionado;
    if (evento === null || this.acaoEmAndamento) return;
    this.erroAcao = null;
    this.remarcarAlvo = {
      id: evento.id,
      data: evento.dia,
      horario: evento.horario,
      profissionalId: evento.profissionalId,
      profissionalNome: evento.profissional,
      statusConfirmacao: evento.confirmacao
    };
  }

  fecharRemarcar(): void {
    this.remarcarAlvo = null;
  }

  /**
   * A agenda fica no período em que está, mesmo que a aula tenha ido para outra
   * semana; por isso a mensagem diz para onde ela foi. Data e horário são os da
   * resposta: o horário em branco no diálogo mantém o da aula.
   */
  aoConcluirRemarcacao(aula: AulaResponseDTO): void {
    this.remarcarAlvo = null;
    this.eventoSelecionado = null;
    this.disparadorDoPainel = null;
    const quando = descreverQuando(aula.data.slice(0, 10), normalizarHora(aula.horario));
    this.exibirSucesso(`Aula de ${aula.pacienteNome} remarcada para ${quando}.`);
    this.carregar();
  }

  // ---------------------------------------------------------------------------
  // Quadro de recados (issue #336)
  // ---------------------------------------------------------------------------

  /** Na visão Recepção, o quadro recolhido libera a lateral para a grade (issue #350). */
  readonly recadosAbertos = signal(lerPreferenciaAberto());

  /** Toda a equipe vê o quadro; a agenda já é só dos papéis da agenda. */
  get quadroRecadosVisivel(): boolean {
    return this.authService.hasAnyRole(PAPEIS.equipe);
  }

  /** O dia da visão diária; na semana, hoje se ela o contém, senão o primeiro dia. */
  get dataDosRecados(): string {
    const { inicio, fim } = intervaloDoPeriodo(this.periodo, this.referencia);
    return diaDosRecados(inicio, fim, this.hoje);
  }

  /** O filtro do quadro acompanha o profissional da agenda: o fisio abre nos próprios recados (e nos gerais). */
  get profissionalDosRecados(): number | null {
    return typeof this.filtro.profissionalId === 'number' ? this.filtro.profissionalId : null;
  }

  // ---------------------------------------------------------------------------
  // Modalidade e observação da aula (issue #335)
  // ---------------------------------------------------------------------------

  /**
   * Os papéis da agenda editam modalidade e observação de qualquer aula, em
   * qualquer estado (carlessopilatesapi#276): são anotações, não mexem em vaga,
   * repasse nem confirmação.
   */
  get podeEditarDetalhes(): boolean {
    return this.eventoSelecionado?.origem === 'AULA' && this.authService.hasAnyRole(PAPEIS.agenda);
  }

  aoSalvarDetalhes(): void {
    this.eventoSelecionado = null;
    this.disparadorDoPainel = null;
    this.exibirSucesso('Modalidade e observação salvas.');
    this.carregar();
  }

  // ---------------------------------------------------------------------------
  // Bloqueio da agenda (issue #333)
  // ---------------------------------------------------------------------------

  /**
   * O botão "Bloquear horário" aparece para quem bloqueia alguma agenda: o
   * admin, a recepção e o fisio com usuário vinculado.
   */
  get podeBloquear(): boolean {
    const papeis = this.authService.getCurrentUserRoles();
    const vinculado = this.authService.getProfissionalVinculadoId();
    return papeis.includes('ADMIN') || papeis.includes('RECEPCAO') || podeAlterarBloqueio(papeis, vinculado, vinculado ?? -1);
  }

  /**
   * Bloqueio novo pela barra: na agenda do fisio filtrado (ou do próprio fisio
   * logado), no dia âncora, dia inteiro — o diálogo deixa trocar tudo.
   */
  abrirNovoBloqueio(): void {
    const filtrado = this.filtro.profissionalId === 'todos' ? null : this.filtro.profissionalId;
    this.fecharDetalhe();
    this.bloqueioDialog = {
      id: null,
      inicial: { profissionalId: filtrado ?? this.authService.getProfissionalVinculadoId(), data: this.referencia },
      data: null
    };
  }

  /** Célula vazia da Recepção. */
  bloquearCelula(inicial: BloqueioDialogInicial): void {
    this.fecharDetalhe();
    this.bloqueioDialog = { id: null, inicial, data: null };
  }

  editarBloqueio(alvo: { id: number; data: string }): void {
    this.fecharDetalhe();
    this.bloqueioDialog = { id: alvo.id, inicial: null, data: alvo.data };
  }

  fecharBloqueio(): void {
    this.bloqueioDialog = null;
  }

  aoConcluirBloqueio(mensagem: string): void {
    this.bloqueioDialog = null;
    this.exibirSucesso(mensagem);
    this.carregar();
  }

  // ---------------------------------------------------------------------------
  // Detalhe e ações rápidas
  // ---------------------------------------------------------------------------

  abrirDetalhe(evento: CalendarioEvento): void {
    // O clique já deixou o chip focado; é para ele que o foco volta ao fechar.
    // Foco vindo de dentro do próprio painel não serve de destino — o painel
    // some ao fechar —, então nesse caso o disparador original é preservado.
    const ativo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (ativo?.closest('.detalhe-painel') === null) this.disparadorDoPainel = ativo;
    this.eventoSelecionado = evento;
    this.profissionalDaAcao = evento.profissionalId;
    this.profissionalInvalido = false;
    this.erroAcao = null;
  }

  fecharDetalhe(): void {
    if (this.acaoEmAndamento) return;

    const disparador = this.disparadorDoPainel;
    this.disparadorDoPainel = null;
    this.eventoSelecionado = null;
    this.acaoPendente = null;
    this.profissionalDaAcao = null;
    this.profissionalInvalido = false;
    this.erroAcao = null;

    // Só devolve o foco se o chip ainda estiver na página: depois de uma ação a
    // grade é recarregada e o elemento que abriu o painel deixa o DOM.
    if (disparador?.isConnected) disparador.focus();
  }

  /**
   * Sessão e aula compartilham a conclusão; só a sessão pode ser cancelada. A
   * aula "Não vem" não aceita a conclusão (`409` da API, issue #334).
   */
  get podeRealizar(): boolean {
    return this.eventoSelecionado?.status === 'AGENDADA' && this.eventoSelecionado.confirmacao !== 'NAO_VEM';
  }

  get podeCancelar(): boolean {
    return this.eventoSelecionado?.origem === 'SESSAO' && this.eventoSelecionado.status === 'AGENDADA';
  }

  /**
   * "Atender / Evoluir" (issue #303): só na aula que não é de feriado nem
   * reservada (issue #321) — a API recusa o atendimento das duas — e só para
   * quem registra atendimento (`ADMIN` e `PROFISSIONAL`); a recepção continua
   * com o "Marcar como realizada".
   */
  get podeAtender(): boolean {
    const evento = this.eventoSelecionado;
    return (
      evento?.origem === 'AULA' &&
      !evento.feriado &&
      !evento.reservada &&
      evento.confirmacao !== 'NAO_VEM' &&
      this.authService.hasAnyRole(PAPEIS.clinica)
    );
  }

  get rotuloAtender(): string {
    return rotuloAcaoPorSituacao(this.eventoSelecionado?.atendimento);
  }

  /** A conclusão da aula exige um profissional; a da sessão, não. */
  get exigeProfissional(): boolean {
    return this.eventoSelecionado?.origem === 'AULA';
  }

  /**
   * "20 de maio de 2026 às 14:00". Formatado aqui, e não pelo `DatePipe`: o dia
   * circula como `yyyy-MM-dd` justamente para não passar por construtor de
   * `Date` a partir de string ISO, que o interpretaria como UTC e mostraria o
   * dia anterior no fuso do estúdio.
   */
  get dataDoDetalhe(): string {
    const evento = this.eventoSelecionado;
    if (evento === null) return '';
    return descreverQuando(evento.dia, evento.horario);
  }

  aoSelecionarProfissional(): void {
    if (!this.profissionalInvalido) return;
    this.profissionalInvalido = false;
    this.erroAcao = null;
  }

  solicitarAcao(acao: AgendaAcao): void {
    if (this.eventoSelecionado === null || this.acaoEmAndamento) return;

    // `=== null` e não `!valor`: id é number, e o falsy barraria o profissional
    // de id 0 mostrando "selecione um profissional" com um nome no select.
    if (acao === 'realizar' && this.exigeProfissional && this.profissionalDaAcao === null) {
      this.profissionalInvalido = true;
      this.erroAcao = 'Selecione um profissional para marcar a aula como realizada.';
      return;
    }

    this.profissionalInvalido = false;
    this.erroAcao = null;
    this.acaoPendente = acao;
    this.interessados = [];
    if (acao === 'cancelar') this.consultarListaEspera(this.eventoSelecionado);
  }

  /**
   * Quem espera pelo horário que o cancelamento vai liberar (issue #137). A
   * faixa é a da própria sessão — daí a duração no evento —, e a API cruza
   * faixas por interseção: quem pediu 07:30–09:30 também aparece para uma
   * sessão das 08:00 às 09:00.
   *
   * A falha vira silêncio, e não faixa de erro: o aviso é um extra, e impedir o
   * cancelamento porque a fila não carregou seria pior do que não avisar.
   */
  private consultarListaEspera(evento: CalendarioEvento): void {
    const faixa = faixaDoAgendamento(`${evento.dia}T${evento.horario}`, evento.duracao);
    if (faixa === null) return;

    this.listaEsperaService.listar(faixa)
      .pipe(
        catchError(() => of<ListaEsperaResponseDTO[]>([])),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(fila => {
        // A confirmação pode ter sido fechada enquanto a consulta ia e voltava;
        // guardar a fila então acenderia o aviso na confirmação seguinte.
        if (this.acaoPendente !== 'cancelar' || this.eventoSelecionado !== evento) return;
        this.interessados = fila;
        // Obrigatório com `OnPush`: a resposta chega fora de qualquer evento de
        // template, e sem isto o aviso só apareceria no ciclo seguinte.
        this.cdr.markForCheck();
      });
  }

  get avisoListaEspera(): string | null {
    return avisoDeInteressados(this.interessados);
  }

  cancelarConfirmacao(): void {
    if (this.acaoEmAndamento) return;
    this.acaoPendente = null;
    this.interessados = [];
  }

  get tituloConfirmacao(): string {
    return this.acaoPendente === 'cancelar' ? 'Cancelar sessão' : 'Marcar como realizada';
  }

  get mensagemConfirmacao(): string {
    const evento = this.eventoSelecionado;
    if (evento === null || this.acaoPendente === null) return '';
    const identificacao = `${evento.rotulo} de ${evento.paciente} em ${formatarDiaExtenso(evento.dia)}`;
    return this.acaoPendente === 'cancelar'
      ? `Cancelar ${identificacao}? O cancelamento não pode ser desfeito pela agenda.`
      : `Marcar ${identificacao} como realizada?`;
  }

  confirmarAcao(): void {
    const evento = this.eventoSelecionado;
    const acao = this.acaoPendente;
    if (evento === null || acao === null || this.acaoEmAndamento) return;

    // A conclusão da aula é revalidada aqui, e não só em `solicitarAcao`: as
    // duas rodam em cliques diferentes, com o estado mutável no meio, e o que
    // sairia daqui é `?profissionalId=null`.
    const profissionalDaAula = this.profissionalDaAcao;
    if (acao === 'realizar' && evento.origem === 'AULA' && profissionalDaAula === null) return;

    // O DTO devolvido é descartado — a grade é remontada pela recarga do
    // período —, então o tipo do ramo escolhido não importa aqui.
    const requisicao$: Observable<unknown> = acao === 'cancelar'
      ? this.sessaoService.cancelar(evento.id)
      : evento.origem === 'SESSAO'
        ? this.sessaoService.realizar(evento.id)
        : this.aulaService.realizar(evento.id, profissionalDaAula as number);

    this.acaoEmAndamento = true;
    requisicao$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.acaoEmAndamento = false;
        this.acaoPendente = null;
        this.interessados = [];
        this.eventoSelecionado = null;
        this.disparadorDoPainel = null;
        this.exibirSucesso(acao === 'cancelar' ? 'Sessão cancelada.' : 'Evento marcado como realizado.');
        // Recarrega o período: a ação mudou o status no servidor, e a grade
        // precisa refletir isso sem que o usuário navegue.
        this.carregar();
        // Obrigatório com `OnPush`: a resposta chega fora de qualquer evento de
        // template, e sem isto o diálogo continuaria na tela, travando o scroll
        // do fundo, até a recarga do período responder.
        this.cdr.markForCheck();
      },
      error: err => {
        this.acaoEmAndamento = false;
        this.acaoPendente = null;
        this.erroAcao = extrairMensagemErro(
          err,
          acao === 'cancelar' ? 'Erro ao cancelar a sessão.' : 'Erro ao marcar o evento como realizado.'
        );
        this.cdr.markForCheck();
      }
    });
  }

  private exibirSucesso(mensagem: string): void {
    this.sucesso = mensagem;
    if (this.successTimer !== null) clearTimeout(this.successTimer);
    this.successTimer = setTimeout(() => {
      this.sucesso = null;
      this.cdr.markForCheck();
    }, 4000);
  }

  /** Lista do dia em ordem de horário, para a folha em retrato. */
  eventosDoDiaImpresso(dia: CalendarioDia): CalendarioEvento[] {
    return ordenarEventosDoDia(dia);
  }

  trackByDia(_indice: number, dia: CalendarioDia): string {
    return dia.dia;
  }

  trackByEvento(_indice: number, evento: CalendarioEvento): string {
    return evento.chave;
  }
}

/** "20 de maio de 2026 às 14:00". */
function descreverQuando(dia: string, horario: string | null): string {
  const extenso = formatarDiaExtenso(dia);
  return horario ? `${extenso} às ${horario}` : `${extenso}, sem horário definido`;
}
