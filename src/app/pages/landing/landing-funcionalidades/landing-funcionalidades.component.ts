import { ChangeDetectionStrategy, Component } from '@angular/core';

export interface FuncionalidadeLanding {
  titulo: string;
  descricao: string;
}

@Component({
  selector: 'app-landing-funcionalidades',
  imports: [],
  templateUrl: './landing-funcionalidades.component.html',
  styleUrl: './landing-funcionalidades.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LandingFuncionalidadesComponent {
  // Espelha os módulos de `docs/funcionalidades.md`. Módulo novo documentado lá
  // que valha a apresentação entra aqui também.
  readonly funcionalidades: FuncionalidadeLanding[] = [
    {
      titulo: 'Agenda do estúdio',
      descricao:
        'Visões semanal, diária e Recepção, com a cor de cada fisio e as vagas por horário, bloqueio da agenda do fisio e impressão da semana ou do dia.'
    },
    {
      titulo: 'Recepção do dia',
      descricao:
        'Confirmação das aulas com atalho do WhatsApp, “Não vem” com direito a reposição, modalidade e observação da aula, e quadro de recados da equipe.'
    },
    {
      titulo: 'Prontuário completo',
      descricao:
        'Anamnese, avaliações com mapa de dor, planos de tratamento e reavaliações; atendimento da aula com evolução, ditado por voz e prontuário em PDF.'
    },
    {
      titulo: 'Simetrógrafo virtual',
      descricao:
        'Análise postural por vista, com grade, linha de prumo, marcação guiada, zoom e medidas calculadas a partir dos pontos marcados.'
    },
    {
      titulo: 'Planos, cobrança e inadimplência',
      descricao:
        'Aulas geradas a partir do pagamento, cobrança proporcional, reserva de horário, financeiro do paciente e inadimplência com contatos de cobrança.'
    },
    {
      titulo: 'Lista de espera',
      descricao:
        'Fila de interessados por dia da semana e faixa de horário, em ordem de chegada, com conversão direta em sessão quando abre vaga.'
    },
    {
      titulo: 'Relatórios e NFSE',
      descricao:
        'Pacientes, frequência e faltas, ocupação, indicadores, aulas sem evolução, pagamento de profissional, financeiro, recebimentos e NFSE, com exportações em PDF e XLSX.'
    },
    {
      titulo: 'Administração e acesso',
      descricao:
        'Usuários com papéis acumuláveis, controle de acesso rota a rota e bloqueios de agenda do estúdio e de cada fisio.'
    },
    {
      titulo: 'Busca global',
      descricao:
        'Pacientes por nome ou CPF e profissionais por nome, de qualquer tela, com “/” ou Ctrl/Cmd+K. Os atalhos “g” e “n” + letra navegam, e “?” lista todos.'
    }
  ];
}
