import { CurrencyPipe } from '@angular/common';
import {
  afterNextRender, ChangeDetectionStrategy, Component, ElementRef, HostListener, inject, Injector, OnDestroy, OnInit
} from '@angular/core';
import { FormControl, FormGroup } from '@angular/forms';
import { ActivatedRoute, Params, RouterLink } from '@angular/router';
import { Observable, of, Subject, switchMap } from 'rxjs';
import { ComAlteracoesPendentes } from '../../../core/guards/alteracoes-pendentes.guard';
import { PAPEIS } from '../../../core/models/auth';
import {
  NotaFiscalDadosDTO,
  NotaFiscalEmissaoDTO,
  NotaFiscalPagamentoResponseDTO,
  NotaFiscalPendenciaDTO
} from '../../../core/models/nota-fiscal';
import { AuthService } from '../../../core/services/auth.service';
import { ConfiguracaoFiscalService } from '../../../core/services/configuracao-fiscal.service';
import { NotaFiscalService } from '../../../core/services/nota-fiscal.service';
import { CamposFiscaisComponent } from '../../../shared/components/campos-fiscais/campos-fiscais.component';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { ConfirmarDialogComponent } from '../../../shared/components/confirmar-dialog/confirmar-dialog.component';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { camposInvalidos, extrairMensagemErro } from '../../../shared/utils/api-error';
import { hojeIso } from '../../../shared/utils/calendario';
import {
  CampoFiscal,
  CAMPOS_EMISSAO,
  grupoParaApi,
  grupoParaFormulario,
  GRUPOS_NOTA,
  SITUACAO_NOTA_CLASSE,
  SITUACAO_NOTA_LABEL,
  ValorFiscal
} from '../../../shared/utils/campos-fiscais';
import { focarPrimeiroComErro } from '../../../shared/utils/form-focus';
import { parseRouteNumberParam } from '../../../shared/utils/route-param';

const PREFIXO_DADOS = 'dados.';
const CAMPOS_DADOS: readonly CampoFiscal[] = GRUPOS_NOTA.flatMap(grupo => grupo.campos);
const LINK_VALIDO = /^https?:\/\/\S+$/i;

type Valores = Record<string, ValorFiscal>;
type Mensagens = Record<string, string>;

function formulario(campos: readonly CampoFiscal[]): FormGroup {
  return new FormGroup(Object.fromEntries(campos.map(campo => [campo.nome, new FormControl<ValorFiscal>(null)])));
}

/**
 * Conferir e emitir a nota de um pagamento (issue #366). A emissão é feita no
 * portal nacional: a tela prepara os dados, guarda o rascunho e registra o resultado.
 *
 * Quem decide o que falta é a API, com as mesmas regras na consulta e na emissão;
 * aqui só se confere o que é do registro (número, data e link).
 */
@Component({
  selector: 'app-nota-fiscal-form',
  imports: [
    CurrencyPipe, LocalDatePipe, RouterLink, CamposFiscaisComponent, CarregandoComponent, ConfirmarDialogComponent
  ],
  templateUrl: './nota-fiscal-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './nota-fiscal-form.component.scss'
})
export class NotaFiscalFormComponent implements OnInit, OnDestroy, ComAlteracoesPendentes {
  private readonly service = inject(NotaFiscalService);
  private readonly configuracaoService = inject(ConfiguracaoFiscalService);
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly authService = inject(AuthService);
  readonly papeis = PAPEIS;
  readonly grupos = GRUPOS_NOTA;
  readonly camposEmissao = CAMPOS_EMISSAO;
  readonly rotulo = SITUACAO_NOTA_LABEL;
  readonly classe = SITUACAO_NOTA_CLASSE;

  readonly dados = formulario(CAMPOS_DADOS);
  readonly emissao = formulario(CAMPOS_EMISSAO);
  nota: NotaFiscalPagamentoResponseDTO | null = null;
  loading = false;
  processando = false;
  erro: string | null = null;
  sucesso: string | null = null;
  semConfiguracao = false;
  /** Depois de uma tentativa recusada, o que falta passa de destaque a erro. */
  comoErro = false;
  errosEmissao: Mensagens = {};
  dialogo: 'restaurar' | 'emitir' | 'sair' | null = null;

  private pagamentoId: number | null = null;
  private pendencias: NotaFiscalPendenciaDTO[] = [];
  private avisos: NotaFiscalPendenciaDTO[] = [];
  /** Valores a que as pendências se referem: a do campo que mudou deixa de valer até a API conferir de novo. */
  private conferidos: Valores = {};
  private dadosSalvos = '';
  private emissaoSalva = '';
  private saida?: Subject<boolean>;

  ngOnInit(): void {
    this.pagamentoId = parseRouteNumberParam(this.route.snapshot.paramMap, 'pagamentoId');
    if (this.pagamentoId === null) {
      this.erro = 'Identificador inválido.';
      return;
    }
    this.loading = true;
    this.service.buscar(this.pagamentoId).subscribe({
      next: nota => {
        this.aplicar(nota);
        this.aplicarEmissao(nota);
        this.loading = false;
      },
      error: (err: unknown) => {
        this.erro = extrairMensagemErro(err, 'Erro ao carregar a nota.');
        this.loading = false;
      }
    });
    this.configuracaoService.buscar().subscribe({
      next: configuracao => (this.semConfiguracao = !configuracao),
      error: () => undefined
    });
  }

  ngOnDestroy(): void {
    this.saida?.complete();
  }

  get emitida(): boolean {
    return this.nota?.situacao === 'EMITIDA';
  }

  get temAlteracoes(): boolean {
    return !!this.nota && (this.dadosAlterados || this.emissaoAlterada);
  }

  get dadosAlterados(): boolean {
    return !this.emitida && JSON.stringify(this.dados.value) !== this.dadosSalvos;
  }

  private get emissaoAlterada(): boolean {
    return JSON.stringify(this.emissao.value) !== this.emissaoSalva;
  }

  /**
   * A competência posterior à emissão também se resolve pela data de emissão, que
   * fica no outro formulário: com ela corrigida, a pendência deixa de valer.
   */
  private get pendenciasAbertas(): NotaFiscalPendenciaDTO[] {
    const competencia = this.dados.value['dataCompetencia'];
    const emissao = this.emissao.value['dataEmissao'];
    const resolvida = !!competencia && !!emissao && competencia <= emissao;
    return this.pendencias.filter(item => !(resolvida && item.campo === `${PREFIXO_DADOS}dataCompetencia`));
  }

  get problemas(): Mensagens {
    return this.porCampo(this.pendenciasAbertas);
  }

  get conferir(): Mensagens {
    return this.porCampo(this.avisos);
  }

  /** Avisos da nota inteira, como a nota já registrada à mão no mesmo mês. */
  get avisosGerais(): string[] {
    return this.avisos.filter(aviso => !aviso.campo).map(aviso => aviso.mensagem);
  }

  /** Pendências na ordem da tela, para o resumo do topo. */
  get resumo(): { nome: string; rotulo: string; mensagem: string }[] {
    const problemas = this.problemas;
    return CAMPOS_DADOS.filter(campo => problemas[campo.nome])
      .map(campo => ({ nome: campo.nome, rotulo: campo.rotulo, mensagem: problemas[campo.nome] }));
  }

  /** Volta para a lista no mesmo filtro; aberta por outro caminho, no mês do pagamento. */
  get filtrosLista(): Params {
    const params = this.route.snapshot.queryParams;
    if (params['mes'] || !this.nota) return params;
    const [ano, mes] = this.nota.dataPagamento.split('-');
    return { mes: `${mes}/${ano}` };
  }

  irParaCampo(nome: string): void {
    const campo = this.host.nativeElement.querySelector<HTMLElement>(`#${nome}`);
    campo?.focus({ preventScroll: true });
    campo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  salvarRascunho(): void {
    this.executar(
      id => this.service.salvarRascunho(id, { dados: this.valoresDados(), version: this.nota?.version ?? null }),
      'Rascunho salvo.',
      'Erro ao salvar o rascunho.'
    );
  }

  restaurar(): void {
    this.dialogo = null;
    const version = this.nota?.version ?? null;
    this.executar(
      id => (version === null ? of(undefined) : this.service.descartarRascunho(id, version)).pipe(
        switchMap(() => this.service.buscar(id))
      ),
      'Dados originais restaurados.',
      'Erro ao restaurar os dados originais.'
    );
  }

  /** Com um erro já conhecido, mostra-o sem perguntar nem chamar a API. */
  pedirEmissao(): void {
    this.limparMensagens();
    this.errosEmissao = this.validarEmissao();
    const pendente = this.pendenciasAbertas.length > 0 && JSON.stringify(this.dados.value) === JSON.stringify(this.conferidos);
    if (pendente || Object.keys(this.errosEmissao).length > 0) {
      this.comoErro = pendente;
      this.erro = 'Corrija os campos destacados para marcar a nota como emitida.';
      this.focarErro();
      return;
    }
    this.dialogo = 'emitir';
  }

  emitir(): void {
    this.dialogo = null;
    this.executar(
      id => this.service.emitir(id, {
        dados: this.valoresDados(), ...this.valoresEmissao(), version: this.nota?.version ?? null
      }),
      'Nota marcada como emitida.',
      'Erro ao marcar a nota como emitida.',
      true
    );
  }

  corrigirEmissao(): void {
    this.limparMensagens();
    this.errosEmissao = this.validarEmissao();
    if (Object.keys(this.errosEmissao).length > 0) {
      this.focarErro();
      return;
    }
    this.executar(
      id => this.service.corrigirEmissao(id, { ...this.valoresEmissao(), version: this.nota?.version ?? null }),
      'Dados da emissão corrigidos.',
      'Erro ao corrigir os dados da emissão.',
      true
    );
  }

  podeSair(): boolean | Observable<boolean> {
    if (!this.temAlteracoes) return true;
    this.saida?.complete();
    this.saida = new Subject<boolean>();
    this.dialogo = 'sair';
    return this.saida;
  }

  responderSaida(sair: boolean): void {
    this.dialogo = null;
    this.saida?.next(sair);
    this.saida?.complete();
  }

  /** Fechar ou recarregar a aba não passa pelo roteador: quem pergunta é o navegador. */
  @HostListener('window:beforeunload', ['$event'])
  aoFecharAba(evento: Event): void {
    if (this.temAlteracoes) evento.preventDefault();
  }

  private executar(
    acao: (pagamentoId: number) => Observable<NotaFiscalPagamentoResponseDTO>,
    sucesso: string,
    falha: string,
    atualizaEmissao = false
  ): void {
    if (this.pagamentoId === null || this.processando) return;
    this.limparMensagens();
    this.processando = true;
    acao(this.pagamentoId).subscribe({
      next: nota => {
        this.aplicar(nota);
        if (atualizaEmissao) this.aplicarEmissao(nota);
        this.sucesso = sucesso;
        this.processando = false;
      },
      error: (err: unknown) => {
        this.processando = false;
        this.erro = extrairMensagemErro(err, falha);
        this.mostrarErros(err);
      }
    });
  }

  private aplicar(nota: NotaFiscalPagamentoResponseDTO): void {
    this.nota = nota;
    this.pendencias = nota.pendencias;
    this.avisos = nota.avisos;
    this.dados.setValue(grupoParaFormulario(CAMPOS_DADOS, nota.dados));
    this.conferidos = this.dados.value;
    this.dadosSalvos = JSON.stringify(this.dados.value);
  }

  /**
   * Número, data, link e observações só existem na nota emitida: salvar ou
   * restaurar o rascunho não mexe no que já foi digitado neles.
   */
  private aplicarEmissao(nota: NotaFiscalPagamentoResponseDTO): void {
    this.emissao.setValue(grupoParaFormulario(CAMPOS_EMISSAO, {
      ...nota,
      dataEmissao: nota.dataEmissao ?? hojeIso()
    }));
    this.emissaoSalva = JSON.stringify(this.emissao.value);
  }

  private mostrarErros(err: unknown): void {
    const campos = camposInvalidos(err);
    if (campos.length === 0) return;
    const dosDados = campos.filter(item => item.campo?.startsWith(PREFIXO_DADOS));
    if (dosDados.length > 0) {
      this.pendencias = dosDados;
      this.conferidos = this.dados.value;
      this.comoErro = true;
    } else if (!this.emitida) {
      // Os dados passaram; só o registro da emissão foi recusado.
      this.pendencias = [];
    }
    this.errosEmissao = Object.fromEntries(
      campos.filter(item => item.campo && !item.campo.startsWith(PREFIXO_DADOS)).map(item => [item.campo, item.mensagem])
    );
    this.focarErro();
  }

  private validarEmissao(): Mensagens {
    const { numeroNota, dataEmissao, linkArquivo } = this.valoresEmissao();
    const erros: Mensagens = {};
    if (!numeroNota) erros['numeroNota'] = 'é obrigatório';
    if (!dataEmissao) erros['dataEmissao'] = 'é obrigatória';
    else if (dataEmissao > hojeIso()) erros['dataEmissao'] = 'não pode ser futura';
    if (linkArquivo && !LINK_VALIDO.test(linkArquivo)) {
      erros['linkArquivo'] = 'deve ser um endereço começando com http:// ou https://';
    }
    return erros;
  }

  private porCampo(itens: readonly NotaFiscalPendenciaDTO[]): Mensagens {
    const mensagens: Mensagens = {};
    for (const { campo, mensagem } of itens) {
      const nome = campo?.replace(PREFIXO_DADOS, '');
      if (nome && this.dados.value[nome] === this.conferidos[nome]) mensagens[nome] = mensagem;
    }
    return mensagens;
  }

  private valoresDados(): NotaFiscalDadosDTO {
    return grupoParaApi(CAMPOS_DADOS, this.dados.value) as unknown as NotaFiscalDadosDTO;
  }

  private valoresEmissao(): NotaFiscalEmissaoDTO {
    return grupoParaApi(CAMPOS_EMISSAO, this.emissao.value) as unknown as NotaFiscalEmissaoDTO;
  }

  private limparMensagens(): void {
    this.erro = null;
    this.sucesso = null;
    this.comoErro = false;
    this.errosEmissao = {};
  }

  /** O destaque só existe depois de renderizado; um `setTimeout` pode rodar antes disso. */
  private focarErro(): void {
    afterNextRender(() => focarPrimeiroComErro(this.host), { injector: this.injector });
  }
}
