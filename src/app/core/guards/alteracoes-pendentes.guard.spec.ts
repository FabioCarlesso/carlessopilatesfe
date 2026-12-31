import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { alteracoesPendentesGuard } from './alteracoes-pendentes.guard';

describe('alteracoesPendentesGuard', () => {
  function executar(autenticado: boolean, podeSair: boolean): unknown {
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { isAuthenticated: () => autenticado } }]
    });
    const rota = {} as ActivatedRouteSnapshot;
    const estado = {} as RouterStateSnapshot;
    return TestBed.runInInjectionContext(() =>
      alteracoesPendentesGuard({ podeSair: () => podeSair }, rota, estado, estado));
  }

  it('should ask the screen', () => expect(executar(true, false)).toBeFalse());
  it('should let go when the screen has nothing pending', () => expect(executar(true, true)).toBeTrue());
  it('should not hold the way to login after the session ends', () => expect(executar(false, false)).toBeTrue());
});
