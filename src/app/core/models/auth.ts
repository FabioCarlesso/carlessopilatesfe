export interface LoginRequestDTO {
  email: string;
  password: string;
}

/**
 * Papéis de negócio da API (carlessopilatesapi#131). Um usuário acumula um ou
 * mais e acessa a soma das áreas deles. `PACIENTE` é reservado ao portal do
 * paciente: a API não o oferece em `GET /users/roles` nem aceita no cadastro.
 */
export type UserRole = 'ADMIN' | 'PROFISSIONAL' | 'RECEPCAO' | 'FINANCEIRO' | 'PACIENTE';

export const USER_ROLES: readonly UserRole[] = ['ADMIN', 'PROFISSIONAL', 'RECEPCAO', 'FINANCEIRO', 'PACIENTE'];

/**
 * Papéis que liberam cada área, espelhando o `SecurityConfig` da API. `ADMIN`
 * entra em todas. A proteção real é da API; aqui decide-se só o que a tela
 * mostra e quais rotas o `roleGuard` deixa abrir, para o usuário não cair num
 * `403` ao clicar.
 */
export const PAPEIS = {
  equipe: ['ADMIN', 'PROFISSIONAL', 'RECEPCAO', 'FINANCEIRO'],
  clinica: ['ADMIN', 'PROFISSIONAL'],
  agenda: ['ADMIN', 'PROFISSIONAL', 'RECEPCAO'],
  cobranca: ['ADMIN', 'RECEPCAO', 'FINANCEIRO'],
  // Confirmação e ausência da aula (carlessopilatesapi#275): o PROFISSIONAL só vê.
  confirmacao: ['ADMIN', 'RECEPCAO'],
  fiscal: ['ADMIN', 'FINANCEIRO'],
  // Relatório de pacientes (carlessopilatesapi#230): é da recepção, não do financeiro.
  relatorioPacientes: ['ADMIN', 'RECEPCAO'],
  // Frequência e faltas por paciente (carlessopilatesapi#233): acompanhamento da recepção.
  relatorioFrequencia: ['ADMIN', 'RECEPCAO'],
  // Quem abre o hub `/relatorios`: a união de `fiscal` e `relatorioPacientes`.
  relatorios: ['ADMIN', 'RECEPCAO', 'FINANCEIRO'],
  admin: ['ADMIN']
} as const satisfies Record<string, readonly UserRole[]>;

export interface AuthenticatedUser {
  id: number;
  name: string;
  email: string;
  /** Um ou mais papéis, na ordem do enum da API. */
  roles: UserRole[];
  ativo?: boolean;
  /**
   * Cadastro de profissional vinculado ao usuário `PROFISSIONAL`
   * (carlessopilatesapi#255); nulo sem vínculo. Sessões gravadas antes do
   * vínculo não trazem o campo, e valem como "sem vínculo".
   */
  profissionalId?: number | null;
  profissionalNome?: string | null;
}

/**
 * Página inicial de quem só atende (issue #312): `PROFISSIONAL` sem `ADMIN`
 * começa o dia pela agenda. Os demais, inclusive o admin que também atende,
 * continuam no dashboard.
 */
export function abreNaAgenda(roles: readonly UserRole[]): boolean {
  return roles.includes('PROFISSIONAL') && !roles.includes('ADMIN');
}

/** Rota da página inicial para os papéis do usuário logado. */
export function rotaInicial(roles: readonly UserRole[]): '/agenda' | '/inicio' {
  return abreNaAgenda(roles) ? '/agenda' : '/inicio';
}

export interface LoginResponseDTO {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  user: AuthenticatedUser;
}

/** Corpo de `POST /auth/refresh` e de `POST /auth/logout`. */
export interface RefreshTokenRequestDTO {
  refreshToken: string;
}

export interface AlterarSenhaRequestDTO {
  senhaAtual: string;
  novaSenha: string;
  confirmacaoNovaSenha: string;
}

export interface ForgotPasswordRequestDTO {
  email: string;
}

export interface ResetPasswordRequestDTO {
  token: string;
  novaSenha: string;
  confirmacaoNovaSenha: string;
}
