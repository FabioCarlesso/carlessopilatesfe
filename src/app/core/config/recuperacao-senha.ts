import { InjectionToken } from '@angular/core';

/**
 * Liga a recuperação de senha por e-mail ("Esqueci minha senha"). Está desligada
 * porque o envio de e-mail não está configurado em produção: a API responde `200`
 * e a mensagem nunca chega (issue #343). Ao configurar o envio, mude só este valor.
 */
export const RECUPERACAO_SENHA_POR_EMAIL = false;

/** A constante por injeção, para os testes cobrirem os dois valores. */
export const RECUPERACAO_SENHA_HABILITADA = new InjectionToken<boolean>('RECUPERACAO_SENHA_HABILITADA', {
  providedIn: 'root',
  factory: () => RECUPERACAO_SENHA_POR_EMAIL
});

/** Orientação exibida no lugar do fluxo por e-mail. */
export const ORIENTACAO_SENHA = 'Esqueceu a senha? Fale com a administração da clínica.';
