import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, linkedSignal, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AULA_OBSERVACAO_MAX,
  AulaResponseDTO,
  MODALIDADE_AULA_LABEL,
  MODALIDADES_AULA,
  ModalidadeAula
} from '../../../core/models/plano';
import { AulaService } from '../../../core/services/aula.service';
import { extrairMensagemErro } from '../../utils/api-error';

/**
 * Modalidade e observação da aula no painel da agenda (issue #335,
 * carlessopilatesapi#276): as anotações que a recepção fazia na planilha
 * ("ONLINE", "09/12 apenas").
 *
 * O `PATCH /aulas/{id}/detalhes` substitui os dois campos, então o formulário
 * sempre envia os dois. O rascunho é um `linkedSignal` das entradas: clicar em
 * outra aula com o painel aberto reaproveita o componente, e o rascunho da aula
 * anterior não pode vazar para a nova.
 */
@Component({
  selector: 'app-aula-detalhes-form',
  imports: [FormsModule],
  templateUrl: './aula-detalhes-form.component.html',
  styleUrl: './aula-detalhes-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AulaDetalhesFormComponent {
  private readonly service = inject(AulaService);
  private readonly destroyRef = inject(DestroyRef);

  readonly aulaId = input.required<number>();
  readonly modalidade = input<ModalidadeAula>('PRESENCIAL');
  readonly observacao = input<string | null>(null);
  readonly salvo = output<AulaResponseDTO>();

  readonly modalidadeRascunho = linkedSignal(() => this.modalidade());
  readonly observacaoRascunho = linkedSignal(() => this.observacao() ?? '');
  readonly processando = signal(false);
  readonly erro = signal<string | null>(null);

  readonly observacaoMax = AULA_OBSERVACAO_MAX;
  readonly opcoes = MODALIDADES_AULA.map(valor => ({ valor, rotulo: MODALIDADE_AULA_LABEL[valor] }));

  readonly tamanhoObservacao = computed(() => this.observacaoRascunho().length);
  /** O `maxlength` já impede digitar além; a guarda cobre o texto colado ou vindo de fora. */
  readonly observacaoLonga = computed(() => this.tamanhoObservacao() > AULA_OBSERVACAO_MAX);
  readonly alterado = computed(
    () =>
      this.modalidadeRascunho() !== this.modalidade() ||
      this.observacaoRascunho().trim() !== (this.observacao() ?? '').trim()
  );

  salvar(): void {
    if (!this.alterado() || this.observacaoLonga() || this.processando()) return;
    this.processando.set(true);
    this.erro.set(null);
    this.service
      .atualizarDetalhes(this.aulaId(), {
        modalidade: this.modalidadeRascunho(),
        observacao: this.observacaoRascunho()
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: aula => {
          this.processando.set(false);
          this.salvo.emit(aula);
        },
        error: err => {
          this.processando.set(false);
          this.erro.set(extrairMensagemErro(err, 'Não foi possível salvar a modalidade e a observação.'));
        }
      });
  }
}
