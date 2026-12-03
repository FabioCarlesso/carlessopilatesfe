import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PAPEIS } from '../../../core/models/auth';
import { BloqueioAgendaResponseDTO } from '../../../core/models/bloqueio-agenda';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { AuthService } from '../../../core/services/auth.service';
import { RelatorioService } from '../../../core/services/relatorio.service';
import { SITUACAO_ATENDIMENTO_MARCA } from '../../../shared/utils/atendimento';
import { descreverBloqueio, ehDiaInteiro } from '../../../shared/utils/bloqueio-agenda';
import {
  CalendarioDia,
  CalendarioEvento,
  DIAS_SEMANA_ABREVIADO,
  DIAS_SEMANA_EXTENSO,
  paraData
} from '../../../shared/utils/calendario';
import {
  CelulaRecepcao,
  CorProfissional,
  diaInicialDaRecepcao,
  horariosDoDia,
  montarGradeRecepcao,
  rotuloOcupacao,
  rotuloTurma,
  SubLinhaRecepcao
} from '../../../shared/utils/agenda-recepcao';

/**
 * Visão "Recepção" da agenda (issue #332): a semana como a planilha da
 * recepção — horário × dia, uma sub-linha e uma cor por fisio em cada horário,
 * a turma de cada célula com a ocupação `n/3` e as vagas.
 *
 * É um componente à parte, e não mais um ramo do `agenda.component`, porque o
 * SCSS da agenda já passou do orçamento de estilo por componente. Recebe os
 * dias já recortados pelos filtros da agenda e devolve o evento clicado: o
 * painel de ações continua sendo o da agenda.
 */
@Component({
  selector: 'app-agenda-recepcao',
  imports: [NgTemplateOutlet],
  templateUrl: './agenda-recepcao.component.html',
  styleUrl: './agenda-recepcao.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AgendaRecepcaoComponent implements OnInit {
  /** Dias da semana carregada (domingo a sábado), já com os filtros da agenda. */
  readonly dias = input.required<CalendarioDia[]>();
  readonly bloqueios = input<BloqueioAgendaResponseDTO[]>([]);
  /** Todos os profissionais carregados: é deles que sai a ordem das cores. */
  readonly profissionais = input<ProfissionalResponseDTO[]>([]);
  readonly hoje = input.required<string>();
  /** Chave do evento aberto no painel da agenda, para destacar o chip. */
  readonly chaveSelecionada = input<string | null>(null);
  readonly selecionar = output<CalendarioEvento>();

  /**
   * Capacidade por horário (`app.agenda.capacidade-por-horario` da API). Não há
   * endpoint de configuração: ela vem do relatório de ocupação, que a devolve
   * em `capacidadePorHorario`. O relatório é só de `ADMIN` e `RECEPCAO`; para
   * os demais, e se a consulta falhar, a célula mostra só "2 alunos", sem `/3`
   * — melhor do que fixar no código um 3 que a API pode mudar.
   */
  readonly capacidade = signal<number | null>(null);
  private readonly diaEscolhido = signal<string | null>(null);

  readonly grade = computed(() =>
    montarGradeRecepcao(this.dias(), this.bloqueios(), this.profissionais(), this.capacidade())
  );

  /**
   * Dia do celular. A escolha do usuário vale enquanto estiver na semana
   * exibida; ao navegar para outra semana, volta ao dia inicial.
   */
  readonly diaMobile = computed(() => {
    const colunas = this.grade().colunas;
    const escolhido = this.diaEscolhido();
    if (escolhido !== null && colunas.some(coluna => coluna.dia === escolhido)) return escolhido;
    return diaInicialDaRecepcao(colunas, this.hoje());
  });

  readonly horariosMobile = computed(() => {
    const dia = this.diaMobile();
    return dia === null ? [] : horariosDoDia(this.grade(), dia);
  });

  readonly colunaMobile = computed(() => this.grade().colunas.find(coluna => coluna.dia === this.diaMobile()) ?? null);

  readonly rotuloOcupacao = rotuloOcupacao;
  readonly marcaAtendimento = SITUACAO_ATENDIMENTO_MARCA;

  /**
   * Estilo de cor por objeto de cor, memorizado: o `[style]` recebe sempre o
   * mesmo objeto, e o Angular não reescreve as seis propriedades a cada ciclo.
   */
  private readonly estilos = new Map<CorProfissional, Record<string, string>>();

  private readonly authService = inject(AuthService);
  private readonly relatorioService = inject(RelatorioService);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    if (!this.authService.hasAnyRole(PAPEIS.relatorioPacientes)) return;
    // Uma consulta só por tela: a capacidade é configuração do servidor e não
    // muda de uma semana para outra.
    this.relatorioService.relatorioOcupacao({ semana: this.hoje() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: relatorio => {
          const capacidade = relatorio.capacidadePorHorario;
          this.capacidade.set(Number.isInteger(capacidade) && capacidade > 0 ? capacidade : null);
        },
        error: () => this.capacidade.set(null)
      });
  }

  estiloDaCor(cor: CorProfissional): Record<string, string> {
    let estilo = this.estilos.get(cor);
    if (estilo === undefined) {
      estilo = {
        '--rc-fundo-claro': cor.claro.fundo,
        '--rc-texto-claro': cor.claro.texto,
        '--rc-destaque-claro': cor.claro.destaque,
        '--rc-fundo-escuro': cor.escuro.fundo,
        '--rc-texto-escuro': cor.escuro.texto,
        '--rc-destaque-escuro': cor.escuro.destaque
      };
      this.estilos.set(cor, estilo);
    }
    return estilo;
  }

  escolherDia(dia: string): void {
    this.diaEscolhido.set(dia);
  }

  abrir(evento: CalendarioEvento): void {
    this.selecionar.emit(evento);
  }

  diaAbreviado(coluna: CalendarioDia): string {
    return DIAS_SEMANA_ABREVIADO[paraData(coluna.dia).getDay()];
  }

  diaExtenso(coluna: CalendarioDia): string {
    return DIAS_SEMANA_EXTENSO[paraData(coluna.dia).getDay()];
  }

  /** "Seg 07/12", o cabeçalho da coluna e o botão do dia no celular. */
  rotuloColuna(coluna: CalendarioDia): string {
    const [, mes, dia] = coluna.dia.split('-');
    return `${this.diaAbreviado(coluna)} ${dia}/${mes}`;
  }

  /** Bloqueios que tocam o dia da coluna, para o cabeçalho. */
  bloqueiosDaColuna(coluna: CalendarioDia): BloqueioAgendaResponseDTO[] {
    return this.bloqueios().filter(
      bloqueio => bloqueio.dataInicio <= coluna.dia && coluna.dia <= bloqueio.dataFim
    );
  }

  /**
   * A coluna inteira só fica hachurada com bloqueio de **dia inteiro**: o parcial
   * aparece no cabeçalho como texto e hachura só as células dos horários que cobre.
   */
  colunaBloqueada(coluna: CalendarioDia): boolean {
    return this.bloqueiosDaColuna(coluna).some(ehDiaInteiro);
  }

  rotuloBloqueios(bloqueios: readonly BloqueioAgendaResponseDTO[]): string {
    return bloqueios.length === 0 ? '' : `Estúdio bloqueado: ${bloqueios.map(descreverBloqueio).join('; ')}`;
  }

  /**
   * Frase da célula para o leitor de tela: dia, horário, fisio, turma, ocupação
   * e bloqueio. Na tela essas partes estão espalhadas entre cabeçalhos, faixa
   * colorida e chips.
   */
  rotuloCelula(coluna: CalendarioDia, horario: string, subLinha: SubLinhaRecepcao, celula: CelulaRecepcao): string {
    const partes = [`${this.diaExtenso(coluna)}, ${coluna.rotulo}, ${horario}, ${subLinha.profissional}`];
    partes.push(celula.eventos.length === 0 ? 'sem aulas' : rotuloTurma(celula));
    const ocupacao = rotuloOcupacao(celula);
    if (ocupacao) partes.push(ocupacao);
    const bloqueio = this.rotuloBloqueios(celula.bloqueios);
    if (bloqueio) partes.push(bloqueio);
    return partes.join('. ');
  }

  /**
   * Marca curta da situação no chip. Na recepção a cor é do fisio, então a
   * situação não pode depender dela (WCAG 1.4.1): a aula realizada leva a marca
   * do atendimento (✓ evoluída, ! sem evolução) e a sessão realizada, ✓. A
   * cancelada sai riscada, e feriado e reserva continuam escritos.
   */
  marcaDoEvento(evento: CalendarioEvento): string {
    if (evento.status !== 'REALIZADA' || evento.feriado || evento.reservada) return '';
    if (evento.atendimento) return this.marcaAtendimento[evento.atendimento] || '✓';
    return '✓';
  }
}
