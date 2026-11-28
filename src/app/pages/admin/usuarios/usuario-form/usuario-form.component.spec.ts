import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { ROLE_OPTIONS, UsuarioAdminResponseDTO } from '../../../../core/models/usuario-admin';
import { UsuarioAdminService } from '../../../../core/services/usuario-admin.service';
import { ProfissionalService } from '../../../../core/services/profissional.service';
import { ProfissionalPage, ProfissionalResponseDTO } from '../../../../core/models/profissional';
import { MENSAGEM_CONFLITO_CONCORRENCIA } from '../../../../shared/utils/api-error';
import { UsuarioFormComponent } from './usuario-form.component';

const mockUsuario: UsuarioAdminResponseDTO = {
  version: 0,
  id: 42,
  name: 'Maria Admin',
  email: 'maria@carlessopilates.com',
  roles: ['ADMIN'],
  ativo: true
};

const profissionaisAtivos = [
  { id: 1, nome: 'Camila Neres', ativo: true },
  { id: 2, nome: 'Claudia Perea', ativo: true }
] as ProfissionalResponseDTO[];

async function setup(
  idParam: string | null,
  service?: jasmine.SpyObj<UsuarioAdminService>,
  profissionais: ProfissionalResponseDTO[] = profissionaisAtivos
) {
  const profissionalSpy = jasmine.createSpyObj<ProfissionalService>('ProfissionalService', ['listar']);
  profissionalSpy.listar.and.returnValue(of({
    content: profissionais, totalElements: profissionais.length, totalPages: 1, size: 200, number: 0
  } as unknown as ProfissionalPage));

  const serviceSpy = service ?? jasmine.createSpyObj<UsuarioAdminService>(
    'UsuarioAdminService',
    ['buscar', 'cadastrar', 'atualizar', 'listarRoles', 'definirProfissional']
  );

  if (!service) {
    serviceSpy.listarRoles.and.returnValue(of(ROLE_OPTIONS));
    serviceSpy.buscar.and.returnValue(of(mockUsuario));
    serviceSpy.cadastrar.and.returnValue(of(mockUsuario));
    serviceSpy.atualizar.and.returnValue(of(mockUsuario));
  }

  await TestBed.configureTestingModule({
    imports: [UsuarioFormComponent],
    providers: [
      provideRouter([]),
      { provide: UsuarioAdminService, useValue: serviceSpy },
      { provide: ProfissionalService, useValue: profissionalSpy },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            paramMap: convertToParamMap(idParam === null ? {} : { id: idParam })
          }
        }
      }
    ]
  }).compileComponents();

  const router = TestBed.inject(Router);
  spyOn(router, 'navigate');

  const fixture = TestBed.createComponent(UsuarioFormComponent);
  fixture.detectChanges();

  return { fixture, component: fixture.componentInstance, serviceSpy, router, profissionalSpy };
}

describe('UsuarioFormComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('should create in new mode when no id param is present', async () => {
    const { fixture, component } = await setup(null);

    expect(component).toBeTruthy();
    expect(component.isEdit).toBeFalse();
    expect(component.parametroInvalido).toBeFalse();
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent)
      .toContain('Novo Usuário');
  });

  it('should initialize form controls and load role options', async () => {
    const { component, serviceSpy } = await setup(null);

    ['name', 'email', 'password', 'roles'].forEach(ctrl => {
      expect(component.form.contains(ctrl)).toBeTrue();
    });
    expect(serviceSpy.listarRoles).toHaveBeenCalled();
    expect(component.roles).toEqual(ROLE_OPTIONS);
  });

  it('should keep local role options when role loading fails', async () => {
    const serviceSpy = jasmine.createSpyObj<UsuarioAdminService>(
      'UsuarioAdminService',
      ['buscar', 'cadastrar', 'atualizar', 'listarRoles']
    );
    serviceSpy.listarRoles.and.returnValue(throwError(() => new Error('fail')));
    serviceSpy.buscar.and.returnValue(of(mockUsuario));
    serviceSpy.cadastrar.and.returnValue(of(mockUsuario));
    serviceSpy.atualizar.and.returnValue(of(mockUsuario));

    const { component } = await setup(null, serviceSpy);

    expect(component.roles).toEqual(ROLE_OPTIONS);
  });

  it('should fall back to ROLE_OPTIONS when listarRoles returns an empty array', async () => {
    const serviceSpy = jasmine.createSpyObj<UsuarioAdminService>(
      'UsuarioAdminService',
      ['buscar', 'cadastrar', 'atualizar', 'listarRoles']
    );
    serviceSpy.listarRoles.and.returnValue(of([]));
    serviceSpy.buscar.and.returnValue(of(mockUsuario));
    serviceSpy.cadastrar.and.returnValue(of(mockUsuario));
    serviceSpy.atualizar.and.returnValue(of(mockUsuario));

    const { component } = await setup(null, serviceSpy);

    expect(component.roles).toEqual(ROLE_OPTIONS);
  });

  it('should not call listarRoles when route id is invalid', async () => {
    const { serviceSpy } = await setup('abc');

    expect(serviceSpy.listarRoles).not.toHaveBeenCalled();
  });

  it('should call cadastrar and navigate on valid submit', async () => {
    const { component, serviceSpy, router } = await setup(null);
    component.form.patchValue({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(serviceSpy.cadastrar).toHaveBeenCalledWith({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });
    expect(router.navigate).toHaveBeenCalledWith(['/admin/usuarios']);
  });

  it('should preserve whitespace in password instead of trimming it', async () => {
    const { component, serviceSpy } = await setup(null);
    component.form.patchValue({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha 12 ',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(serviceSpy.cadastrar).toHaveBeenCalledWith(jasmine.objectContaining({
      password: 'senha 12 '
    }));
  });

  it('should not call service when creating with invalid form', async () => {
    const { component, serviceSpy } = await setup(null);

    component.salvar();

    expect(serviceSpy.cadastrar).not.toHaveBeenCalled();
    expect(component.form.touched).toBeTrue();
  });

  it('should block submit when email is invalid', async () => {
    const { component, serviceSpy } = await setup(null);
    component.form.patchValue({
      name: 'João Usuário',
      email: 'nao-eh-email',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(component.form.get('email')?.errors?.['email']).toBeTruthy();
    expect(serviceSpy.cadastrar).not.toHaveBeenCalled();
  });

  it('should block submit when name is shorter than minlength', async () => {
    const { component, serviceSpy } = await setup(null);
    component.form.patchValue({
      name: 'Jo',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(component.form.get('name')?.errors?.['minlength']).toBeTruthy();
    expect(serviceSpy.cadastrar).not.toHaveBeenCalled();
  });

  it('should not call cadastrar twice on rapid double-submit', async () => {
    const { component, serviceSpy } = await setup(null);
    const cadastrarSubject = new Subject<UsuarioAdminResponseDTO>();
    serviceSpy.cadastrar.and.returnValue(cadastrarSubject.asObservable());
    component.form.patchValue({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();
    component.salvar();

    expect(serviceSpy.cadastrar).toHaveBeenCalledTimes(1);
    cadastrarSubject.complete();
  });

  it('should set erro on cadastrar failure', async () => {
    const { component, serviceSpy } = await setup(null);
    serviceSpy.cadastrar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    component.form.patchValue({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(component.erro).toBe('Erro ao salvar usuário.');
    expect(component.salvando).toBeFalse();
  });

  it('should map 409 conflict to a duplicate-email message', async () => {
    const { component, serviceSpy } = await setup(null);
    serviceSpy.cadastrar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 409 })));
    component.form.patchValue({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(component.erro).toBe('Já existe um usuário com este e-mail.');
  });

  it('should map 400 bad request using backend message when available', async () => {
    const { component, serviceSpy } = await setup(null);
    serviceSpy.cadastrar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 400,
      error: { message: 'Senha fraca.' }
    })));
    component.form.patchValue({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(component.erro).toBe('Senha fraca.');
  });

  it('should accumulate roles toggled by checkbox and send them in API order', async () => {
    const { fixture, component, serviceSpy } = await setup(null);
    component.form.patchValue({ name: 'Fisio Financeiro', email: 'fisio@carlessopilates.com', password: 'senha1234' });

    const checkbox = (valor: string) =>
      (fixture.nativeElement as HTMLElement).querySelector(`input[name="role-${valor}"]`) as HTMLInputElement;
    // Clicados fora de ordem: o payload segue a ordem das opções, não a do clique.
    checkbox('FINANCEIRO').click();
    checkbox('PROFISSIONAL').click();
    fixture.detectChanges();

    expect(checkbox('FINANCEIRO').checked).toBeTrue();
    expect(checkbox('PROFISSIONAL').checked).toBeTrue();

    component.salvar();

    expect(serviceSpy.cadastrar).toHaveBeenCalledWith(jasmine.objectContaining({
      roles: ['PROFISSIONAL', 'FINANCEIRO']
    }));
  });

  it('should require at least one role and show the error after unchecking the last one', async () => {
    const { fixture, component, serviceSpy } = await setup(null);
    component.form.patchValue({ name: 'Sem Papel', email: 'sem@carlessopilates.com', password: 'senha1234' });

    component.togglePapel('RECEPCAO');
    component.togglePapel('RECEPCAO');
    fixture.detectChanges();
    component.salvar();
    fixture.detectChanges();

    expect(serviceSpy.cadastrar).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelector('#roles-errors')?.textContent)
      .toContain('Selecione ao menos um papel.');
  });

  it('should focus the first role checkbox when roles are the only invalid field', async () => {
    const { fixture, component } = await setup(null);
    document.body.appendChild(fixture.nativeElement);

    try {
      component.form.patchValue({ name: 'Sem Papel', email: 'sem@carlessopilates.com', password: 'senha1234' });
      fixture.detectChanges();
      component.salvar();
      fixture.detectChanges();

      expect((document.activeElement as HTMLInputElement | null)?.name).toBe('role-ADMIN');
      expect(document.activeElement?.getAttribute('aria-invalid')).toBe('true');
    } finally {
      document.body.removeChild(fixture.nativeElement);
    }
  });

  it('should style the roles legend like the other field labels and keep the options in normal case', async () => {
    const { fixture } = await setup(null);
    document.body.appendChild(fixture.nativeElement);

    try {
      const host = fixture.nativeElement as HTMLElement;
      const legenda = getComputedStyle(host.querySelector('.papeis legend') as HTMLElement);
      const rotuloCampo = getComputedStyle(host.querySelector('label[for="name"]') as HTMLElement);
      const opcao = getComputedStyle(host.querySelector('.papel-checkbox') as HTMLElement);

      expect(legenda.textTransform).toBe(rotuloCampo.textTransform);
      expect(legenda.fontSize).toBe(rotuloCampo.fontSize);
      expect(opcao.textTransform).toBe('none');
    } finally {
      document.body.removeChild(fixture.nativeElement);
    }
  });

  it('should check every role of the user in edit mode and send the whole set on update', async () => {
    const serviceSpy = jasmine.createSpyObj<UsuarioAdminService>(
      'UsuarioAdminService',
      ['buscar', 'cadastrar', 'atualizar', 'listarRoles']
    );
    serviceSpy.listarRoles.and.returnValue(of(ROLE_OPTIONS));
    serviceSpy.buscar.and.returnValue(of({ ...mockUsuario, roles: ['RECEPCAO', 'FINANCEIRO'] }));
    serviceSpy.atualizar.and.returnValue(of(mockUsuario));

    const { fixture, component } = await setup('42', serviceSpy);
    const marcados = Array.from((fixture.nativeElement as HTMLElement)
      .querySelectorAll<HTMLInputElement>('.papel-checkbox input:checked')).map(input => input.name);
    expect(marcados).toEqual(['role-RECEPCAO', 'role-FINANCEIRO']);

    component.togglePapel('FINANCEIRO');
    component.salvar();

    expect(serviceSpy.atualizar).toHaveBeenCalledWith(42, jasmine.objectContaining({ roles: ['RECEPCAO'] }));
  });

  it('should show the API detail on 422 (role rules)', async () => {
    const serviceSpy = jasmine.createSpyObj<UsuarioAdminService>(
      'UsuarioAdminService',
      ['buscar', 'cadastrar', 'atualizar', 'listarRoles']
    );
    serviceSpy.listarRoles.and.returnValue(of(ROLE_OPTIONS));
    serviceSpy.buscar.and.returnValue(of(mockUsuario));
    serviceSpy.atualizar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 422,
      error: { detail: 'Não é possível rebaixar o último administrador ativo' }
    })));

    const { component } = await setup('42', serviceSpy);
    component.togglePapel('ADMIN');
    component.togglePapel('RECEPCAO');
    component.salvar();

    expect(component.erro).toBe('Não é possível rebaixar o último administrador ativo');
  });

  it('should switch to edit mode and load user data when a valid id param is present', async () => {
    const { fixture, component, serviceSpy } = await setup('42');

    expect(component.isEdit).toBeTrue();
    expect(component.usuarioId).toBe(42);
    expect(component.parametroInvalido).toBeFalse();
    expect(serviceSpy.buscar).toHaveBeenCalledWith(42);
    expect(component.form.get('name')?.value).toBe('Maria Admin');
    expect(component.form.get('email')?.value).toBe('maria@carlessopilates.com');
    expect(component.form.get('roles')?.value).toEqual(['ADMIN']);
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent)
      .toContain('Editar Usuário');
  });

  it('should keep password optional in edit mode', async () => {
    const { component } = await setup('42');

    component.form.patchValue({ password: '' });

    expect(component.form.get('password')?.valid).toBeTrue();
  });

  it('should still enforce password minlength in edit mode when filled', async () => {
    const { component } = await setup('42');

    component.form.patchValue({ password: '123' });

    expect(component.form.get('password')?.errors?.['minlength']).toBeTruthy();
  });

  it('should call atualizar without password when edit password is blank', async () => {
    const { component, serviceSpy, router } = await setup('42');

    component.salvar();

    expect(serviceSpy.atualizar).toHaveBeenCalledWith(42, {
      name: 'Maria Admin',
      email: 'maria@carlessopilates.com',
      roles: ['ADMIN'],
      version: 0
    });
    expect(router.navigate).toHaveBeenCalledWith(['/admin/usuarios']);
  });

  it('should call atualizar with password when edit password is provided', async () => {
    const { component, serviceSpy } = await setup('42');
    component.form.patchValue({ password: 'novaSenha123' });

    component.salvar();

    expect(serviceSpy.atualizar).toHaveBeenCalledWith(42, jasmine.objectContaining({
      password: 'novaSenha123'
    }));
  });

  it('should not confuse the concurrent-modification 409 with a duplicated e-mail', async () => {
    const { component, serviceSpy } = await setup('42');
    serviceSpy.atualizar.and.returnValue(throwError(() => new HttpErrorResponse({
      status: 409,
      error: { type: 'https://carlessopilates.com.br/problemas/concurrent-modification' }
    })));

    component.salvar();

    expect(component.erro).toBe(MENSAGEM_CONFLITO_CONCORRENCIA);
  });

  it('should set erro on atualizar failure', async () => {
    const { component, serviceSpy } = await setup('42');
    serviceSpy.atualizar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    component.salvar();

    expect(component.erro).toBe('Erro ao salvar usuário.');
    expect(component.salvando).toBeFalse();
  });

  it('should set erro when buscar fails', async () => {
    const serviceSpy = jasmine.createSpyObj<UsuarioAdminService>(
      'UsuarioAdminService',
      ['buscar', 'cadastrar', 'atualizar', 'listarRoles']
    );
    serviceSpy.listarRoles.and.returnValue(of(ROLE_OPTIONS));
    serviceSpy.buscar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    serviceSpy.cadastrar.and.returnValue(of(mockUsuario));
    serviceSpy.atualizar.and.returnValue(of(mockUsuario));

    const { component } = await setup('42', serviceSpy);

    expect(component.erro).toBe('Erro ao carregar usuário.');
    expect(component.loading).toBeFalse();
  });

  it('should map 404 on buscar to a not-found message', async () => {
    const serviceSpy = jasmine.createSpyObj<UsuarioAdminService>(
      'UsuarioAdminService',
      ['buscar', 'cadastrar', 'atualizar', 'listarRoles']
    );
    serviceSpy.listarRoles.and.returnValue(of(ROLE_OPTIONS));
    serviceSpy.buscar.and.returnValue(throwError(() => new HttpErrorResponse({ status: 404 })));
    serviceSpy.cadastrar.and.returnValue(of(mockUsuario));
    serviceSpy.atualizar.and.returnValue(of(mockUsuario));

    const { component } = await setup('42', serviceSpy);

    expect(component.erro).toBe('Usuário não encontrado.');
  });

  it('should flag invalid id parameters and show error message', async () => {
    const { fixture, component, serviceSpy } = await setup('abc');

    expect(component.parametroInvalido).toBeTrue();
    expect(component.isEdit).toBeFalse();
    expect(serviceSpy.buscar).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelector('.alert-danger')?.textContent)
      .toContain('Identificador inválido.');
    expect((fixture.nativeElement as HTMLElement).querySelector('form')).toBeNull();
  });

  it('should not call cadastrar when saving with invalid route param', async () => {
    const { component, serviceSpy } = await setup('abc');
    component.form.patchValue({
      name: 'João Usuário',
      email: 'joao@carlessopilates.com',
      password: 'senha1234',
      roles: ['RECEPCAO']
    });

    component.salvar();

    expect(component.erro).toBe('Identificador inválido.');
    expect(serviceSpy.cadastrar).not.toHaveBeenCalled();
    expect(serviceSpy.atualizar).not.toHaveBeenCalled();
  });

  it('should render link back to user list', async () => {
    const { fixture } = await setup(null);

    const link = (fixture.nativeElement as HTMLElement).querySelector('a[href="/admin/usuarios"]');
    expect(link).toBeTruthy();
  });

  const invalidIds = ['0', '-1', '1.5', '9007199254740992'];
  for (const id of invalidIds) {
    it(`should flag '${id}' as an invalid id`, async () => {
      const { component } = await setup(id);

      expect(component.parametroInvalido).toBeTrue();
      expect(component.isEdit).toBeFalse();
    });
  }

  describe('profissional vinculado (issue #312)', () => {
    const profissional: UsuarioAdminResponseDTO = {
      ...mockUsuario, id: 5, name: 'Camila', email: 'camila@carlessopilates.com', roles: ['PROFISSIONAL'],
      profissionalId: 1, profissionalNome: 'Camila Neres'
    };

    function servicoCom(usuario: UsuarioAdminResponseDTO): jasmine.SpyObj<UsuarioAdminService> {
      const spy = jasmine.createSpyObj<UsuarioAdminService>(
        'UsuarioAdminService',
        ['buscar', 'cadastrar', 'atualizar', 'listarRoles', 'definirProfissional']
      );
      spy.listarRoles.and.returnValue(of(ROLE_OPTIONS));
      spy.buscar.and.returnValue(of(usuario));
      spy.cadastrar.and.returnValue(of(usuario));
      spy.atualizar.and.returnValue(of(usuario));
      spy.definirProfissional.and.returnValue(of({ ...usuario, profissionalId: null, profissionalNome: null }));
      return spy;
    }

    function campoProfissional(fixture: { nativeElement: HTMLElement }): HTMLSelectElement | null {
      return fixture.nativeElement.querySelector('select#profissionalId');
    }

    it('should list only active professionals and show the field only with the PROFISSIONAL role', async () => {
      const { fixture, component, profissionalSpy } = await setup(null);

      expect(profissionalSpy.listar).toHaveBeenCalledWith(0, 200, { ativo: true });
      expect(campoProfissional(fixture)).toBeNull();

      component.togglePapel('PROFISSIONAL');
      fixture.detectChanges();

      const opcoes = Array.from(campoProfissional(fixture)!.options).map(o => o.textContent?.trim());
      expect(opcoes).toEqual(['Nenhum', 'Camila Neres', 'Claudia Perea']);
    });

    it('should send profissionalId when creating a PROFISSIONAL user', async () => {
      const { component, serviceSpy } = await setup(null);
      component.form.patchValue({ name: 'Camila', email: 'camila@carlessopilates.com', password: 'senha1234' });
      component.togglePapel('PROFISSIONAL');
      component.form.get('profissionalId')!.setValue(1);

      component.salvar();

      expect(serviceSpy.cadastrar).toHaveBeenCalledWith(jasmine.objectContaining({
        roles: ['PROFISSIONAL'], profissionalId: 1
      }));
    });

    it('should clear the link when the PROFISSIONAL role is unchecked', async () => {
      const { component, serviceSpy } = await setup(null);
      component.form.patchValue({ name: 'Ana', email: 'ana@carlessopilates.com', password: 'senha1234' });
      component.togglePapel('PROFISSIONAL');
      component.form.get('profissionalId')!.setValue(1);
      component.togglePapel('RECEPCAO');
      component.togglePapel('PROFISSIONAL');

      component.salvar();

      expect(component.form.get('profissionalId')!.value).toBeNull();
      expect(serviceSpy.cadastrar.calls.mostRecent().args[0].profissionalId).toBeUndefined();
    });

    it('should load the current link when editing and not resend it unchanged', async () => {
      const serviceSpy = servicoCom(profissional);
      const { component } = await setup('5', serviceSpy);

      expect(component.form.get('profissionalId')!.value).toBe(1);
      component.salvar();

      expect(serviceSpy.atualizar.calls.mostRecent().args[1].profissionalId).toBeUndefined();
      expect(serviceSpy.definirProfissional).not.toHaveBeenCalled();
    });

    it('should send the new professional in the PUT when the link changes', async () => {
      const serviceSpy = servicoCom(profissional);
      const { component } = await setup('5', serviceSpy);

      component.form.get('profissionalId')!.setValue(2);
      component.salvar();

      expect(serviceSpy.atualizar.calls.mostRecent().args[1].profissionalId).toBe(2);
      expect(serviceSpy.definirProfissional).not.toHaveBeenCalled();
    });

    it('should remove the link with the PATCH after the PUT when "Nenhum" is chosen', async () => {
      const serviceSpy = servicoCom(profissional);
      const { component, router } = await setup('5', serviceSpy);

      component.form.get('profissionalId')!.setValue(null);
      component.salvar();

      expect(serviceSpy.atualizar).toHaveBeenCalled();
      expect(serviceSpy.definirProfissional).toHaveBeenCalledWith(5, null);
      expect(router.navigate).toHaveBeenCalledWith(['/admin/usuarios']);
    });

    it('should keep an inactive linked professional as an option', async () => {
      const serviceSpy = servicoCom({ ...profissional, profissionalId: 9, profissionalNome: 'Paula Antiga' });
      const { fixture } = await setup('5', serviceSpy);
      fixture.detectChanges();

      const opcoes = Array.from(campoProfissional(fixture)!.options).map(o => o.textContent?.trim());
      expect(opcoes).toContain('Paula Antiga (inativo)');
    });

    it('should explain a 409 for a professional already linked to another user', async () => {
      const serviceSpy = servicoCom(profissional);
      serviceSpy.atualizar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409, error: { detail: 'Profissional já vinculado a outro usuário: 2' }
      })));
      const { component } = await setup('5', serviceSpy);

      component.form.get('profissionalId')!.setValue(2);
      component.salvar();

      expect(component.erro).toBe('Este profissional já está vinculado a outro usuário.');
    });

    it('should keep the e-mail message for the other 409', async () => {
      const serviceSpy = servicoCom(profissional);
      serviceSpy.atualizar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 409, error: { detail: 'E-mail já cadastrado' }
      })));
      const { component } = await setup('5', serviceSpy);

      component.salvar();

      expect(component.erro).toBe('Já existe um usuário com este e-mail.');
    });

    it('should show the API detail for a 422 of the link', async () => {
      const serviceSpy = servicoCom(profissional);
      serviceSpy.atualizar.and.returnValue(throwError(() => new HttpErrorResponse({
        status: 422, error: { detail: 'Profissional inativo não pode ser vinculado a um usuário: 2' }
      })));
      const { component } = await setup('5', serviceSpy);

      component.form.get('profissionalId')!.setValue(2);
      component.salvar();

      expect(component.erro).toBe('Profissional inativo não pode ser vinculado a um usuário: 2');
    });
  });
});
