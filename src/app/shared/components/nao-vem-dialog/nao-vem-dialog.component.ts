import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AulaResponseDTO,
  CONFIRMACAO_OBSERVACAO_MAX,
  DESFECHO_AUSENCIA_LABEL,
  DesfechoAusencia
} from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { extrairMensagemErro } from '../../utils/api-error';
import { ConfirmarDialogComponent } from '../confirmar-dialog/confirmar-dialog.component';

/** A aula do diálogo: o suficiente para identificá-la, venha ela da API ou de um evento da agenda. */
export interface AulaDoNaoVem {
  id: number;
  paciente: string;
  /** "sexta, 4 de dezembro às 08:00". */
  quando: string;
}

/** O `409` é definitivo: a aula mudou (atendimento, feriado, outra marcação) e a tela por trás está velha. */
const RECUSAS_DEFINITIVAS = new Set([404, 409]);

/**
 * Diálogo "Não vem" (issue #334, carlessopilatesapi#275): o paciente avisou que
 * não vem, e a recepção escolhe o desfecho.
 *
 * - **Aula realizada**: ausência sem justificativa — a aula é cobrada e gera
 *   repasse;
 * - **Direito a reposição**: ausência justificada — não cobra agora e entra nas
 *   reposições pendentes, sem prazo.
 *
 * Nos dois casos a vaga fica livre. O desfecho é obrigatório e não tem padrão:
 * escolher por engano o que cobra, ou o que não cobra, mexe no repasse do fisio.
 * A recusa da API aparece aqui dentro, como no diálogo de exclusão de cobrança.
 */
@Component({
  selector: 'app-nao-vem-dialog',
  imports: [ConfirmarDialogComponent, FormsModule],
  templateUrl: './nao-vem-dialog.component.html',
  styleUrl: './nao-vem-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class NaoVemDialogComponent {
  private readonly service = inject(AulaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly aula = input.required<AulaDoNaoVem>();
  readonly concluido = output<AulaResponseDTO>();
  readonly recusado = output<void>();
  readonly cancelar = output<void>();

  readonly desfecho = signal<DesfechoAusencia | null>(null);
  readonly observacao = signal('');
  readonly processando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly encerrado = signal(false);

  readonly observacaoMax = CONFIRMACAO_OBSERVACAO_MAX;
  readonly opcoes: { valor: DesfechoAusencia; rotulo: string; descricao: string }[] = [
    {
      valor: 'REALIZADA',
      rotulo: DESFECHO_AUSENCIA_LABEL.REALIZADA,
      descricao: 'Falta sem justificativa: a aula é cobrada e gera repasse ao profissional.'
    },
    {
      valor: 'REPOSICAO',
      rotulo: DESFECHO_AUSENCIA_LABEL.REPOSICAO,
      descricao: 'Ausência justificada (saúde, filho): não cobra agora e repõe depois, sem prazo.'
    }
  ];

  confirmar(): void {
    const desfecho = this.desfecho();
    if (desfecho === null || this.processando() || this.encerrado()) return;
    this.processando.set(true);
    this.erro.set(null);
    this.service
      .confirmar(this.aula().id, { status: 'NAO_VEM', desfecho, observacao: this.observacao() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: aula => {
          this.processando.set(false);
          this.concluido.emit(aula);
        },
        error: err => {
          this.processando.set(false);
          this.erro.set(extrairMensagemErro(err, 'Erro ao registrar a ausência.'));
          if (err instanceof HttpErrorResponse && RECUSAS_DEFINITIVAS.has(err.status)) {
            this.encerrado.set(true);
            this.recusado.emit();
          }
        }
      });
  }

  fechar(): void {
    if (this.processando()) return;
    this.cancelar.emit();
  }
}
