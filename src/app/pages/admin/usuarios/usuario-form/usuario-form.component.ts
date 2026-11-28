import { HttpErrorResponse } from '@angular/common/http';
import { AfterViewInit, Component, ElementRef, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { UserRole } from '../../../../core/models/auth';
import { ROLE_OPTIONS, RoleOption, UsuarioAdminResponseDTO } from '../../../../core/models/usuario-admin';
import { UsuarioAdminService } from '../../../../core/services/usuario-admin.service';
import { ProfissionalService } from '../../../../core/services/profissional.service';
import { parseRouteNumberParam } from '../../../../shared/utils/route-param';
import { focarPrimeiroCampo, focarPrimeiroInvalido } from '../../../../shared/utils/form-focus';
import { ehConflitoConcorrencia, MENSAGEM_CONFLITO_CONCORRENCIA } from '../../../../shared/utils/api-error';
import { CarregandoComponent } from '../../../../shared/components/carregando/carregando.component';

@Component({
  selector: 'app-usuario-form',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, CarregandoComponent],
  templateUrl: './usuario-form.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './usuario-form.component.scss'
})
export class UsuarioFormComponent implements OnInit, AfterViewInit {
  private readonly fb = inject(FormBuilder);
  private readonly service = inject(UsuarioAdminService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly profissionalService = inject(ProfissionalService);

  form!: FormGroup;
  isEdit = false;
  usuarioId: number | null = null;
  parametroInvalido = false;
  loading = false;
  salvando = false;
  erro: string | null = null;
  /** Versão carregada no GET: vai no PUT para a API recusar a edição se outra pessoa salvou antes. */
  private version: number | null = null;
  roles: RoleOption[] = ROLE_OPTIONS;
  /** Opções do "Profissional vinculado" (#312): os ativos, mais o vínculo atual se ele foi inativado. */
  profissionais: OpcaoProfissional[] = [];
  /** Vínculo carregado no GET, para saber se o PUT precisa mudá-lo ou se cabe o PATCH de remoção. */
  private profissionalOriginal: number | null = null;
  private profissionalOriginalNome: string | null = null;
  private profissionaisAtivos: OpcaoProfissional[] = [];

  ngOnInit(): void {
    this.form = this.fb.group({
      name: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(8)]],
      // Lista de papéis: um usuário acumula quantos precisar, mas ao menos um.
      roles: [[] as UserRole[], Validators.required],
      // Vínculo com o cadastro de profissional (#312); só aparece com o papel PROFISSIONAL.
      profissionalId: [null as number | null]
    });
    this.carregarProfissionais();

    if (!this.route.snapshot.paramMap.has('id')) {
      this.carregarRoles();
      return;
    }

    this.usuarioId = parseRouteNumberParam(this.route.snapshot.paramMap, 'id');
    if (this.usuarioId === null) {
      this.parametroInvalido = true;
      this.erro = 'Identificador inválido.';
      return;
    }

    this.isEdit = true;
    this.form.get('password')?.setValidators(Validators.minLength(8));
    this.form.get('password')?.updateValueAndValidity();
    this.carregarEdicao(this.usuarioId);
  }

  ngAfterViewInit(): void {
    if (!this.isEdit) focarPrimeiroCampo(this.host);
  }

  salvar(): void {
    if (this.parametroInvalido) {
      this.erro = 'Identificador inválido.';
      return;
    }

    if (this.salvando) return;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      focarPrimeiroInvalido(this.form, this.host);
      return;
    }

    this.salvando = true;
    this.erro = null;
    const valor = this.form.getRawValue();
    const senha: string = valor.password ?? '';

    const roles = this.papeisSelecionados();
    // Sem o papel PROFISSIONAL o vínculo não vai: a API o remove ao tirar o papel.
    const profissionalId: number | null = roles.includes('PROFISSIONAL') ? valor.profissionalId ?? null : null;

    const request$: Observable<unknown> = this.isEdit && this.usuarioId !== null
      ? this.atualizarComVinculo(this.usuarioId, {
          name: valor.name,
          email: valor.email,
          ...(senha ? { password: senha } : {}),
          roles,
          ...(profissionalId !== null && profissionalId !== this.profissionalOriginal ? { profissionalId } : {}),
          version: this.version
        }, roles.includes('PROFISSIONAL') && profissionalId === null && this.profissionalOriginal !== null)
      : this.service.cadastrar({
          name: valor.name,
          email: valor.email,
          password: senha,
          roles,
          ...(profissionalId !== null ? { profissionalId } : {})
        });

    request$.subscribe({
      next: () => this.router.navigate(['/admin/usuarios']),
      error: (err: HttpErrorResponse) => {
        this.erro = this.mensagemErroSalvar(err);
        this.salvando = false;
      }
    });
  }

  campo(nome: string) {
    return this.form.get(nome);
  }

  togglePapel(papel: UserRole): void {
    const controle = this.form.get('roles')!;
    const atual: UserRole[] = controle.value;
    controle.setValue(atual.includes(papel) ? atual.filter(r => r !== papel) : [...atual, papel]);
    controle.markAsTouched();
    // O campo some com o papel; limpar evita mandar um vínculo que a API recusaria.
    if (papel === 'PROFISSIONAL' && !this.papelSelecionado('PROFISSIONAL')) {
      this.form.get('profissionalId')!.setValue(null);
    }
  }

  /** O "Profissional vinculado" só faz sentido para quem tem o papel PROFISSIONAL. */
  get mostraProfissional(): boolean {
    return this.papelSelecionado('PROFISSIONAL');
  }

  papelSelecionado(papel: UserRole): boolean {
    return (this.form.get('roles')!.value as UserRole[]).includes(papel);
  }

  /** Papéis marcados na ordem das opções (a da API), não na ordem em que foram clicados. */
  private papeisSelecionados(): UserRole[] {
    const marcados: UserRole[] = this.form.get('roles')!.value;
    return this.roles.map(r => r.value).filter(valor => marcados.includes(valor));
  }

  /**
   * PUT do usuário e, quando o admin escolheu "Nenhum" para um vínculo que
   * existia, o PATCH de remoção: o PUT é parcial e não remove o vínculo.
   */
  private atualizarComVinculo(
    id: number,
    dto: Parameters<UsuarioAdminService['atualizar']>[1],
    removerVinculo: boolean
  ): Observable<unknown> {
    const put$ = this.service.atualizar(id, dto);
    return removerVinculo ? put$.pipe(switchMap(() => this.service.definirProfissional(id, null))) : put$;
  }

  private carregarProfissionais(): void {
    this.profissionalService.listar(0, TAMANHO_PAGINA_PROFISSIONAIS, { ativo: true }).pipe(
      map(page => page.content.map(p => ({ id: p.id, nome: p.nome }))),
      catchError(() => of([] as OpcaoProfissional[]))
    ).subscribe(ativos => {
      this.profissionaisAtivos = ativos;
      this.montarOpcoesProfissional();
    });
  }

  private montarOpcoesProfissional(): void {
    const opcoes = [...this.profissionaisAtivos];
    const atual = this.profissionalOriginal;
    if (atual !== null && !opcoes.some(p => p.id === atual)) {
      opcoes.push({ id: atual, nome: `${this.profissionalOriginalNome ?? 'Profissional ' + atual} (inativo)` });
    }
    this.profissionais = opcoes;
  }

  private carregarEdicao(id: number): void {
    this.loading = true;
    forkJoin({
      roles: this.rolesObservable(),
      usuario: this.service.buscar(id)
    }).subscribe({
      next: ({ roles, usuario }) => {
        this.roles = roles;
        this.preencherFormulario(usuario);
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.erro = this.mensagemErroCarregar(err);
        this.loading = false;
      }
    });
  }

  private carregarRoles(): void {
    this.rolesObservable().subscribe(roles => {
      this.roles = roles;
    });
  }

  private rolesObservable(): Observable<RoleOption[]> {
    return this.service.listarRoles().pipe(
      map(roles => (roles?.length ? roles : ROLE_OPTIONS)),
      catchError(() => of(ROLE_OPTIONS))
    );
  }

  private preencherFormulario(usuario: UsuarioAdminResponseDTO): void {
    this.version = usuario.version;
    this.profissionalOriginal = usuario.profissionalId ?? null;
    this.profissionalOriginalNome = usuario.profissionalNome ?? null;
    this.montarOpcoesProfissional();
    this.form.patchValue({
      name: usuario.name,
      email: usuario.email,
      roles: [...usuario.roles],
      password: '',
      profissionalId: this.profissionalOriginal
    });
  }

  private mensagemErroSalvar(err: HttpErrorResponse): string {
    // Dois 409 distintos: o locking otimista tem `type` próprio; os demais são e-mail duplicado.
    if (ehConflitoConcorrencia(err)) return MENSAGEM_CONFLITO_CONCORRENCIA;
    // 409 e 404 do vínculo (#312): profissional já vinculado a outro usuário ou inexistente.
    if (err?.status === 409 && ehErroDeVinculo(err)) {
      return 'Este profissional já está vinculado a outro usuário.';
    }
    if (err?.status === 404 && ehErroDeVinculo(err)) return 'Profissional não encontrado.';
    if (err?.status === 409) return 'Já existe um usuário com este e-mail.';
    if (err?.status === 400) return err.error?.message ?? 'Dados inválidos.';
    // Regras de papéis da API: alterar os próprios papéis, tirar o ADMIN do último
    // administrador ativo, usar papel reservado ou vincular profissional sem o papel
    // PROFISSIONAL/inativo. O `detail` já vem em português.
    if (err?.status === 422) return err.error?.detail ?? 'Não foi possível salvar os papéis do usuário.';
    return 'Erro ao salvar usuário.';
  }

  private mensagemErroCarregar(err: HttpErrorResponse): string {
    if (err?.status === 404) return 'Usuário não encontrado.';
    return 'Erro ao carregar usuário.';
  }
}

interface OpcaoProfissional {
  id: number;
  nome: string;
}

/** Página grande o bastante para o quadro de profissionais do estúdio. */
const TAMANHO_PAGINA_PROFISSIONAIS = 200;

/** O `detail` da API cita o profissional nos erros do vínculo (#255). */
function ehErroDeVinculo(err: HttpErrorResponse): boolean {
  const detalhe = err?.error?.detail;
  return typeof detalhe === 'string' && /profissional/i.test(detalhe);
}
