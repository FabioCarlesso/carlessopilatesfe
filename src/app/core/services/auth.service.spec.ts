import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { RouterTestingModule } from '@angular/router/testing';
import { Router } from '@angular/router';
import { PAPEIS } from '../models/auth';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;
  let router: Router;

  const loginResponse = {
    accessToken: 'token123',
    refreshToken: 'refresh123',
    tokenType: 'Bearer',
    user: {
      id: 1,
      name: 'Admin',
      email: 'admin@carlessopilates.com',
      roles: ['ADMIN'] as const,
      ativo: true
    }
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule, RouterTestingModule],
      providers: [AuthService]
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    localStorage.clear();
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it('should store token on successful login', () => {
    service.login({ email: 'admin@carlessopilates.com', password: 'senha1234' }).subscribe();

    const req = httpMock.expectOne('/api/auth/login');
    expect(req.request.method).toBe('POST');
    req.flush(loginResponse);

    expect(localStorage.getItem('accessToken')).toBe('token123');
    expect(localStorage.getItem('refreshToken')).toBe('refresh123');
  });

  it('refresh() should POST the stored refresh token and store the new pair', () => {
    localStorage.setItem('accessToken', 'old-access');
    localStorage.setItem('refreshToken', 'old-refresh');
    let accessToken: string | undefined;

    service.refresh().subscribe(res => accessToken = res.accessToken);

    const req = httpMock.expectOne('/api/auth/refresh');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ refreshToken: 'old-refresh' });
    req.flush({ ...loginResponse, accessToken: 'new-access', refreshToken: 'new-refresh' });

    expect(accessToken).toBe('new-access');
    expect(localStorage.getItem('accessToken')).toBe('new-access');
    expect(localStorage.getItem('refreshToken')).toBe('new-refresh');
  });

  it('refresh() should store the user returned by the API so new roles show without a new login', () => {
    localStorage.setItem('refreshToken', 'old-refresh');
    localStorage.setItem('currentUser', JSON.stringify({ ...loginResponse.user, roles: ['RECEPCAO'] }));

    service.refresh().subscribe();
    httpMock.expectOne('/api/auth/refresh').flush({
      ...loginResponse,
      accessToken: 'new-access',
      refreshToken: 'new-refresh',
      user: { ...loginResponse.user, roles: ['RECEPCAO', 'FINANCEIRO'] }
    });

    expect(service.getCurrentUserRoles()).toEqual(['RECEPCAO', 'FINANCEIRO']);
  });

  it('refresh() should share a single request among concurrent callers', () => {
    localStorage.setItem('refreshToken', 'old-refresh');
    const tokens: string[] = [];

    service.refresh().subscribe(res => tokens.push(res.accessToken));
    service.refresh().subscribe(res => tokens.push(res.accessToken));
    service.refresh().subscribe(res => tokens.push(res.accessToken));

    httpMock.expectOne('/api/auth/refresh')
      .flush({ ...loginResponse, accessToken: 'new-access', refreshToken: 'new-refresh' });

    expect(tokens).toEqual(['new-access', 'new-access', 'new-access']);
  });

  it('refresh() should start a new request once the previous one finished', () => {
    localStorage.setItem('refreshToken', 'r1');

    service.refresh().subscribe();
    httpMock.expectOne('/api/auth/refresh')
      .flush({ ...loginResponse, accessToken: 'a2', refreshToken: 'r2' });

    service.refresh().subscribe();
    const req = httpMock.expectOne('/api/auth/refresh');
    expect(req.request.body).toEqual({ refreshToken: 'r2' });
    req.flush({ ...loginResponse, accessToken: 'a3', refreshToken: 'r3' });
  });

  it('refresh() should allow a new attempt after a failed refresh', () => {
    localStorage.setItem('refreshToken', 'r1');

    service.refresh().subscribe({ error: () => undefined });
    httpMock.expectOne('/api/auth/refresh').flush(null, { status: 503, statusText: 'Unavailable' });

    service.refresh().subscribe();
    httpMock.expectOne('/api/auth/refresh')
      .flush({ ...loginResponse, accessToken: 'a2', refreshToken: 'r2' });
    expect(localStorage.getItem('refreshToken')).toBe('r2');
  });

  it('refresh() should not restore the session when logout happens while it is in flight', () => {
    localStorage.setItem('accessToken', 'old-access');
    localStorage.setItem('refreshToken', 'old-refresh');
    spyOn(router, 'navigate');

    service.refresh().subscribe();
    const refresh = httpMock.expectOne('/api/auth/refresh');

    service.logout();
    httpMock.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    refresh.flush({ ...loginResponse, accessToken: 'new-access', refreshToken: 'new-refresh' });

    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
  });

  it('refresh() should not overwrite a new login made while it is in flight', () => {
    localStorage.setItem('refreshToken', 'old-refresh');

    service.refresh().subscribe();
    const refresh = httpMock.expectOne('/api/auth/refresh');

    service.login({ email: 'admin@carlessopilates.com', password: 'senha1234' }).subscribe();
    httpMock.expectOne('/api/auth/login')
      .flush({ ...loginResponse, accessToken: 'login-access', refreshToken: 'login-refresh' });
    refresh.flush({ ...loginResponse, accessToken: 'new-access', refreshToken: 'new-refresh' });

    expect(localStorage.getItem('accessToken')).toBe('login-access');
    expect(localStorage.getItem('refreshToken')).toBe('login-refresh');
  });

  it('refresh() should fail without calling the API when no refresh token is stored', () => {
    let failed = false;

    service.refresh().subscribe({ error: () => failed = true });

    httpMock.expectNone('/api/auth/refresh');
    expect(failed).toBeTrue();
  });

  it('forgotPassword() should POST the email to the forgot-password endpoint', () => {
    service.forgotPassword('user@carlessopilates.com').subscribe();

    const req = httpMock.expectOne('/api/auth/forgot-password');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ email: 'user@carlessopilates.com' });
    req.flush(null);
  });

  it('resetPassword() should POST the token and passwords to the reset-password endpoint', () => {
    const dto = {
      token: 'reset-token',
      novaSenha: 'novaSenha123',
      confirmacaoNovaSenha: 'novaSenha123'
    };
    service.resetPassword(dto).subscribe();

    const req = httpMock.expectOne('/api/auth/reset-password');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(dto);
    req.flush(null);
  });

  it('should store user data on successful login', () => {
    service.login({ email: 'admin@carlessopilates.com', password: 'senha1234' }).subscribe();

    const req = httpMock.expectOne('/api/auth/login');
    req.flush(loginResponse);

    const stored = JSON.parse(localStorage.getItem('currentUser')!);
    expect(stored.id).toBe(1);
    expect(stored.name).toBe('Admin');
    expect(stored.email).toBe('admin@carlessopilates.com');
    expect(stored.roles).toEqual(['ADMIN']);
    expect(stored.ativo).toBeTrue();
  });

  it('should return token from localStorage', () => {
    localStorage.setItem('accessToken', 'abc');
    expect(service.getToken()).toBe('abc');
  });

  it('should return null when no token', () => {
    expect(service.getToken()).toBeNull();
  });

  it('isAuthenticated() should return true when token exists', () => {
    localStorage.setItem('accessToken', 'abc');
    expect(service.isAuthenticated()).toBeTrue();
  });

  it('isAuthenticated() should return false when no token', () => {
    expect(service.isAuthenticated()).toBeFalse();
  });

  it('logout() should remove token and user data and navigate to /login', () => {
    localStorage.setItem('accessToken', 'abc');
    localStorage.setItem('refreshToken', 'refresh-abc');
    localStorage.setItem('currentUser', JSON.stringify({ id: 1, name: 'Admin', email: 'admin@carlessopilates.com', roles: ['ADMIN'] }));
    const spy = spyOn(router, 'navigate');
    service.logout();
    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(localStorage.getItem('currentUser')).toBeNull();
    expect(spy).toHaveBeenCalledWith(['/login']);
    httpMock.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
  });

  it('logout() should POST the refresh token to /auth/logout', () => {
    localStorage.setItem('accessToken', 'abc');
    localStorage.setItem('refreshToken', 'refresh-abc');
    spyOn(router, 'navigate');

    service.logout();

    const req = httpMock.expectOne('/api/auth/logout');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ refreshToken: 'refresh-abc' });
    req.flush(null, { status: 204, statusText: 'No Content' });
  });

  it('logout() should leave even when /auth/logout fails', () => {
    localStorage.setItem('accessToken', 'abc');
    localStorage.setItem('refreshToken', 'refresh-abc');
    const spy = spyOn(router, 'navigate');

    service.logout();
    httpMock.expectOne('/api/auth/logout').flush(null, { status: 500, statusText: 'Server Error' });

    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(spy).toHaveBeenCalledWith(['/login']);
  });

  it('logout() should not call /auth/logout when there is no refresh token', () => {
    localStorage.setItem('accessToken', 'abc');
    spyOn(router, 'navigate');

    service.logout();

    httpMock.expectNone('/api/auth/logout');
  });

  it('clearSession() should remove token and user data without navigation', () => {
    localStorage.setItem('accessToken', 'abc');
    localStorage.setItem('currentUser', JSON.stringify({ id: 1, name: 'Admin', email: 'admin@carlessopilates.com', roles: ['ADMIN'] }));
    const spy = spyOn(router, 'navigate');

    localStorage.setItem('refreshToken', 'refresh-abc');

    service.clearSession();

    expect(localStorage.getItem('accessToken')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(localStorage.getItem('currentUser')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('getCurrentUser() should return parsed user from localStorage', () => {
    localStorage.setItem('currentUser', JSON.stringify({ id: 1, name: 'Admin', email: 'admin@carlessopilates.com', roles: ['ADMIN'] }));
    const user = service.getCurrentUser();
    expect(user).not.toBeNull();
    expect(user!.id).toBe(1);
    expect(user!.name).toBe('Admin');
    expect(user!.email).toBe('admin@carlessopilates.com');
    expect(user!.roles).toEqual(['ADMIN']);
  });

  it('getCurrentUser() should return null when no user stored', () => {
    expect(service.getCurrentUser()).toBeNull();
  });

  it('getCurrentUser() should return null when stored value is invalid JSON', () => {
    localStorage.setItem('currentUser', 'invalid-json');
    expect(service.getCurrentUser()).toBeNull();
  });

  it('getCurrentUser() should return null when stored value has invalid shape', () => {
    localStorage.setItem('currentUser', JSON.stringify({ roles: ['ADMIN'] }));
    expect(service.getCurrentUser()).toBeNull();

    localStorage.setItem('currentUser', JSON.stringify([]));
    expect(service.getCurrentUser()).toBeNull();
  });

  it('getCurrentUserRoles() should return every role of the current user', () => {
    localStorage.setItem('currentUser', JSON.stringify({
      id: 1, name: 'Fisio', email: 'fisio@carlessopilates.com', roles: ['PROFISSIONAL', 'FINANCEIRO']
    }));
    expect(service.getCurrentUserRoles()).toEqual(['PROFISSIONAL', 'FINANCEIRO']);
  });

  it('getCurrentUserRoles() should return an empty list when no valid user is stored', () => {
    expect(service.getCurrentUserRoles()).toEqual([]);
  });

  it('getCurrentUser() should discard a session stored before the roles list (single role field)', () => {
    localStorage.setItem('currentUser', JSON.stringify({ id: 1, name: 'Admin', email: 'admin@carlessopilates.com', role: 'ADMIN' }));
    expect(service.getCurrentUser()).toBeNull();
  });

  it('getCurrentUser() should reject an empty or unknown roles list', () => {
    localStorage.setItem('currentUser', JSON.stringify({ id: 1, name: 'A', email: 'a@carlessopilates.com', roles: [] }));
    expect(service.getCurrentUser()).toBeNull();

    localStorage.setItem('currentUser', JSON.stringify({ id: 1, name: 'A', email: 'a@carlessopilates.com', roles: ['USER'] }));
    expect(service.getCurrentUser()).toBeNull();
  });

  it('isAdmin() should return true only for ADMIN users', () => {
    localStorage.setItem('currentUser', JSON.stringify({ id: 1, name: 'Admin', email: 'admin@carlessopilates.com', roles: ['ADMIN'] }));
    expect(service.isAdmin()).toBeTrue();

    localStorage.setItem('currentUser', JSON.stringify({ id: 2, name: 'User', email: 'user@carlessopilates.com', roles: ['RECEPCAO'] }));
    expect(service.isAdmin()).toBeFalse();
  });

  it('hasRole() should check membership in the roles list', () => {
    localStorage.setItem('currentUser', JSON.stringify({
      id: 2, name: 'User', email: 'user@carlessopilates.com', roles: ['RECEPCAO', 'FINANCEIRO']
    }));
    expect(service.hasRole('RECEPCAO')).toBeTrue();
    expect(service.hasRole('FINANCEIRO')).toBeTrue();
    expect(service.hasRole('ADMIN')).toBeFalse();
  });

  it('hasAnyRole() should be true when any accumulated role belongs to the area', () => {
    localStorage.setItem('currentUser', JSON.stringify({
      id: 2, name: 'User', email: 'user@carlessopilates.com', roles: ['RECEPCAO', 'FINANCEIRO']
    }));
    expect(service.hasAnyRole(PAPEIS.agenda)).toBeTrue();
    expect(service.hasAnyRole(PAPEIS.fiscal)).toBeTrue();
    expect(service.hasAnyRole(PAPEIS.clinica)).toBeFalse();
  });

  describe('página inicial por papel (issue #312)', () => {
    function logadoCom(roles: string[], profissionalId?: number | null): void {
      localStorage.setItem('currentUser', JSON.stringify({
        id: 5, name: 'User', email: 'user@carlessopilates.com', roles,
        ...(profissionalId !== undefined ? { profissionalId } : {})
      }));
    }

    it('should start a PROFISSIONAL-only user on the agenda', () => {
      logadoCom(['PROFISSIONAL']);
      expect(service.paginaInicial()).toBe('/agenda');
    });

    it('should keep the dashboard for an admin who also attends', () => {
      logadoCom(['ADMIN', 'PROFISSIONAL']);
      expect(service.paginaInicial()).toBe('/inicio');
    });

    it('should keep the dashboard for the other roles and without a session', () => {
      logadoCom(['RECEPCAO']);
      expect(service.paginaInicial()).toBe('/inicio');
      logadoCom(['PROFISSIONAL', 'FINANCEIRO']);
      expect(service.paginaInicial()).toBe('/agenda');
      localStorage.removeItem('currentUser');
      expect(service.paginaInicial()).toBe('/inicio');
    });

    it('should expose the linked professional, or null without link', () => {
      logadoCom(['PROFISSIONAL'], 7);
      expect(service.getProfissionalVinculadoId()).toBe(7);
      logadoCom(['PROFISSIONAL'], null);
      expect(service.getProfissionalVinculadoId()).toBeNull();
      // Sessão gravada antes do vínculo (#255) não traz o campo.
      logadoCom(['PROFISSIONAL']);
      expect(service.getProfissionalVinculadoId()).toBeNull();
    });
  });
});
