import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PagamentoResponseDTO, STATUS_PAGAMENTO_LABEL } from '../../../core/models/plano';
import { PagamentoService } from '../../../core/services/pagamento.service';
import { LocalDatePipe } from '../../pipes/local-date.pipe';
import { extrairMensagemErro } from '../../utils/api-error';
import { ConfirmarDialogComponent } from '../confirmar-dialog/confirmar-dialog.component';

/** Recusas definitivas da API: tentar de novo não muda a resposta, e a lista na tela está desatualizada. */
const RECUSAS_DEFINITIVAS = new Set([404, 409, 422]);

/**
 * Diálogo de exclusão de uma cobrança em aberto (issue #330,
 * `DELETE /api/pagamentos/{id}`, carlessopilatesapi#272), usado pela listagem de
 * pagamentos e pelo financeiro do paciente.
 *
 * Mostra o que vai sumir — paciente, período, valor e situação — e avisa que as
 * aulas da cobrança (carlessopilatesapi#284; o complemento não tem aulas próprias)
 * e os contatos registrados nela vão junto. A recusa da API aparece dentro
 * do próprio diálogo: na recusa definitiva (`404`, `409`, `422`) o botão de
 * confirmar some e `recusado` avisa a tela, que recarrega a lista por trás —
 * alguém pagou ou apagou a cobrança enquanto ela estava aberta.
 */
@Component({
  selector: 'app-excluir-pagamento-dialog',
  imports: [ConfirmarDialogComponent, CurrencyPipe, LocalDatePipe],
  templateUrl: './excluir-pagamento-dialog.component.html',
  styleUrl: './excluir-pagamento-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExcluirPagamentoDialogComponent {
  private readonly service = inject(PagamentoService);
  private readonly destroyRef = inject(DestroyRef);

  readonly pagamento = input.required<PagamentoResponseDTO>();
  readonly excluido = output<PagamentoResponseDTO>();
  readonly recusado = output<void>();
  readonly cancelar = output<void>();

  readonly processando = signal(false);
  readonly erro = signal<string | null>(null);
  /** Depois de uma recusa definitiva sobra só o "Fechar". */
  readonly encerrado = signal(false);
  readonly statusLabel = STATUS_PAGAMENTO_LABEL;

  confirmar(): void {
    if (this.processando() || this.encerrado()) return;
    const pagamento = this.pagamento();
    this.processando.set(true);
    this.erro.set(null);
    this.service
      .excluir(pagamento.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.processando.set(false);
          this.excluido.emit(pagamento);
        },
        error: err => {
          this.processando.set(false);
          this.erro.set(extrairMensagemErro(err, 'Erro ao excluir a cobrança.'));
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
