import { Component, DestroyRef, ElementRef, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BreadcrumbComponent } from '../../../shared/components/breadcrumb/breadcrumb.component';
import { forkJoin, of } from 'rxjs';
import { NotaFiscalEmitidaRequestDTO, NotaFiscalEmitidaResponseDTO } from '../../../core/models/nfse-emitida';
import { PacienteResponseDTO } from '../../../core/models/paciente';
import { NfseEmitidaService } from '../../../core/services/nfse-emitida.service';
import { PacienteService } from '../../../core/services/paciente.service';
import { parseRouteNumberParam } from '../../../shared/utils/route-param';
import { focarPrimeiroCampo, focarPrimeiroInvalido } from '../../../shared/utils/form-focus';
import { extrairMensagemErro } from '../../../shared/utils/api-error';
import { formatCompetencia } from '../../../shared/utils/competencia-mask';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';

/** Mesmo limite da coluna `link_arquivo` na API. */
export const LINK_ARQUIVO_MAX = 2048;
/**
 * Só `http://` ou `https://`: o link vai para o `href` de "Abrir NFSE", e
 * esquemas como `javascript:` não podem chegar lá. A API valida o mesmo.
 * Espaços nas pontas são tolerados porque o valor é aparado antes do envio, e
 * só espaços equivale a vazio: remove o link.
 */
export const LINK_ARQUIVO_PATTERN = /^\s*(https?:\/\/\S+)?\s*$/i;

@Component({
  selector: 'app-paciente-nfse-emitida-form',
  imports: [ReactiveFormsModule, RouterLink, BreadcrumbComponent, CarregandoComponent],
  templateUrl: './paciente-nfse-emitida-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './paciente-nfse-emitida-form.component.scss'
})
export class PacienteNfseEmitidaFormComponent implements OnInit {
  form!: FormGroup;
  pacienteId: number | null = null;
  nfseId: number | null = null;
  paciente: PacienteResponseDTO | null = null;
  loading = false;
  salvando = false;
  erro: string | null = null;
  parametroInvalido = false;

  constructor(
    private fb: FormBuilder,
    private pacienteService: PacienteService,
    private nfseEmitidaService: NfseEmitidaService,
    private route: ActivatedRoute,
    private router: Router,
    private destroyRef: DestroyRef,
    private host: ElementRef<HTMLElement>
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      competencia: ['', [
        Validators.required,
        Validators.pattern(/^(0[1-9]|1[0-2])\/\d{4}$/)
      ]],
      dataEmissao: ['', Validators.required],
      numeroNota: ['', Validators.maxLength(60)],
      valor: [null, Validators.min(0)],
      observacoes: [''],
      linkArquivo: ['', [Validators.maxLength(LINK_ARQUIVO_MAX), Validators.pattern(LINK_ARQUIVO_PATTERN)]]
    });

    this.pacienteId = parseRouteNumberParam(this.route.snapshot.paramMap, 'pacienteId');
    this.nfseId = parseRouteNumberParam(this.route.snapshot.paramMap, 'id');

    if (this.pacienteId === null || (this.route.snapshot.paramMap.has('id') && this.nfseId === null)) {
      this.parametroInvalido = true;
      this.erro = 'Identificador inválido.';
      return;
    }

    this.carregar();
  }

  get modoEdicao(): boolean {
    return this.nfseId !== null;
  }

  carregar(): void {
    if (this.pacienteId === null) return;

    this.loading = true;
    this.erro = null;

    const paciente$ = this.pacienteService.buscar(this.pacienteId);
    // O backend não expõe busca de NFSE por ID; em modo de edição a nota é
    // localizada na listagem do paciente, que também valida o vínculo.
    const notas$ = this.nfseId !== null
      ? this.nfseEmitidaService.listarPorPaciente(this.pacienteId)
      : of(null);

    forkJoin({ paciente: paciente$, notas: notas$ })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ paciente, notas }) => {
          this.paciente = paciente;

          if (this.nfseId !== null) {
            const nota = (notas ?? []).find(n => n.id === this.nfseId);
            if (!nota) {
              this.parametroInvalido = true;
              this.erro = 'NFSE emitida não encontrada para o paciente informado.';
              this.loading = false;
              return;
            }
            if (nota.pagamentoId) {
              // Salvar por aqui criaria um segundo registro: a nota de um pagamento tem tela própria (#366).
              this.router.navigate(['/notas-fiscais/pagamento', nota.pagamentoId], { replaceUrl: true });
              return;
            }
            this.preencherFormulario(nota);
          } else {
            // O formulário só existe no DOM após o *ngIf="!loading"; adia o foco.
            setTimeout(() => focarPrimeiroCampo(this.host));
          }

          this.loading = false;
        },
        error: err => {
          this.erro = extrairMensagemErro(err, 'Erro ao carregar dados da NFSE emitida.');
          this.parametroInvalido = true;
          this.loading = false;
        }
      });
  }

  private preencherFormulario(nota: NotaFiscalEmitidaResponseDTO): void {
    this.form.patchValue({
      competencia: nota.competencia,
      dataEmissao: nota.dataEmissao,
      numeroNota: nota.numeroNota ?? '',
      valor: nota.valor ?? null,
      observacoes: nota.observacoes ?? '',
      linkArquivo: nota.linkArquivo ?? ''
    });
  }

  campo(nome: string) {
    return this.form.get(nome);
  }

  formatarCompetencia(): void {
    const controle = this.form.get('competencia');
    if (!controle) return;

    const formatado = formatCompetencia(controle.value);
    if (formatado !== controle.value) {
      controle.setValue(formatado);
    }
  }

  salvar(): void {
    if (this.parametroInvalido || this.pacienteId === null) {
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

    const valor = this.form.value;
    const opt = (v: string | null | undefined): string | null => (v?.trim() ? v.trim() : null);
    const numero = valor.valor != null && valor.valor !== '' ? Number(valor.valor) : null;

    const dto: NotaFiscalEmitidaRequestDTO = {
      pacienteId: this.pacienteId,
      competencia: valor.competencia,
      dataEmissao: valor.dataEmissao,
      numeroNota: opt(valor.numeroNota),
      valor: numero != null && Number.isFinite(numero) ? numero : null,
      observacoes: opt(valor.observacoes),
      linkArquivo: opt(valor.linkArquivo)
    };

    this.nfseEmitidaService.salvar(dto)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.router.navigate(['/pacientes', this.pacienteId, 'nfse-emitidas']),
        error: err => {
          this.erro = extrairMensagemErro(err, 'Erro ao registrar NFSE emitida.');
          this.salvando = false;
        }
      });
  }
}
