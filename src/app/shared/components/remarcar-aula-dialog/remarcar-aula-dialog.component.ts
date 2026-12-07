import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { AulaResponseDTO } from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { BloqueioAgendaService } from '../../../core/services/bloqueio-agenda.service';
import { extrairMensagemErro } from '../../utils/api-error';
import { consultarConflitoDoFisio } from '../../utils/conflito-fisio';
import { normalizarHora } from '../../utils/hora';
import { ConfirmarDialogComponent } from '../confirmar-dialog/confirmar-dialog.component';

/** A aula do diálogo: o que a remarcação usa, venha ela da API ou de um evento da agenda. */
export type AulaDaRemarcacao = Pick<
  AulaResponseDTO,
  'id' | 'data' | 'horario' | 'profissionalId' | 'profissionalNome' | 'statusConfirmacao'
>;

/**
 * `yyyy-MM-dd`, o formato que o `input[type=date]` produz e o único que o
 * `LocalDate` do backend aceita. O campo nativo parece impedir qualquer outra
 * coisa, mas aceita ano de até seis dígitos: digitar `20261` no segmento de ano
 * gera `20261-05-12`, que passaria por uma checagem de obrigatoriedade e voltaria
 * como `400 Dados inválidos` — erro que não diz nada a quem está remarcando.
 */
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Tempo mínimo entre o aviso de bloqueio e o "Remarcar mesmo assim": sem ele, o
 * segundo toque de um duplo clique aceitaria um aviso que ninguém leu.
 */
export const ESPERA_ACEITE_MS = 600;

/**
 * Diálogo "Remarcar aula" (issues #131, #266 e #349), usado na lista de aulas,
 * na agenda e nas confirmações. Grava a remarcação e devolve a aula atualizada;
 * quem abre decide a mensagem e a recarga.
 */
@Component({
  selector: 'app-remarcar-aula-dialog',
  imports: [ConfirmarDialogComponent, DatePipe, FormsModule],
  templateUrl: './remarcar-aula-dialog.component.html',
  styleUrl: './remarcar-aula-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RemarcarAulaDialogComponent {
  private readonly service = inject(AulaService);
  private readonly bloqueioService = inject(BloqueioAgendaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly aula = input.required<AulaDaRemarcacao>();
  readonly concluido = output<AulaResponseDTO>();
  readonly cancelar = output<void>();

  // O campo abre na data atual da aula: remarcar costuma ser mover um ou dois
  // dias, e partir do valor vigente poupa a digitação inteira.
  readonly data = linkedSignal(() => this.aula().data);
  readonly horarioAtual = computed(() => normalizarHora(this.aula().horario));
  /** `HH:mm` do `<input type="time">`; vazio mantém o horário atual da aula. */
  readonly horario = linkedSignal(() => this.horarioAtual() ?? '');
  readonly dataInvalida = signal(false);
  readonly processando = signal(false);
  readonly erro = signal<string | null>(null);
  /**
   * Bloqueio do fisio no novo horário (issue #333). É aviso, não recusa: o
   * primeiro "Remarcar" mostra o conflito e o segundo ("Remarcar mesmo assim")
   * segue. Mexer na data ou no horário o descarta, e o novo é conferido.
   */
  readonly conflito = signal<string | null>(null);
  private avisadoEm = 0;

  private readonly campoData = viewChild.required<ElementRef<HTMLInputElement>>('campoData');

  alterarData(valor: string): void {
    this.data.set(valor);
    this.descartarAvisos();
  }

  alterarHorario(valor: string): void {
    this.horario.set(valor);
    this.descartarAvisos();
  }

  confirmar(): void {
    if (this.processando()) return;

    const data = this.data();
    // Obrigatoriedade e formato. Data passada não é validada aqui de propósito: a
    // API a aceita, para registrar reposições já ocorridas.
    if (!DATA_ISO.test(data)) {
      this.dataInvalida.set(true);
      this.erro.set(null);
      // Sem mover o foco, quem usa teclado ou leitor de tela fica no botão de
      // confirmar e não recebe aviso nenhum: a mensagem está ligada ao campo por
      // `aria-describedby`, que só é lido quando ele ganha foco.
      this.campoData().nativeElement.focus();
      return;
    }

    const aula = this.aula();
    // Horário em branco mantém o atual: a API só troca o que recebe.
    const horario = this.horario() || null;
    // Confirmar sem trocar nada é o caminho de um Enter distraído: o diálogo
    // abre com a data e o horário atuais e o foco já no botão. A API trata como
    // no-op e responde 200, mas o PATCH e o recarregamento seriam desperdício.
    if (data === aula.data && (horario === null || horario === this.horarioAtual())) {
      this.cancelar.emit();
      return;
    }

    if (this.conflito() !== null) {
      if (Date.now() - this.avisadoEm >= ESPERA_ACEITE_MS) this.remarcar(data, horario);
      return;
    }

    // Aviso de conflito (issue #333) antes de gravar: o fisio da aula bloqueou o
    // novo horário? Os campos ficam travados até a resposta, para que o que foi
    // conferido seja o que vai ser gravado.
    const profissionalId = aula.profissionalId ?? null;
    if (profissionalId === null) {
      this.remarcar(data, horario);
      return;
    }
    this.processando.set(true);
    this.erro.set(null);
    consultarConflitoDoFisio(this.bloqueioService, profissionalId, data, horario ?? this.horarioAtual())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(texto => {
        if (texto === null) {
          this.remarcar(data, horario);
          return;
        }
        this.processando.set(false);
        this.avisadoEm = Date.now();
        this.conflito.set(`${aula.profissionalNome ?? 'O profissional'} bloqueou este horário: ${texto}.`);
      });
  }

  fechar(): void {
    if (this.processando()) return;
    this.cancelar.emit();
  }

  private remarcar(data: string, horario: string | null): void {
    this.processando.set(true);
    this.erro.set(null);
    this.service.remarcar(this.aula().id, data, horario).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      // `processando` continua ligado: quem abriu fecha o diálogo, e nenhum
      // clique no intervalo remarca de novo.
      next: atualizada => this.concluido.emit(atualizada),
      error: err => {
        this.processando.set(false);
        // O diálogo fica aberto com o motivo dentro: o 409 diz por que a data não
        // serve (aula já realizada, paciente já tem aula no dia, profissional sem
        // vaga no novo horário) e existe para que se escolha outra ali mesmo.
        this.erro.set(extrairMensagemErro(err, 'Erro ao remarcar aula.'));
      }
    });
  }

  /** A recusa e o aviso eram sobre a escolha anterior; mantê-los afirmaria algo que deixou de valer. */
  private descartarAvisos(): void {
    this.dataInvalida.set(false);
    this.erro.set(null);
    this.conflito.set(null);
  }
}
