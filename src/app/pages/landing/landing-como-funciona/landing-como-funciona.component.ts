import { ChangeDetectionStrategy, Component } from '@angular/core';

export interface PassoLanding {
  titulo: string;
  descricao: string;
}

@Component({
  selector: 'app-landing-como-funciona',
  imports: [],
  templateUrl: './landing-como-funciona.component.html',
  styleUrl: './landing-como-funciona.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LandingComoFuncionaComponent {
  // O fluxo descrito aqui é o do produto de verdade: a cobrança, ao ser
  // lançada, é que dispara a geração das aulas no backend, e não um agendamento manual. Ao mudar esse
  // comportamento, o passo 3 precisa mudar junto.
  readonly passos: PassoLanding[] = [
    {
      titulo: 'Cadastre o paciente',
      descricao:
        'Dados pessoais, anamnese clínica e avaliação fisioterapêutica, incluindo a análise postural do simetrógrafo virtual.'
    },
    {
      titulo: 'Monte o plano e lance a cobrança',
      descricao:
        'Planos mensais, trimestrais ou anuais, com frequência semanal e os dias da semana escolhidos junto com o paciente.'
    },
    {
      titulo: 'As aulas aparecem na agenda',
      descricao:
        'Geradas automaticamente ao lançar a cobrança, nos dias do plano. A recepção confirma as aulas do dia e marca quem não vem.'
    },
    {
      titulo: 'Cada atendimento vira histórico',
      descricao:
        'O profissional realiza a aula e registra a evolução numa ação só, e tudo fica na linha do tempo, no prontuário e nos relatórios.'
    }
  ];
}
