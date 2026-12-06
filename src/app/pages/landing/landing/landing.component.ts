import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LandingComoFuncionaComponent } from '../landing-como-funciona/landing-como-funciona.component';
import { LandingFuncionalidadesComponent } from '../landing-funcionalidades/landing-funcionalidades.component';
import { LandingPrintsComponent } from '../landing-prints/landing-prints.component';
import { LandingTopoComponent } from '../landing-topo/landing-topo.component';

export interface NumeroLanding {
  valor: string;
  rotulo: string;
}

@Component({
  selector: 'app-landing',
  imports: [
    RouterLink,
    LandingTopoComponent,
    LandingComoFuncionaComponent,
    LandingFuncionalidadesComponent,
    LandingPrintsComponent
  ],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LandingComponent {
  readonly anoAtual = new Date().getFullYear();

  // Conferidos, não estimados: as linhas da tabela "Módulos implementados" e os
  // relatórios de `docs/funcionalidades.md`, e os quatro papéis de equipe de
  // `UserRole` (`PACIENTE` é reserva, ainda sem acesso). Ao entregar um módulo ou
  // relatório novo, reveja os números — a página é pública.
  readonly numeros: NumeroLanding[] = [
    { valor: '22', rotulo: 'módulos em produção' },
    { valor: '9', rotulo: 'relatórios' },
    { valor: '4', rotulo: 'perfis de acesso' }
  ];

}
