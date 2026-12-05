import { AfterViewInit, Component, ElementRef, OnInit, ChangeDetectionStrategy } from '@angular/core';

import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { TIPO_CONTRATO_LABEL, TipoContrato } from '../../../core/models/profissional';
import { parseRouteNumberParam } from '../../../shared/utils/route-param';
import { focarPrimeiroCampo, focarPrimeiroInvalido } from '../../../shared/utils/form-focus';
import { extrairMensagemErro } from '../../../shared/utils/api-error';
import { cpfValidator } from '../../../core/validators/cpf.validator';
import { MascaraDirective } from '../../../shared/directives/mascara.directive';
import { somenteDigitos } from '../../../shared/utils/mascara';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { corDaPaleta, CorProfissional, PALETA_PROFISSIONAIS } from '../../../shared/utils/agenda-recepcao';

/** `Validators.required` aceita "   "; a API recusa o registro em branco com `400`. */
function naoEmBranco(control: AbstractControl): ValidationErrors | null {
  const valor = control.value;
  return typeof valor === 'string' && valor.length > 0 && valor.trim().length === 0 ? { emBranco: true } : null;
}

/**
 * Só cores da paleta (#337): uma cor livre não garante o contraste do chip nos
 * dois temas. Vazio é a cor automática.
 */
function corDaPaletaValidator(control: AbstractControl): ValidationErrors | null {
  const valor = control.value;
  return !valor || corDaPaleta(valor) ? null : { corForaDaPaleta: true };
}

@Component({
  selector: 'app-profissional-form',
  imports: [ReactiveFormsModule, RouterLink, MascaraDirective, CarregandoComponent],
  templateUrl: './profissional-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './profissional-form.component.scss'
})
export class ProfissionalFormComponent implements OnInit, AfterViewInit {
  form!: FormGroup;
  isEdit = false;
  profissionalId: number | null = null;
  loading = false;
  salvando = false;
  erro: string | null = null;
  parametroInvalido = false;
  /** Versão carregada no GET: vai no PUT para a API recusar a edição se outra pessoa salvou antes. */
  private version: number | null = null;

  readonly tiposContrato: TipoContrato[] = ['CLT', 'PJ', 'AUTONOMO'];
  readonly tipoContratoLabel = TIPO_CONTRATO_LABEL;
  readonly paleta = PALETA_PROFISSIONAIS;
  /**
   * A cor gravada não é da paleta (só pela API direta): o seletor começa em
   * "Automática" e avisa, em vez de exibir uma cor que a agenda não usa. O
   * aviso some quando o ADMIN escolhe outra opção (o controle deixa de estar
   * `pristine`); sem mexer, o PUT omite a cor e a API mantém a gravada.
   */
  corForaDaPaleta = false;
  private readonly estilos = new Map<CorProfissional, Record<string, string>>();

  constructor(
    private fb: FormBuilder,
    private service: ProfissionalService,
    private route: ActivatedRoute,
    private router: Router,
    private host: ElementRef<HTMLElement>
  ) {}

  ngAfterViewInit(): void {
    if (!this.isEdit) focarPrimeiroCampo(this.host);
  }

  ngOnInit(): void {
    this.form = this.fb.group({
      nome: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      cpf: ['', [Validators.required, cpfValidator]],
      telefone: [''],
      // Obrigatório desde a issue #308 (carlessopilatesapi#250): todo profissional
      // do estúdio é fisioterapeuta, e o prontuário identifica cada evolução pelo
      // número no CREFITO. Sem máscara: o formato varia entre os regionais.
      numeroRegistro: ['', [Validators.required, naoEmBranco, Validators.maxLength(30)]],
      tipoContrato: ['', Validators.required],
      percentualPagamentoAula: [null, [Validators.required, Validators.min(0.01), Validators.max(100)]],
      dataInicio: ['', Validators.required],
      // Código da paleta (`#RRGGBB`), ou vazio para a cor automática (#337).
      cor: ['', corDaPaletaValidator]
    });

    const rawId = this.route.snapshot.paramMap.get('id');
    if (rawId === null) return;

    this.profissionalId = parseRouteNumberParam(this.route.snapshot.paramMap, 'id');
    if (this.profissionalId === null) {
      this.parametroInvalido = true;
      this.erro = 'Identificador inválido.';
      return;
    }

    this.isEdit = true;
    this.loading = true;
    this.service.buscar(this.profissionalId).subscribe({
      next: profissional => {
        const cor = corDaPaleta(profissional.cor);
        this.corForaDaPaleta = !!profissional.cor && cor === null;
        this.form.patchValue({ ...profissional, cor: cor?.codigo ?? '' });
        this.version = profissional.version;
        this.form.get('cpf')?.disable();
        // Cadastro antigo sem CREFITO (issue #308): a pendência aparece já na abertura.
        if (!profissional.numeroRegistro?.trim()) this.form.get('numeroRegistro')?.markAsTouched();
        this.loading = false;
      },
      error: () => {
        this.erro = 'Erro ao carregar profissional.';
        this.loading = false;
      }
    });
  }

  salvar(): void {
    if (this.parametroInvalido) {
      this.erro = 'Identificador inválido.';
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focarPrimeiroInvalido(this.form, this.host);
      return;
    }

    this.salvando = true;
    this.erro = null;
    const valor = this.form.getRawValue();

    const request$ = this.isEdit && this.profissionalId !== null
      ? this.service.atualizar(this.profissionalId, {
          nome: valor.nome,
          email: valor.email,
          telefone: valor.telefone,
          // O formulário já não deixa o registro em branco (issue #308).
          numeroRegistro: (valor.numeroRegistro ?? '').trim(),
          tipoContrato: valor.tipoContrato,
          percentualPagamentoAula: valor.percentualPagamentoAula,
          dataInicio: valor.dataInicio,
          // Só vai no PUT quando o ADMIN mexeu nela: omitida, a API mantém a
          // atual, e a string vazia a apaga (volta à automática).
          ...(this.campo('cor')?.dirty ? { cor: valor.cor ?? '' } : {}),
          version: this.version
        })
      : this.service.cadastrar({
          ...valor,
          cor: valor.cor || undefined,
          numeroRegistro: (valor.numeroRegistro ?? '').trim(),
          // Só dígitos, o formato único de envio (ver `shared/utils/mascara.ts`).
          cpf: somenteDigitos(valor.cpf),
          telefone: somenteDigitos(valor.telefone)
        });

    request$.subscribe({
      next: () => this.router.navigate(['/profissionais']),
      error: (err: unknown) => {
        // Explica o `409` de concorrência e traz o `detail` do `400` (ex.: CREFITO ausente).
        this.erro = extrairMensagemErro(err, 'Erro ao salvar profissional.');
        this.salvando = false;
      }
    });
  }

  campo(nome: string): AbstractControl | null {
    return this.form.get(nome);
  }

  /** Cor selecionada, ou `null` com "Automática". */
  get corSelecionada(): CorProfissional | null {
    return corDaPaleta(this.form.get('cor')?.value);
  }

  /** Tons claro e escuro no elemento; o SCSS escolhe pelo tema da prévia. */
  estiloDaCor(cor: CorProfissional): Record<string, string> {
    // Memorizado: o `[style]` recebe sempre o mesmo objeto para a mesma cor.
    let estilo = this.estilos.get(cor);
    if (estilo) return estilo;
    estilo = {
      '--pf-fundo-claro': cor.claro.fundo,
      '--pf-texto-claro': cor.claro.texto,
      '--pf-destaque-claro': cor.claro.destaque,
      '--pf-fundo-escuro': cor.escuro.fundo,
      '--pf-texto-escuro': cor.escuro.texto,
      '--pf-destaque-escuro': cor.escuro.destaque
    };
    this.estilos.set(cor, estilo);
    return estilo;
  }
}
