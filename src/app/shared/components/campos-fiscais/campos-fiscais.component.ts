import { ChangeDetectionStrategy, Component, Input, OnDestroy } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { CampoFiscal, paraCopiar, paraFormulario, paraLeitura } from '../../utils/campos-fiscais';

/** Tempo em que o botão mostra "Copiado". */
const DURACAO_AVISO_MS = 2000;

/**
 * Campos da nota e da configuração fiscal, montados a partir da descrição em
 * `shared/utils/campos-fiscais.ts`. O `form` precisa ter um controle por campo; o
 * `id` de cada um é o próprio nome.
 */
@Component({
  selector: 'app-campos-fiscais',
  imports: [ReactiveFormsModule],
  templateUrl: './campos-fiscais.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './campos-fiscais.component.scss'
})
export class CamposFiscaisComponent implements OnDestroy {
  @Input({ required: true }) campos!: readonly CampoFiscal[];
  @Input({ required: true }) form!: FormGroup;
  /** Mensagem do que está errado ou faltando, por nome do campo. */
  @Input() problemas: Readonly<Record<string, string>> = {};
  /** Mensagem do que só merece conferência, por nome do campo. */
  @Input() avisos: Readonly<Record<string, string>> = {};
  /** Mostra os problemas como erro, depois de uma tentativa; antes disso são só destaque. */
  @Input() comoErro = false;
  @Input() leitura = false;
  @Input() copiavel = false;
  /** Só onde a obrigatoriedade é fixa: na nota ela depende dos outros campos, e quem a aponta é a API. */
  @Input() marcarObrigatorios = false;

  copiado: string | null = null;
  anuncio = '';
  falhaAoCopiar = false;
  private temporizador?: ReturnType<typeof setTimeout>;

  ngOnDestroy(): void {
    clearTimeout(this.temporizador);
  }

  /** Comprimento máximo digitado: documentos e códigos têm folga para a pontuação. */
  limite(campo: CampoFiscal): number | null {
    if (!campo.max) return null;
    return ['cpfCnpj', 'telefone', 'cep', 'codigo'].includes(campo.tipo) ? campo.max + 6 : campo.max;
  }

  descricao(campo: CampoFiscal): string | null {
    const ids = [
      campo.dica && `${campo.nome}-dica`,
      this.problemas[campo.nome] && `${campo.nome}-problema`,
      this.avisos[campo.nome] && `${campo.nome}-aviso`
    ].filter(Boolean);
    return ids.length ? ids.join(' ') : null;
  }

  /** Põe a máscara ao sair do campo; durante a digitação o texto fica como a pessoa escreveu. */
  formatar(campo: CampoFiscal): void {
    const controle = this.form.get(campo.nome);
    const formatado = paraFormulario(campo, controle?.value);
    if (controle && formatado !== controle.value) controle.setValue(formatado);
  }

  texto(campo: CampoFiscal): string {
    return paraLeitura(campo, this.form.get(campo.nome)?.value);
  }

  textoCopia(campo: CampoFiscal): string {
    return paraCopiar(campo, this.form.get(campo.nome)?.value);
  }

  async copiar(campo: CampoFiscal): Promise<void> {
    clearTimeout(this.temporizador);
    this.falhaAoCopiar = false;
    try {
      await navigator.clipboard.writeText(this.textoCopia(campo));
      this.copiado = campo.nome;
      this.anuncio = `${campo.rotulo}: copiado.`;
    } catch {
      this.copiado = null;
      this.falhaAoCopiar = true;
      this.anuncio = `Não foi possível copiar ${campo.rotulo}. Selecione o texto e copie manualmente.`;
      return;
    }
    this.temporizador = setTimeout(() => {
      this.copiado = null;
      this.anuncio = '';
    }, DURACAO_AVISO_MS);
  }
}
