import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from '../services/auth.service';

/** Tela que pode ter alterações não salvas e sabe perguntar antes de perdê-las. */
export interface ComAlteracoesPendentes {
  podeSair(): boolean | Observable<boolean>;
}

/** Com a sessão encerrada não há como salvar: a ida para o login não é barrada. */
export const alteracoesPendentesGuard: CanDeactivateFn<ComAlteracoesPendentes> = componente =>
  !inject(AuthService).isAuthenticated() || componente.podeSair();
