import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, OnInit, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import {
  BLOQUEIO_MOTIVO_MAX,
  BloqueioAgendaRequestDTO,
  BloqueioAgendaResponseDTO,
  DIA_SEMANA_ABREVIADO,
  DIA_SEMANA_LABEL,
  DIAS_SEMANA_API,
  DiaSemana
} from '../../../core/models/bloqueio-agenda';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { AuthService } from '../../../core/services/auth.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { extrairMensagemErro } from '../../utils/api-error';
import { descreverQuando, diaSemanaDe, ehRecorrente, podeAlterarBloqueio } from '../../utils/bloqueio-agenda';
import { somarDias } from '../../utils/calendario';
import { minutosDoDia, normalizarHora } from '../../utils/hora';
import { ConfirmarDialogComponent } from '../confirmar-dialog/confirmar-dialog.component';
import { CarregandoComponent } from '../carregando/carregando.component';

/** Ponto de partida do bloqueio novo: a célula clicada na agenda, ou nada. */
export interface BloqueioDialogInicial {
  profissionalId: number | null;
  /** `yyyy-MM-dd`. */
  data: string;
  /** `HH:mm`; ausente = dia inteiro. */
  horaInicio?: string | null;
  horaFim?: string | null;
}

/** Valor do `<select>` de profissional; o estúdio não é um id. */
const ESTUDIO = 'estudio';

/**
 * Diálogo de bloqueio da agenda (issue #333): cria, edita, exclui e encerra a
 * recorrência, direto da agenda. A tela de administração continua com o
 * formulário completo (tipo, feriado); aqui o bloqueio nasce sempre `OUTRO`, e a
 * edição preserva o tipo que ele já tinha.
 *
 * Quem pode o quê vem de `podeAlterarBloqueio` — o mesmo recorte da API
 * (carlessopilatesapi#274): o profissional só vê a própria agenda no select, a
 * recepção vê os profissionais mas não o estúdio, o admin vê tudo. Um `403`
 * mesmo assim (o vínculo do usuário mudou, por exemplo) vira uma frase clara no
 * próprio diálogo.
 */
@Component({
  selector: 'app-bloqueio-dialog',
  imports: [FormsModule, ConfirmarDialogComponent, CarregandoComponent],
  templateUrl: './bloqueio-dialog.component.html',
  styleUrl: './bloqueio-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BloqueioDialogComponent implements OnInit {
  private readonly service = inject(BloqueioAgendaService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  /** Bloqueio a editar; `null` cria um novo a partir de `inicial`. */
  readonly bloqueioId = input<number | null>(null);
  readonly inicial = input<BloqueioDialogInicial | null>(null);
  /** Dia da ocorrência clicada: é a partir dele que "Encerrar" sugere parar. */
  readonly dataOcorrencia = input<string | null>(null);
  readonly profissionais = input<ProfissionalResponseDTO[]>([]);

  /** Depois de criar, alterar, excluir ou encerrar: a agenda recarrega. */
  readonly concluido = output<string>();
  readonly cancelar = output<void>();

  readonly carregando = signal(false);
  readonly processando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly tentouSalvar = signal(false);
  /** Bloqueio carregado na edição, para preservar o tipo e decidir as ações. */
  readonly original = signal<BloqueioAgendaResponseDTO | null>(null);
  /** Painel de confirmação aberto dentro do diálogo: excluir ou encerrar. */
  readonly confirmando = signal<'excluir' | 'encerrar' | null>(null);

  // Campos (ngModel). Signals para que o OnPush acompanhe as derivações.
  readonly profissional = signal<string>(ESTUDIO);
  readonly dataInicio = signal('');
  readonly dataFim = signal('');
  readonly diaInteiro = signal(false);
  readonly horaInicio = signal('');
  readonly horaFim = signal('');
  readonly motivo = signal('');
  readonly repetir = signal(false);
  readonly diasSemana = signal<DiaSemana[]>([]);
  /** Último dia da recorrência ao encerrar. */
  readonly encerrarEm = signal('');

  readonly motivoMax = BLOQUEIO_MOTIVO_MAX;
  readonly estudio = ESTUDIO;
  readonly dias = DIAS_SEMANA_API.map(dia => ({ valor: dia, abreviado: DIA_SEMANA_ABREVIADO[dia], extenso: DIA_SEMANA_LABEL[dia] }));

  private readonly papeis = this.authService.getCurrentUserRoles();
  private readonly vinculado = this.authService.getProfissionalVinculadoId();

  readonly modoEdicao = computed(() => this.bloqueioId() !== null);

  /** Opções do select de profissional, já recortadas pelo papel. */
  readonly opcoes = computed(() => {
    const opcoes: { valor: string; rotulo: string }[] = [];
    if (podeAlterarBloqueio(this.papeis, this.vinculado, null)) opcoes.push({ valor: ESTUDIO, rotulo: 'Estúdio inteiro' });
    for (const p of this.profissionais()) {
      if (podeAlterarBloqueio(this.papeis, this.vinculado, p.id)) opcoes.push({ valor: String(p.id), rotulo: p.nome });
    }
    // O profissional do bloqueio aberto precisa estar no select mesmo que a
    // lista carregada não o traga (inativo, por exemplo).
    const atual = this.original();
    if (atual?.profissionalId != null && !opcoes.some(o => o.valor === String(atual.profissionalId))) {
      opcoes.push({ valor: String(atual.profissionalId), rotulo: atual.profissionalNome ?? `Profissional ${atual.profissionalId}` });
    }
    return opcoes;
  });

  readonly profissionalId = computed<number | null>(() =>
    this.profissional() === ESTUDIO ? null : Number(this.profissional())
  );
  readonly doEstudio = computed(() => this.profissionalId() === null);

  readonly erros = computed(() => {
    const erros: Record<string, string> = {};
    if (!this.dataInicio()) erros['dataInicio'] = 'Informe a data.';
    if (this.dataFim() && this.dataInicio() && this.dataFim() < this.dataInicio()) {
      erros['dataFim'] = 'A data final não pode ser anterior à inicial.';
    }
    if (!this.diaInteiro()) {
      const inicio = minutosDoDia(this.horaInicio());
      const fim = minutosDoDia(this.horaFim());
      if (inicio === null || fim === null) erros['horas'] = 'Informe a hora inicial e a final, ou marque o dia inteiro.';
      else if (fim <= inicio) erros['horas'] = 'A hora final deve ser posterior à inicial.';
    }
    if (this.repetir() && this.diasSemana().length === 0) erros['dias'] = 'Escolha ao menos um dia da semana.';
    if (this.doEstudio() && !this.motivo().trim()) erros['motivo'] = 'O motivo é obrigatório no bloqueio do estúdio.';
    if (!podeAlterarBloqueio(this.papeis, this.vinculado, this.profissionalId())) {
      erros['profissional'] = 'Você não pode bloquear esta agenda.';
    }
    return erros;
  });

  readonly invalido = computed(() => Object.keys(this.erros()).length > 0);

  /** Encerrar só faz sentido no recorrente que ainda vale depois do dia sugerido. */
  readonly podeEncerrar = computed(() => {
    const atual = this.original();
    return atual !== null && ehRecorrente(atual) && (atual.dataFim === null || atual.dataFim > (this.encerrarEm() || atual.dataInicio));
  });

  readonly podeAlterar = computed(() => {
    const atual = this.original();
    if (!this.modoEdicao()) return true;
    return atual !== null && podeAlterarBloqueio(this.papeis, this.vinculado, atual.profissionalId ?? null);
  });

  readonly exibirSalvar = computed(
    () => this.confirmando() === null && !this.carregando() && this.podeAlterar() && (!this.modoEdicao() || this.original() !== null)
  );

  readonly resumoOriginal = computed(() => {
    const atual = this.original();
    return atual === null ? '' : descreverQuando(atual);
  });

  readonly erroEncerrar = computed(() => {
    const atual = this.original();
    const ultimo = this.encerrarEm();
    if (atual === null) return null;
    if (!ultimo) return 'Informe o último dia do bloqueio.';
    if (ultimo < atual.dataInicio) return 'O último dia não pode ser anterior ao início. Para apagar o bloqueio, use Excluir.';
    return null;
  });

  ngOnInit(): void {
    const id = this.bloqueioId();
    if (id !== null) {
      this.carregar(id);
      return;
    }
    const inicial = this.inicial();
    const padrao = this.opcoes()[0]?.valor ?? ESTUDIO;
    const pedido = inicial?.profissionalId != null ? String(inicial.profissionalId) : null;
    this.profissional.set(pedido !== null && this.opcoes().some(o => o.valor === pedido) ? pedido : padrao);
    this.dataInicio.set(inicial?.data ?? '');
    this.dataFim.set(inicial?.data ?? '');
    const hora = normalizarHora(inicial?.horaInicio ?? null);
    this.diaInteiro.set(hora === null);
    this.horaInicio.set(hora ?? '');
    this.horaFim.set(normalizarHora(inicial?.horaFim ?? null) ?? '');
  }

  private carregar(id: number): void {
    this.carregando.set(true);
    this.service.buscar(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: bloqueio => {
        this.original.set(bloqueio);
        this.profissional.set(bloqueio.profissionalId == null ? ESTUDIO : String(bloqueio.profissionalId));
        this.dataInicio.set(bloqueio.dataInicio);
        this.dataFim.set(bloqueio.dataFim ?? '');
        const inicio = normalizarHora(bloqueio.horaInicio);
        const fim = normalizarHora(bloqueio.horaFim);
        this.diaInteiro.set(inicio === null || fim === null);
        this.horaInicio.set(inicio ?? '');
        this.horaFim.set(fim ?? '');
        this.motivo.set(bloqueio.motivo ?? '');
        this.diasSemana.set([...(bloqueio.diasSemana ?? [])]);
        this.repetir.set(ehRecorrente(bloqueio));
        this.encerrarEm.set(this.sugestaoDeEncerramento(bloqueio));
        this.carregando.set(false);
      },
      error: err => {
        this.carregando.set(false);
        this.erro.set(
          err instanceof HttpErrorResponse && err.status === 404
            ? 'Este bloqueio não existe mais.'
            : extrairMensagemErro(err, 'Não foi possível carregar o bloqueio.')
        );
      }
    });
  }

  /**
   * O dia anterior à ocorrência clicada: "parar a partir desta terça". Nunca
   * antes do início do bloqueio.
   */
  private sugestaoDeEncerramento(bloqueio: BloqueioAgendaResponseDTO): string {
    const base = this.dataOcorrencia();
    if (base === null) return bloqueio.dataInicio;
    const anterior = somarDias(base, -1);
    return anterior < bloqueio.dataInicio ? bloqueio.dataInicio : anterior;
  }

  alternarRepetir(valor: boolean): void {
    this.repetir.set(valor);
    // Ligar a repetição já marca o dia da semana da data escolhida, e a data
    // final passa a ser opcional: em branco, o bloqueio vale até ser encerrado.
    if (valor) {
      if (this.diasSemana().length === 0 && this.dataInicio()) this.diasSemana.set([diaSemanaDe(this.dataInicio())]);
      if (this.dataFim() === this.dataInicio()) this.dataFim.set('');
    } else if (!this.dataFim()) {
      this.dataFim.set(this.dataInicio());
    }
  }

  alternarDia(dia: DiaSemana, marcado: boolean): void {
    const atuais = new Set(this.diasSemana());
    if (marcado) atuais.add(dia);
    else atuais.delete(dia);
    this.diasSemana.set(DIAS_SEMANA_API.filter(d => atuais.has(d)));
  }

  diaMarcado(dia: DiaSemana): boolean {
    return this.diasSemana().includes(dia);
  }

  aoMudarDataInicio(valor: string): void {
    const anterior = this.dataInicio();
    this.dataInicio.set(valor);
    // No avulso de um dia, a data final acompanha a inicial.
    if (!this.repetir() && (this.dataFim() === anterior || !this.dataFim())) this.dataFim.set(valor);
  }

  private montarRequest(dataFim: string | null): BloqueioAgendaRequestDTO {
    const motivo = this.motivo().trim();
    return {
      dataInicio: this.dataInicio(),
      dataFim,
      horaInicio: this.diaInteiro() ? null : this.horaInicio(),
      horaFim: this.diaInteiro() ? null : this.horaFim(),
      motivo: motivo ? motivo : null,
      // O diálogo não escolhe tipo: o bloqueio novo é `OUTRO`, e o editado mantém o seu.
      tipo: this.original()?.tipo ?? 'OUTRO',
      profissionalId: this.profissionalId(),
      diasSemana: this.repetir() ? this.diasSemana() : []
    };
  }

  salvar(): void {
    if (this.processando() || this.carregando()) return;
    this.tentouSalvar.set(true);
    if (this.invalido()) return;
    // Avulso sem data final é um dia só; o recorrente sem data final não tem fim.
    const dataFim = this.dataFim() || (this.repetir() ? null : this.dataInicio());
    const request = this.montarRequest(dataFim);
    const id = this.bloqueioId();
    this.executar(
      id === null ? this.service.criar(request) : this.service.atualizar(id, request),
      id === null ? 'Horário bloqueado.' : 'Bloqueio atualizado.',
      'Não foi possível salvar o bloqueio.'
    );
  }

  pedir(acao: 'excluir' | 'encerrar'): void {
    this.erro.set(null);
    this.confirmando.set(acao);
  }

  desistir(): void {
    if (this.processando()) return;
    this.confirmando.set(null);
  }

  excluir(): void {
    const id = this.bloqueioId();
    if (id === null || this.processando()) return;
    this.executar(this.service.excluir(id), 'Bloqueio excluído.', 'Não foi possível excluir o bloqueio.');
  }

  /**
   * Encerra a recorrência preenchendo a data final: as semanas anteriores
   * continuam no histórico, as seguintes somem. Reenvia o bloqueio original —
   * o `PUT` é substituição completa — e não o que estiver editado nos campos.
   */
  encerrar(): void {
    const id = this.bloqueioId();
    const atual = this.original();
    if (id === null || atual === null || this.processando() || this.erroEncerrar() !== null) return;
    const request: BloqueioAgendaRequestDTO = {
      dataInicio: atual.dataInicio,
      dataFim: this.encerrarEm(),
      horaInicio: normalizarHora(atual.horaInicio),
      horaFim: normalizarHora(atual.horaFim),
      motivo: atual.motivo,
      tipo: atual.tipo ?? 'OUTRO',
      profissionalId: atual.profissionalId ?? null,
      diasSemana: atual.diasSemana ?? []
    };
    this.executar(this.service.atualizar(id, request), 'Recorrência encerrada.', 'Não foi possível encerrar a recorrência.');
  }

  private executar(requisicao$: Observable<unknown>, sucesso: string, falha: string): void {
    this.processando.set(true);
    this.erro.set(null);
    requisicao$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.processando.set(false);
        this.concluido.emit(sucesso);
      },
      error: err => {
        this.processando.set(false);
        this.erro.set(
          err instanceof HttpErrorResponse && err.status === 403
            ? 'Você não tem permissão para alterar este bloqueio: o profissional só bloqueia a própria agenda, e o bloqueio do estúdio é do administrador.'
            : extrairMensagemErro(err, falha)
        );
      }
    });
  }

  fechar(): void {
    if (this.processando()) return;
    this.cancelar.emit();
  }

  mostrarErro(campo: string): string | null {
    return this.tentouSalvar() ? this.erros()[campo] ?? null : null;
  }
}
