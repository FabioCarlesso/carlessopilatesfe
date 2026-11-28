import { Injectable } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { TRATA_403_LOCALMENTE } from '../interceptors/forbidden.interceptor';
import { AlterarSenhaRequestDTO, AuthenticatedUser } from '../models/auth';
import {
  RoleOption,
  UsuarioAdminCreateRequestDTO,
  UsuarioAdminPage,
  UsuarioAdminResponseDTO,
  UsuarioAdminUpdateRequestDTO
} from '../models/usuario-admin';

@Injectable({
  providedIn: 'root'
})
export class UsuarioAdminService {
  private readonly apiUrl = '/api/users';

  constructor(private http: HttpClient) {}

  listar(page = 0, size = 10, sort = 'name'): Observable<UsuarioAdminPage> {
    const params = new HttpParams().set('page', page).set('size', size).set('sort', sort);
    return this.http.get<UsuarioAdminPage>(this.apiUrl, { params });
  }

  buscar(id: number): Observable<UsuarioAdminResponseDTO> {
    return this.http.get<UsuarioAdminResponseDTO>(`${this.apiUrl}/${id}`);
  }

  buscarPerfil(): Observable<AuthenticatedUser> {
    return this.http.get<AuthenticatedUser>(`${this.apiUrl}/me`);
  }

  cadastrar(dto: UsuarioAdminCreateRequestDTO): Observable<UsuarioAdminResponseDTO> {
    return this.http.post<UsuarioAdminResponseDTO>(this.apiUrl, dto);
  }

  atualizar(id: number, dto: UsuarioAdminUpdateRequestDTO): Observable<UsuarioAdminResponseDTO> {
    return this.http.put<UsuarioAdminResponseDTO>(`${this.apiUrl}/${id}`, dto);
  }

  /** Define (`profissionalId`) ou remove (`null`) o profissional vinculado ao usuário (#312). */
  definirProfissional(id: number, profissionalId: number | null): Observable<UsuarioAdminResponseDTO> {
    return this.http.patch<UsuarioAdminResponseDTO>(`${this.apiUrl}/${id}/profissional`, { profissionalId });
  }

  // Não há exclusão física de usuário: o `DELETE /users/{id}` da API é só um
  // alias deprecated de inativar. A tela usa os dois PATCH.
  ativar(id: number): Observable<void> {
    return this.http.patch<void>(`${this.apiUrl}/${id}/ativar`, {});
  }

  inativar(id: number): Observable<void> {
    return this.http.patch<void>(`${this.apiUrl}/${id}/inativar`, {});
  }

  listarRoles(): Observable<RoleOption[]> {
    return this.http.get<RoleOption[]>(`${this.apiUrl}/roles`);
  }

  // A tela de alteração de senha já exibe mensagem própria para 401/403.
  alterarSenha(dto: AlterarSenhaRequestDTO): Observable<void> {
    return this.http.put<void>(`${this.apiUrl}/me/senha`, dto, {
      context: new HttpContext().set(TRATA_403_LOCALMENTE, true)
    });
  }
}
