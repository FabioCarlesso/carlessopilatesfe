import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, model, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, map, Observable, of, Subject, switchMap, tap } from 'rxjs';
import { PacienteResponseDTO } from '../../../core/models/paciente';
import { ProfissionalResponseDTO } from '../../../core/models/profissional';
import { RECADO_TEXTO_MAX, RecadoRequestDTO, RecadoResponseDTO } from '../../../core/models/recado';
import { AuthService } from '../../../core/services/auth.service';
import { PacienteService } from '../../../core/services/paciente.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { RecadoService } from '../../../core/services/recado.service';
import { extrairMensagemErro } from '../../utils/api-error';
import {
  descreverAutoria,
  filtrarRecados,
  FiltroRecados,
  formatarDiaCurto,
  ordenarResolvidos,
  podeExcluirRecado
} from '../../utils/recados';

/** Quantos resolvidos a aba mostra: é consulta, e a API não pagina. */
export const LIMITE_RESOLVIDOS = 30;
/** Preferência de quadro aberto ou recolhido, por navegador. */
export const CHAVE_QUADRO_ABERTO = 'quadroRecadosAberto';
const TAMANHO_PAGINA_PROFISSIONAIS = 100;
const TAMANHO_SUGESTOES_PACIENTE = 6;

type Aba = 'abertos' | 'resolvidos';

/**
 * Quadro de recados da equipe (issue #336, carlessopilatesapi#277): o bloco de
 * recados da planilha da recepção, ao lado da agenda.
 *
 * - Abertos do dia (`data`): os sem lembrete e os com lembrete até o dia.
 * - Filtro por destinatário no cliente: o recado geral aparece em todos.
 * - Todos da equipe resolvem, reabrem e editam; só o autor ou o `ADMIN` exclui.
 *
 * É autossuficiente (carrega recados e, se não vierem, os profissionais) para
 * ser usado na agenda, na agenda do profissional e no início.
 */
@Component({
  selector: 'app-quadro-recados',
  imports: [FormsModule, NgTemplateOutlet, RouterLink],
  templateUrl: './quadro-recados.component.html',
  styleUrl: './quadro-recados.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class QuadroRecadosComponent {
  private readonly recadoService = inject(RecadoService);
  private readonly pacienteService = inject(PacienteService);
  private readonly profissionalService = inject(ProfissionalService);
  private readonly authService = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  /** `yyyy-MM-dd` do dia exibido. */
  readonly data = input.required<string>();
  /** Lista de destinatários; ausente, o quadro busca os profissionais sozinho. */
  readonly profissionais = input<ProfissionalResponseDTO[] | null>(null);
  readonly profissionalInicial = input<number | null>(null);

  /** Aberto ou recolhido. `model` porque a agenda muda o layout com ele (issue #350). */
  readonly aberto = model(lerPreferenciaAberto());
  readonly aba = signal<Aba>('abertos');
  readonly filtro = linkedSignal<FiltroRecados>(() => this.profissionalInicial() ?? 'todos');
  readonly abertos = signal<RecadoResponseDTO[]>([]);
  readonly resolvidos = signal<RecadoResponseDTO[] | null>(null);
  readonly carregando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly processandoId = signal<number | null>(null);
  readonly confirmandoExclusaoId = signal<number | null>(null);
  private readonly profissionaisCarregados = signal<ProfissionalResponseDTO[]>([]);

  // Formulário de novo recado e de edição.
  readonly formularioAberto = signal(false);
  readonly editandoId = signal<number | null>(null);
  readonly texto = signal('');
  readonly destinatarioId = signal<number | null>(null);
  readonly paciente = signal<{ id: number; nome: string } | null>(null);
  readonly lembrete = signal('');
  readonly buscaPaciente = signal('');
  readonly sugestoes = signal<PacienteResponseDTO[]>([]);
  readonly salvando = signal(false);
  readonly erroFormulario = signal<string | null>(null);
  private readonly termos = new Subject<string>();

  readonly textoMax = RECADO_TEXTO_MAX;
  readonly listaProfissionais = computed(() => this.profissionais() ?? this.profissionaisCarregados());
  readonly abertosFiltrados = computed(() => filtrarRecados(this.abertos(), this.filtro()));
  readonly resolvidosFiltrados = computed(() =>
    filtrarRecados(ordenarResolvidos(this.resolvidos() ?? []), this.filtro()).slice(0, LIMITE_RESOLVIDOS)
  );
  readonly diaLabel = computed(() => formatarDiaCurto(this.data()));
  readonly textoValido = computed(() => {
    const texto = this.texto().trim();
    return texto.length > 0 && texto.length <= RECADO_TEXTO_MAX;
  });


  constructor() {
    toObservable(this.data)
      .pipe(
        tap(() => {
          this.carregando.set(true);
          this.erro.set(null);
        }),
        switchMap(data =>
          this.recadoService.listar({ data }).pipe(
            map(recados => ({ recados, erro: null as string | null })),
            catchError(err => of({ recados: [] as RecadoResponseDTO[], erro: extrairMensagemErro(err, 'Não foi possível carregar os recados.') }))
          )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(({ recados, erro }) => {
        this.abertos.set(recados);
        this.erro.set(erro);
        this.carregando.set(false);
      });

    this.termos
      .pipe(
        debounceTime(300),
        distinctUntilChanged(),
        switchMap(termo =>
          termo.trim().length < 2
            ? of([])
            : this.pacienteService.listar(0, TAMANHO_SUGESTOES_PACIENTE, { nome: termo.trim(), ativo: true }).pipe(
                map(pagina => pagina.content),
                catchError(() => of([]))
              )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(pacientes => this.sugestoes.set(pacientes));

    // Só busca os profissionais se a tela não os passou: a agenda já os tem.
    toObservable(this.profissionais)
      .pipe(
        switchMap(lista =>
          lista !== null
            ? of(null)
            : this.profissionalService.listar(0, TAMANHO_PAGINA_PROFISSIONAIS, { ativo: true }).pipe(
                map(pagina => pagina.content),
                catchError(() => of([]))
              )
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(lista => {
        if (lista !== null) this.profissionaisCarregados.set(lista);
      });
  }

  alternar(): void {
    const aberto = !this.aberto();
    this.aberto.set(aberto);
    gravarPreferenciaAberto(aberto);
  }

  mudarAba(aba: Aba): void {
    this.aba.set(aba);
    if (aba === 'resolvidos' && this.resolvidos() === null) this.carregarResolvidos();
  }

  podeExcluir(recado: RecadoResponseDTO): boolean {
    // Lido na hora: o usuário pode trocar sem recarregar a tela.
    return podeExcluirRecado(recado, this.authService.getCurrentUser()?.email, this.authService.hasAnyRole(['ADMIN']));
  }

  lembreteLabel(recado: RecadoResponseDTO): string {
    return formatarDiaCurto(recado.dataLembrete, this.data().slice(0, 4));
  }

  autoria(email: string | null | undefined, quando: string | null | undefined): string {
    return descreverAutoria(email, quando);
  }

  resolver(recado: RecadoResponseDTO): void {
    this.executar(recado.id, this.recadoService.resolver(recado.id), 'Não foi possível resolver o recado.');
  }

  reabrir(recado: RecadoResponseDTO): void {
    this.executar(recado.id, this.recadoService.reabrir(recado.id), 'Não foi possível reabrir o recado.');
  }

  pedirExclusao(recado: RecadoResponseDTO): void {
    this.confirmandoExclusaoId.set(recado.id);
  }

  cancelarExclusao(): void {
    this.confirmandoExclusaoId.set(null);
  }

  excluir(recado: RecadoResponseDTO): void {
    this.confirmandoExclusaoId.set(null);
    this.executar(recado.id, this.recadoService.excluir(recado.id), 'Não foi possível excluir o recado.');
  }

  novo(): void {
    this.preencherFormulario(null);
    this.formularioAberto.set(true);
  }

  editar(recado: RecadoResponseDTO): void {
    this.preencherFormulario(recado);
    this.formularioAberto.set(true);
  }

  fecharFormulario(): void {
    if (this.salvando()) return;
    this.formularioAberto.set(false);
    this.editandoId.set(null);
  }

  digitarPaciente(termo: string): void {
    this.buscaPaciente.set(termo);
    this.termos.next(termo);
  }

  escolherPaciente(paciente: PacienteResponseDTO): void {
    this.paciente.set({ id: paciente.id, nome: paciente.nome });
    this.buscaPaciente.set('');
    this.sugestoes.set([]);
  }

  removerPaciente(): void {
    this.paciente.set(null);
  }

  salvar(): void {
    if (!this.textoValido() || this.salvando()) return;
    const dto: RecadoRequestDTO = {
      texto: this.texto().trim(),
      profissionalId: this.destinatarioId(),
      pacienteId: this.paciente()?.id ?? null,
      dataLembrete: this.lembrete() || null
    };
    const id = this.editandoId();
    this.salvando.set(true);
    this.erroFormulario.set(null);
    (id === null ? this.recadoService.criar(dto) : this.recadoService.atualizar(id, dto))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.salvando.set(false);
          this.formularioAberto.set(false);
          this.editandoId.set(null);
          this.recarregar();
        },
        error: err => {
          this.salvando.set(false);
          this.erroFormulario.set(extrairMensagemErro(err, 'Não foi possível salvar o recado.'));
        }
      });
  }

  private preencherFormulario(recado: RecadoResponseDTO | null): void {
    this.editandoId.set(recado?.id ?? null);
    this.texto.set(recado?.texto ?? '');
    this.destinatarioId.set(recado ? recado.profissionalId : typeof this.filtro() === 'number' ? (this.filtro() as number) : null);
    this.paciente.set(recado?.pacienteId ? { id: recado.pacienteId, nome: recado.pacienteNome ?? `Paciente ${recado.pacienteId}` } : null);
    this.lembrete.set(recado?.dataLembrete ?? '');
    this.buscaPaciente.set('');
    this.sugestoes.set([]);
    this.erroFormulario.set(null);
  }

  private executar(id: number, acao: Observable<unknown>, mensagem: string): void {
    if (this.processandoId() !== null) return;
    this.processandoId.set(id);
    this.erro.set(null);
    acao.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.processandoId.set(null);
        this.recarregar();
      },
      error: err => {
        this.processandoId.set(null);
        this.erro.set(extrairMensagemErro(err, mensagem));
        // O 409 quer dizer que outro já mexeu no recado: a lista está velha.
        this.recarregar();
      }
    });
  }

  /** Recarrega as duas abas: resolver e reabrir movem o recado de uma para a outra. */
  private recarregar(): void {
    this.recadoService
      .listar({ data: this.data() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: recados => this.abertos.set(recados), error: () => undefined });
    if (this.resolvidos() !== null) this.carregarResolvidos();
  }

  private carregarResolvidos(): void {
    this.recadoService
      .listar({ situacao: 'RESOLVIDO' })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: recados => this.resolvidos.set(recados),
        error: err => {
          this.resolvidos.set([]);
          this.erro.set(extrairMensagemErro(err, 'Não foi possível carregar os recados resolvidos.'));
        }
      });
  }
}

/** Exportada para quem liga `[(aberto)]` começar do mesmo valor do quadro. */
export function lerPreferenciaAberto(): boolean {
  try {
    return localStorage.getItem(CHAVE_QUADRO_ABERTO) !== 'false';
  } catch {
    return true;
  }
}

function gravarPreferenciaAberto(aberto: boolean): void {
  try {
    localStorage.setItem(CHAVE_QUADRO_ABERTO, String(aberto));
  } catch {
    // Sem armazenamento (modo privado restrito): o quadro só não lembra a escolha.
  }
}
