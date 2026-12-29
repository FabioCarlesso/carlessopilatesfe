import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, Injector, OnInit } from '@angular/core';
import { FormControl, FormGroup, ValidatorFn } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { PAPEIS } from '../../../core/models/auth';
import { ConfiguracaoFiscalDTO } from '../../../core/models/configuracao-fiscal';
import { AuthService } from '../../../core/services/auth.service';
import { ConfiguracaoFiscalService } from '../../../core/services/configuracao-fiscal.service';
import { CamposFiscaisComponent } from '../../../shared/components/campos-fiscais/campos-fiscais.component';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { camposInvalidos, extrairMensagemErro } from '../../../shared/utils/api-error';
import {
  CampoFiscal,
  grupoParaApi,
  grupoParaFormulario,
  GRUPOS_CONFIGURACAO,
  paraApi,
  ValorFiscal
} from '../../../shared/utils/campos-fiscais';
import { focarPrimeiroComErro } from '../../../shared/utils/form-focus';

const CAMPOS: readonly CampoFiscal[] = GRUPOS_CONFIGURACAO.flatMap(grupo => grupo.campos);
/** O mesmo texto que a API usa enquanto não há configuração. */
const VALORES_INICIAIS: Partial<ConfiguracaoFiscalDTO> = {
  informarIbsCbs: false,
  modeloDescricaoServico: 'Aulas de Pilates - Competência {competencia}'
};

/** Confere o valor que vai para a API, sem a pontuação digitada. Erro: `{ fiscal: mensagem }`. */
function validador(campo: CampoFiscal): ValidatorFn {
  return controle => {
    const valor = paraApi(campo, controle.value as ValorFiscal);
    if (valor === null) return campo.obrigatorio ? { fiscal: 'campo obrigatório' } : null;
    return campo.padrao && !campo.padrao.test(String(valor)) ? { fiscal: campo.mensagem } : null;
  };
}

/** Dados fiscais do estúdio (issue #366): `ADMIN` edita e `FINANCEIRO` só consulta, como na API. */
@Component({
  selector: 'app-configuracao-fiscal-form',
  imports: [RouterLink, CamposFiscaisComponent, CarregandoComponent],
  templateUrl: './configuracao-fiscal-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './configuracao-fiscal-form.component.scss'
})
export class ConfiguracaoFiscalFormComponent implements OnInit {
  private readonly service = inject(ConfiguracaoFiscalService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  readonly podeEditar = inject(AuthService).hasAnyRole(PAPEIS.admin);
  readonly grupos = GRUPOS_CONFIGURACAO;

  readonly form = new FormGroup(
    Object.fromEntries(CAMPOS.map(campo => [campo.nome, new FormControl<ValorFiscal>(null, validador(campo))]))
  );
  loading = true;
  salvando = false;
  carregada = false;
  cadastrada = false;
  erro: string | null = null;
  sucesso: string | null = null;
  private errosApi: Record<string, string> = {};
  private version: number | null = null;

  ngOnInit(): void {
    this.service.buscar().subscribe({
      next: configuracao => {
        this.aplicar(configuracao);
        this.carregada = true;
        this.loading = false;
      },
      error: (err: unknown) => {
        this.erro = extrairMensagemErro(err, 'Erro ao carregar a configuração fiscal.');
        this.loading = false;
      }
    });
  }

  /** Erros do formulário nos campos já visitados, mais os que a API apontou no último envio. */
  get problemas(): Record<string, string> {
    const mensagens = { ...this.errosApi };
    for (const [nome, controle] of Object.entries(this.form.controls)) {
      const mensagem = controle.touched ? controle.errors?.['fiscal'] : null;
      if (mensagem) mensagens[nome] = mensagem;
    }
    return mensagens;
  }

  salvar(): void {
    this.erro = null;
    this.sucesso = null;
    this.errosApi = {};
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focarErro();
      return;
    }
    this.salvando = true;
    const dto = { ...grupoParaApi(CAMPOS, this.form.value as Record<string, ValorFiscal>), version: this.version };
    this.service.salvar(dto as unknown as ConfiguracaoFiscalDTO).subscribe({
      next: configuracao => {
        this.aplicar(configuracao);
        this.sucesso = 'Configuração fiscal salva.';
        this.salvando = false;
      },
      error: (err: unknown) => {
        this.erro = extrairMensagemErro(err, 'Erro ao salvar a configuração fiscal.');
        this.errosApi = Object.fromEntries(camposInvalidos(err).map(item => [item.campo, item.mensagem]));
        this.salvando = false;
        this.focarErro();
      }
    });
  }

  private aplicar(configuracao: ConfiguracaoFiscalDTO | null): void {
    this.cadastrada = !!configuracao;
    this.version = configuracao?.version ?? null;
    this.form.reset(grupoParaFormulario(CAMPOS, configuracao ?? VALORES_INICIAIS));
  }

  private focarErro(): void {
    afterNextRender(() => focarPrimeiroComErro(this.host), { injector: this.injector });
  }
}
