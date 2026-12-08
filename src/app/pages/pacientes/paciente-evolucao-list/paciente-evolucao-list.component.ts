import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, forkJoin, of, throwError } from 'rxjs';
import { BreadcrumbComponent } from '../../../shared/components/breadcrumb/breadcrumb.component';
import { EvolucaoSessaoResponseDTO } from '../../../core/models/evolucao-sessao';
import { PacienteResponseDTO } from '../../../core/models/paciente';
import { SessaoResponseDTO, SessaoTipo, SESSAO_TIPO_LABEL } from '../../../core/models/sessao';
import { EvolucaoSessaoService } from '../../../core/services/evolucao-sessao.service';
import { PacienteService } from '../../../core/services/paciente.service';
import { SessaoService } from '../../../core/services/sessao.service';
import { extrairMensagemErro, extrairMensagemErroBlob } from '../../../shared/utils/api-error';
import { baixarBlob } from '../../../shared/utils/file-download';
import { parseRouteNumberParam } from '../../../shared/utils/route-param';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  ExportarProntuarioComponent,
  MENSAGEM_SEM_PERMISSAO_PRONTUARIO
} from '../../../shared/components/exportar-prontuario/exportar-prontuario.component';

/** Tendência da dor entre o início e o fim da sessão. */
export type TendenciaDor = 'melhora' | 'piora' | 'estavel';

export const TENDENCIA_DOR_LABEL: Record<TendenciaDor, string> = {
  melhora: 'melhora',
  piora: 'piora',
  estavel: 'sem variação'
};

/**
 * Uma entrada da linha do tempo: a sessão já cruzada com a evolução registrada
 * nela. Os dados da sessão são achatados aqui porque uma evolução pode existir
 * sem a sessão correspondente na listagem (sessão excluída), e o template não
 * precisa saber disso.
 */
export interface EvolucaoTimelineItem {
  chave: string;
  sessaoId: number;
  dataHora: string;
  /**
   * Tipo cru da sessão, para o filtro comparar contra o `value` do select em vez
   * do rótulo exibido. `null` na evolução cuja sessão não veio na listagem.
   */
  tipoSessao: SessaoTipo | null;
  tipo: string | null;
  nomeProfissional: string | null;
  /**
   * Quem assina a entrada no cabeçalho, já formatado (issue #214). Derivado do
   * snapshot da evolução — e não do cadastro atual do profissional —, com
   * `nomeProfissional` como retaguarda. `null` esconde a linha.
   */
  responsavel: string | null;
  evolucao: EvolucaoSessaoResponseDTO | null;
  /**
   * Normalizados para `null` no componente: a guarda do template não precisa
   * distinguir `null` de um campo ausente no corpo da resposta.
   */
  dorAntes: number | null;
  dorDepois: number | null;
  tendenciaDor: TendenciaDor | null;
  /** Rótulo acessível do par de dor, já que o `→` do template é decorativo. */
  descricaoDor: string | null;
  /** Há observações do fisioterapeuta ou campos atrás do expandir/recolher. */
  temCorpo: boolean;
  /** Há campos atrás do expandir/recolher. */
  temDetalhes: boolean;
  expandido: boolean;
}

/** Um ponto plotado, já em coordenadas do `viewBox`. */
export interface GraficoDorPonto {
  x: number;
  y: number;
  valor: number;
  /** Data da sessão em `dd/MM/yyyy`, reaproveitada no `aria-label`. */
  data: string;
}

export interface GraficoDorSerie {
  chave: 'antes' | 'depois';
  rotulo: string;
  pontos: GraficoDorPonto[];
  /**
   * `points` de um `<polyline>` por trecho contínuo da série: a sessão sem dor
   * informada quebra a linha em vez de virar um ponto em `0`.
   */
  linhas: string[];
  /** Subconjunto de `pontos` desenhado como círculo. */
  marcadores: GraficoDorPonto[];
}

export interface GraficoDorMarcaX {
  x: number;
  rotulo: string;
  /** As marcas das pontas ancoram para dentro para não vazar do `viewBox`. */
  ancora: 'start' | 'middle' | 'end';
}

export interface GraficoDorMarcaY {
  y: number;
  rotulo: string;
}

export interface GraficoDorArea {
  esquerda: number;
  direita: number;
  topo: number;
  base: number;
}

export interface GraficoDor {
  viewBox: string;
  area: GraficoDorArea;
  series: GraficoDorSerie[];
  marcasX: GraficoDorMarcaX[];
  marcasY: GraficoDorMarcaY[];
  ariaLabel: string;
}

/** Geometria do gráfico, em unidades do `viewBox`. */
const GRAFICO_LARGURA = 480;
const GRAFICO_ALTURA = 220;
const GRAFICO_MARGEM = { topo: 12, direita: 14, base: 34, esquerda: 26 };
/** Escala da dor no formulário de evolução: o eixo Y é fixo, não normalizado. */
const DOR_MAXIMA = 10;
const GRAFICO_MARCAS_Y = [0, 5, DOR_MAXIMA];
/**
 * Pontos que uma série precisa para desenhar tendência — que é o que o gráfico
 * se propõe a mostrar. O critério é por série, e não o total de sessões com dor
 * informada: duas medições em séries diferentes (uma sessão só com `dorAntes`,
 * outra só com `dorDepois`) não se ligam e renderizariam eixos e legenda em
 * volta de dois pontos soltos, sem linha nenhuma.
 */
const GRAFICO_MIN_PONTOS_SERIE = 2;
/** Datas escritas no eixo X; as demais sessões entram sem rótulo. */
const GRAFICO_MAX_MARCAS_X = 5;
/**
 * Acima disso os círculos viram uma faixa sólida — e centenas de nós no DOM:
 * a linha basta, e só os pontos isolados seguem marcados para não sumirem.
 */
const GRAFICO_MAX_MARCADORES = 30;

const SERIES_DOR: {
  chave: GraficoDorSerie['chave'];
  rotulo: string;
  valor: (item: EvolucaoTimelineItem) => number | null;
}[] = [
  { chave: 'antes', rotulo: 'Dor antes', valor: item => item.dorAntes },
  { chave: 'depois', rotulo: 'Dor depois', valor: item => item.dorDepois }
];

/**
 * Formata o prefixo ISO de `dataHora` direto, sem construir `Date`: a string
 * vem sem fuso (`2026-05-20T14:00`) e o construtor a interpretaria como local
 * ou UTC conforme o formato, o que já viraria um dia a menos no rótulo.
 */
function formatarData(dataHora: string): { curta: string; completa: string } {
  const [ano, mes, dia] = dataHora.slice(0, 10).split('-');
  if (!ano || !mes || !dia) return { curta: dataHora, completa: dataHora };
  return { curta: `${dia}/${mes}`, completa: `${dia}/${mes}/${ano}` };
}

/** Índices das sessões que ganham rótulo no eixo X, sempre com a primeira e a última. */
function indicesDasMarcasX(total: number): number[] {
  if (total <= GRAFICO_MAX_MARCAS_X) return Array.from({ length: total }, (_indice, i) => i);

  const passo = (total - 1) / (GRAFICO_MAX_MARCAS_X - 1);
  const indices = new Set<number>();
  for (let marca = 0; marca < GRAFICO_MAX_MARCAS_X; marca++) {
    indices.add(Math.round(marca * passo));
  }
  return [...indices].sort((a, b) => a - b);
}

function descreverSerie(serie: GraficoDorSerie): string | null {
  const primeiro = serie.pontos[0];
  const ultimo = serie.pontos[serie.pontos.length - 1];
  if (!primeiro) return null;
  if (primeiro === ultimo) return `${serie.rotulo}: ${primeiro.valor} em ${primeiro.data}, medição única`;
  return `${serie.rotulo}: de ${primeiro.valor} em ${primeiro.data} para ${ultimo.valor} em ${ultimo.data}`;
}

/**
 * Deriva o gráfico da mesma coleção que alimenta a linha do tempo — nenhuma
 * requisição a mais —, invertendo a ordem: a lista é decrescente e o eixo X é
 * cronológico crescente. Função pura para que o spec asserte os pontos sem
 * precisar medir o SVG renderizado.
 *
 * Devolve `null` enquanto nenhuma série chega a dois pontos: uma medição
 * isolada não desenha tendência nenhuma.
 */
export function montarGraficoDor(itens: EvolucaoTimelineItem[]): GraficoDor | null {
  const sessoes = [...itens].reverse();
  // Também é a guarda da divisão em `posicaoX`: com menos de duas posições no
  // eixo X nenhuma série teria como chegar a dois pontos de qualquer forma.
  if (sessoes.length < GRAFICO_MIN_PONTOS_SERIE) return null;

  const area: GraficoDorArea = {
    esquerda: GRAFICO_MARGEM.esquerda,
    direita: GRAFICO_LARGURA - GRAFICO_MARGEM.direita,
    topo: GRAFICO_MARGEM.topo,
    base: GRAFICO_ALTURA - GRAFICO_MARGEM.base
  };

  // Duas casas bastam na escala do `viewBox` e evitam `26,64.20000000000002`
  // no atributo `points`.
  const arredondar = (valor: number): number => Math.round(valor * 100) / 100;

  const posicaoX = (indice: number): number =>
    arredondar(area.esquerda + ((area.direita - area.esquerda) * indice) / (sessoes.length - 1));
  // O `clamp` é defensivo: o backend limita a dor a 0–10, e um valor fora da
  // escala desenharia o ponto por cima dos rótulos em vez de falhar visivelmente.
  const posicaoY = (valor: number): number => {
    const escalado = Math.min(Math.max(valor, 0), DOR_MAXIMA);
    return arredondar(area.base - (escalado / DOR_MAXIMA) * (area.base - area.topo));
  };

  const denso = sessoes.length > GRAFICO_MAX_MARCADORES;

  const todasAsSeries: GraficoDorSerie[] = SERIES_DOR.map(definicao => {
    const pontos: GraficoDorPonto[] = [];
    const trechos: GraficoDorPonto[][] = [];
    let trecho: GraficoDorPonto[] = [];

    sessoes.forEach((item, indice) => {
      const valor = definicao.valor(item);
      if (valor === null) {
        if (trecho.length > 0) trechos.push(trecho);
        trecho = [];
        return;
      }

      const ponto: GraficoDorPonto = {
        x: posicaoX(indice),
        y: posicaoY(valor),
        valor,
        data: formatarData(item.dataHora).completa
      };
      pontos.push(ponto);
      trecho.push(ponto);
    });
    if (trecho.length > 0) trechos.push(trecho);

    const isolados = trechos.filter(atual => atual.length === 1).map(atual => atual[0]);

    return {
      chave: definicao.chave,
      rotulo: definicao.rotulo,
      pontos,
      linhas: trechos
        .filter(atual => atual.length > 1)
        .map(atual => atual.map(ponto => `${ponto.x},${ponto.y}`).join(' ')),
      marcadores: denso ? isolados : pontos
    };
  });

  // Série sem nenhum ponto não entra: a legenda anunciaria uma linha que não
  // existe, contradizendo o `aria-label`, que já a omite. Acontece de verdade
  // quando só a dor inicial é registrada.
  const series = todasAsSeries.filter(serie => serie.pontos.length > 0);
  if (!series.some(serie => serie.pontos.length >= GRAFICO_MIN_PONTOS_SERIE)) return null;

  const descricoes = series.map(descreverSerie).filter((texto): texto is string => texto !== null);
  const ariaLabel = [
    `Gráfico da evolução da dor ao longo de ${sessoes.length} sessões, ` +
      `de ${formatarData(sessoes[0].dataHora).completa} ` +
      `a ${formatarData(sessoes[sessoes.length - 1].dataHora).completa}`,
    ...descricoes
  ].join('. ') + '.';

  return {
    viewBox: `0 0 ${GRAFICO_LARGURA} ${GRAFICO_ALTURA}`,
    area,
    series,
    marcasX: indicesDasMarcasX(sessoes.length).map(indice => ({
      x: posicaoX(indice),
      rotulo: formatarData(sessoes[indice].dataHora).curta,
      ancora: indice === 0 ? 'start' : indice === sessoes.length - 1 ? 'end' : 'middle'
    })),
    marcasY: GRAFICO_MARCAS_Y.map(valor => ({ y: posicaoY(valor), rotulo: `${valor}` })),
    ariaLabel
  };
}

/** Valor do select de tipo: os tipos de sessão mais o coringa. */
export type FiltroTipoSessao = SessaoTipo | 'todos';

export interface FiltroEvolucao {
  /** `yyyy-MM-dd` do `<input type="date">`; vazio quando o limite não foi informado. */
  dataInicial: string;
  dataFinal: string;
  tipo: FiltroTipoSessao;
}

export const FILTRO_EVOLUCAO_PADRAO: FiltroEvolucao = {
  dataInicial: '',
  dataFinal: '',
  tipo: 'todos'
};

/** Data final anterior à inicial: recorte impossível, não um recorte vazio. */
export function periodoInvertido(filtro: FiltroEvolucao): boolean {
  return !!filtro.dataInicial && !!filtro.dataFinal && filtro.dataFinal < filtro.dataInicial;
}

/**
 * Recorta a coleção carregada num único ponto: o resultado alimenta ao mesmo
 * tempo a linha do tempo e `montarGraficoDor`, de modo que os pontos plotados
 * são sempre exatamente as sessões listadas. Client-side de propósito — a carga
 * já trouxe todo o histórico do paciente e mudar o filtro não pede requisição.
 */
export function filtrarItens(itens: EvolucaoTimelineItem[], filtro: FiltroEvolucao): EvolucaoTimelineItem[] {
  // Período invertido não recorta nada; quem avisa é a mensagem de erro do
  // formulário. O tipo continua valendo: é um filtro independente, e derrubá-lo
  // junto surpreenderia quem só errou a data.
  const invertido = periodoInvertido(filtro);
  const inicio = invertido ? '' : filtro.dataInicial;
  const fim = invertido ? '' : filtro.dataFinal;

  // Cópia, e não a própria fonte: sem filtro ativo devolver `itens` faria
  // `this.itens === this.itensCarregados`, e um `sort()`/`splice()` futuro no
  // recorte corromperia em silêncio a coleção que "limpar filtros" restaura.
  if (!inicio && !fim && filtro.tipo === 'todos') return [...itens];

  return itens.filter(item => {
    // Compara o prefixo ISO (`yyyy-MM-dd`) de `dataHora` como string, no mesmo
    // formato em que o `<input type="date">` entrega os limites: a ordem
    // lexicográfica coincide com a cronológica, o dia inteiro entra nas duas
    // pontas e nenhum `Date` é construído — o que reintroduziria o
    // deslocamento de fuso que `formatarData` já evita.
    const dia = item.dataHora.slice(0, 10);
    if (inicio && dia < inicio) return false;
    if (fim && dia > fim) return false;
    // A evolução cuja sessão não veio na listagem tem `tipoSessao` nulo e sai
    // de qualquer recorte por tipo: não há tipo a conhecer, e incluí-la
    // contradiria o "apenas sessões do tipo escolhido". Ela volta em "todos".
    return filtro.tipo === 'todos' || item.tipoSessao === filtro.tipo;
  });
}

@Component({
  selector: 'app-paciente-evolucao-list',
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    BreadcrumbComponent,
    CarregandoComponent,
    EmptyStateComponent,
    ExportarProntuarioComponent
  ],
  templateUrl: './paciente-evolucao-list.component.html',
  styleUrl: './paciente-evolucao-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PacienteEvolucaoListComponent implements OnInit {
  pacienteId: number | null = null;
  paciente: PacienteResponseDTO | null = null;
  /** Fonte carregada e já ordenada, preservada para o "limpar filtros" voltar a ela. */
  itensCarregados: EvolucaoTimelineItem[] = [];
  /**
   * Recorte visível de `itensCarregados`. Coleção única consumida ao mesmo
   * tempo pela linha do tempo e pelo gráfico de dor (#206), para que os pontos
   * plotados nunca divirjam das sessões listadas.
   */
  itens: EvolucaoTimelineItem[] = [];
  /** Derivado de `itens`, sem requisição própria. `null` esconde o gráfico. */
  grafico: GraficoDor | null = null;
  filtro: FiltroEvolucao = { ...FILTRO_EVOLUCAO_PADRAO };
  /** Data final anterior à inicial: o recorte não é aplicado enquanto durar. */
  periodoInvalido = false;
  /** Disclosure dos filtros no mobile (issue #163); no desktop o painel é fixo. */
  filtrosAbertos = false;
  loading = false;
  erro: string | null = null;
  /** Evolução cujo PDF está sendo gerado; enquanto houver uma, os demais botões esperam. */
  baixandoPdfId: number | null = null;
  /** Falha do PDF de uma evolução, separada de `erro` para não esconder a linha do tempo. */
  erroPdf: string | null = null;

  readonly tipoLabel = SESSAO_TIPO_LABEL;
  readonly tendenciaLabel = TENDENCIA_DOR_LABEL;
  /** Opções do select vindas do mapa de rótulos, sem redeclarar os tipos aqui. */
  readonly opcoesTipo = (Object.keys(SESSAO_TIPO_LABEL) as SessaoTipo[])
    .map(valor => ({ valor, rotulo: SESSAO_TIPO_LABEL[valor] }));

  constructor(
    private evolucaoSessaoService: EvolucaoSessaoService,
    private sessaoService: SessaoService,
    private pacienteService: PacienteService,
    private route: ActivatedRoute,
    private destroyRef: DestroyRef,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.pacienteId = parseRouteNumberParam(this.route.snapshot.paramMap, 'pacienteId');
    if (this.pacienteId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    this.carregar();
  }

  carregar(): void {
    if (this.pacienteId === null) return;

    this.loading = true;
    this.erro = null;

    this.pacienteService.buscar(this.pacienteId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: paciente => {
          this.paciente = paciente;
          this.carregarEvolucoes();
          this.cdr.markForCheck();
        },
        error: err => {
          this.erro = extrairMensagemErro(err, 'Erro ao carregar dados do paciente.');
          this.loading = false;
          this.cdr.markForCheck();
        }
      });
  }

  /** PDF de uma evolução (`GET /evolucoes-sessao/{id}/pdf`), com o nome do `Content-Disposition`. */
  baixarPdf(evolucaoId: number): void {
    if (this.baixandoPdfId !== null) return;

    const fallback = 'Erro ao gerar o PDF da evolução.';
    this.baixandoPdfId = evolucaoId;
    this.erroPdf = null;
    this.evolucaoSessaoService.exportarPdf(evolucaoId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          try {
            baixarBlob(response, `evolucao-${evolucaoId}.pdf`);
          } catch {
            this.erroPdf = fallback;
          } finally {
            this.baixandoPdfId = null;
            this.cdr.markForCheck();
          }
        },
        error: (err: unknown) => {
          if (err instanceof HttpErrorResponse && err.status === 403) {
            this.erroPdf = MENSAGEM_SEM_PERMISSAO_PRONTUARIO;
            this.baixandoPdfId = null;
            this.cdr.markForCheck();
            return;
          }
          void extrairMensagemErroBlob(err, fallback).then(mensagem => {
            this.erroPdf = mensagem;
            this.baixandoPdfId = null;
            this.cdr.markForCheck();
          });
        }
      });
  }

  private carregarEvolucoes(): void {
    if (this.pacienteId === null) return;

    forkJoin({
      // `GET /sessoes/paciente/{id}` responde 404 para paciente inativo, tratando-o como
      // inexistente (issue #203) — mesmo contrato que `paciente-sessao-list` trata. O paciente
      // já foi carregado por `carregar()` antes deste `forkJoin`, então 404 aqui só pode
      // significar "sem sessões"; paciente inexistente falha antes, com "Erro ao carregar
      // dados do paciente.". Sem isso o `forkJoin` colapsaria o 404 na faixa de erro e esta
      // tela contradiria a de sessões diante da mesma resposta da API.
      sessoes: this.sessaoService.listarPorPaciente(this.pacienteId).pipe(
        catchError((error: HttpErrorResponse) => {
          if (error.status === 404) {
            return of<SessaoResponseDTO[]>([]);
          }
          return throwError(() => error);
        })
      ),
      evolucoes: this.evolucaoSessaoService.listarPorPaciente(this.pacienteId)
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ sessoes, evolucoes }) => {
          this.itensCarregados = this.montarTimeline(sessoes, evolucoes);
          this.aplicarFiltros();
          this.loading = false;
          this.cdr.markForCheck();
        },
        // O `forkJoin` colapsa as duas falhas num ramo só, então a mensagem não
        // pode culpar as evoluções: quem falhou pode ter sido a listagem de
        // sessões.
        error: err => {
          this.erro = extrairMensagemErro(err, 'Não foi possível carregar o histórico de evoluções.');
          this.loading = false;
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Cruza sessões e evoluções por `sessaoId` e ordena da mais recente para a
   * mais antiga. Entram na linha do tempo as sessões com evolução, as sessões
   * `REALIZADA` ainda sem evolução (para a fisioterapeuta ver o que falta
   * registrar) e — defensivamente — evoluções cuja sessão não veio na listagem,
   * que de outra forma sumiriam do prontuário.
   */
  private montarTimeline(
    sessoes: SessaoResponseDTO[],
    evolucoes: EvolucaoSessaoResponseDTO[]
  ): EvolucaoTimelineItem[] {
    const evolucaoPorSessao = new Map<number, EvolucaoSessaoResponseDTO>();
    evolucoes.forEach(evolucao => evolucaoPorSessao.set(evolucao.sessaoId, evolucao));

    const itens: EvolucaoTimelineItem[] = [];

    sessoes.forEach(sessao => {
      const evolucao = evolucaoPorSessao.get(sessao.id) ?? null;
      if (evolucao === null && sessao.status !== 'REALIZADA') return;

      evolucaoPorSessao.delete(sessao.id);
      itens.push(this.montarItem({
        sessaoId: sessao.id,
        dataHora: sessao.dataHora,
        tipoSessao: sessao.tipo,
        tipo: this.tipoLabel[sessao.tipo] ?? sessao.tipo,
        nomeProfissional: sessao.nomeProfissional,
        evolucao
      }));
    });

    evolucaoPorSessao.forEach(evolucao => {
      itens.push(this.montarItem({
        sessaoId: evolucao.sessaoId,
        dataHora: evolucao.dataHoraRegistro,
        tipoSessao: null,
        tipo: null,
        nomeProfissional: null,
        evolucao
      }));
    });

    return itens.sort((a, b) => {
      const comparacao = b.dataHora.localeCompare(a.dataHora);
      return comparacao !== 0 ? comparacao : b.sessaoId - a.sessaoId;
    });
  }

  private montarItem(dados: {
    sessaoId: number;
    dataHora: string;
    tipoSessao: SessaoTipo | null;
    tipo: string | null;
    nomeProfissional: string | null;
    evolucao: EvolucaoSessaoResponseDTO | null;
  }): EvolucaoTimelineItem {
    const evolucao = dados.evolucao;
    const temDetalhes = evolucao !== null && [
      evolucao.exerciciosRealizados,
      evolucao.equipamentosUtilizados,
      evolucao.cargasMolas,
      evolucao.relatosQueixasPaciente,
      evolucao.respostaPaciente,
      evolucao.intercorrencias,
      evolucao.orientacoes
    ].some(campo => !!campo);

    const dorAntes = evolucao?.dorAntes ?? null;
    const dorDepois = evolucao?.dorDepois ?? null;
    const tendenciaDor = this.calcularTendenciaDor(dorAntes, dorDepois);

    return {
      chave: `${dados.sessaoId}`,
      sessaoId: dados.sessaoId,
      dataHora: dados.dataHora,
      tipoSessao: dados.tipoSessao,
      tipo: dados.tipo,
      nomeProfissional: dados.nomeProfissional,
      responsavel: this.descreverResponsavel(evolucao, dados.nomeProfissional),
      evolucao,
      dorAntes,
      dorDepois,
      tendenciaDor,
      descricaoDor: this.descreverDor(dorAntes, dorDepois, tendenciaDor),
      temCorpo: temDetalhes || !!evolucao?.observacoesFisioterapeuta,
      temDetalhes,
      expandido: false
    };
  }

  /**
   * Quem registrou a evolução, com o registro no conselho quando houver
   * (issue #214). A fonte é o snapshot gravado na própria evolução, e não o
   * profissional atual da sessão: o vínculo da sessão pode mudar depois, e o
   * prontuário tem que continuar apontando quem de fato assinou.
   *
   * Sem evolução registrada ainda, exibe o profissional da sessão — é quem vai
   * registrar. Esse também é o retaguarda das evoluções anteriores ao snapshot
   * no backend, que vêm com os campos nulos e de outra forma perderiam a
   * identificação que a linha do tempo já mostrava.
   */
  private descreverResponsavel(
    evolucao: EvolucaoSessaoResponseDTO | null,
    nomeProfissionalSessao: string | null
  ): string | null {
    const nome = evolucao?.profissionalNome ?? nomeProfissionalSessao;
    if (!nome) return null;

    // O registro só acompanha o nome quando os dois saem do mesmo snapshot.
    // Sem esta guarda, a evolução antiga (sem snapshot) cujo nome veio da
    // sessão herdaria o `profissionalNumeroRegistro` da própria evolução —
    // hoje sempre nulo nesse caso, mas basta o backend passar a preencher só
    // um dos dois campos para o prontuário atribuir um registro a quem não é
    // seu dono.
    const numeroRegistro = evolucao?.profissionalNome ? evolucao.profissionalNumeroRegistro : null;
    return numeroRegistro ? `${nome} — Nr. de Registro: ${numeroRegistro}` : nome;
  }

  private calcularTendenciaDor(dorAntes: number | null, dorDepois: number | null): TendenciaDor | null {
    if (dorAntes === null || dorDepois === null) return null;
    if (dorDepois < dorAntes) return 'melhora';
    if (dorDepois > dorAntes) return 'piora';
    return 'estavel';
  }

  /**
   * O `→` do cabeçalho é `aria-hidden`, então sem este rótulo o leitor de tela
   * anunciaria apenas "Dor 7 3 melhora".
   */
  private descreverDor(
    dorAntes: number | null,
    dorDepois: number | null,
    tendencia: TendenciaDor | null
  ): string | null {
    if (dorAntes === null && dorDepois === null) return null;

    const antes = dorAntes ?? 'não informada';
    const depois = dorDepois ?? 'não informada';
    const sufixo = tendencia === null ? '' : `, ${TENDENCIA_DOR_LABEL[tendencia]}`;
    return `Dor antes ${antes}, depois ${depois}${sufixo}`;
  }

  /**
   * Único ponto que recalcula o recorte: a lista e o gráfico saem da mesma
   * chamada, então não há como um refletir um filtro que o outro ignorou. Com
   * `OnPush` o `markForCheck` é obrigatório — o `ngModelChange` do select já
   * marca a view suja, mas o "limpar filtros" chamado por código não marcaria.
   */
  aplicarFiltros(): void {
    this.periodoInvalido = periodoInvertido(this.filtro);
    this.itens = filtrarItens(this.itensCarregados, this.filtro);
    this.grafico = montarGraficoDor(this.itens);
    this.cdr.markForCheck();
  }

  limparFiltros(): void {
    this.filtro = { ...FILTRO_EVOLUCAO_PADRAO };
    this.aplicarFiltros();
  }

  alternarFiltros(): void {
    this.filtrosAbertos = !this.filtrosAbertos;
  }

  /** Contagem para o badge do disclosure, no padrão de `paciente-list`. */
  filtrosAtivos(): number {
    let total = 0;
    if (this.filtro.dataInicial !== '') total++;
    if (this.filtro.dataFinal !== '') total++;
    if (this.filtro.tipo !== 'todos') total++;
    return total;
  }

  get temFiltroAtivo(): boolean {
    return this.filtrosAtivos() > 0;
  }

  /**
   * Texto da região viva que anuncia o recorte. Sem ele a troca de filtro é
   * silenciosa para o leitor de tela: a lista muda sem nenhum retorno, e mesmo
   * o estado vazio passaria despercebido. Vazio quando não há filtro ativo —
   * uma região viva que muda para string vazia não anuncia nada.
   */
  get resumoFiltro(): string {
    if (!this.temFiltroAtivo) return '';
    if (this.itens.length === 0) return 'Nenhuma sessão no recorte.';
    return `${this.itens.length} de ${this.itensCarregados.length} sessões no recorte.`;
  }

  alternar(item: EvolucaoTimelineItem): void {
    item.expandido = !item.expandido;
    this.cdr.markForCheck();
  }

  expandirTudo(): void {
    this.itens.forEach(item => { item.expandido = item.temDetalhes; });
    this.cdr.markForCheck();
  }

  recolherTudo(): void {
    this.itens.forEach(item => { item.expandido = false; });
    this.cdr.markForCheck();
  }

  get temItensExpansiveis(): boolean {
    return this.itens.some(item => item.temDetalhes);
  }

  trackByItem(_indice: number, item: EvolucaoTimelineItem): string {
    return item.chave;
  }
}
