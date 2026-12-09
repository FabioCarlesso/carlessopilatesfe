import { ChangeDetectionStrategy, Component } from '@angular/core';

export interface PrintLanding {
  arquivo: string;
  /** Descrição do conteúdo da imagem para quem não a enxerga (WCAG 1.1.1). */
  alt: string;
  legenda: string;
  largura: number;
  altura: number;
  /** Ocupa a linha inteira da galeria, em vez de meia. */
  destaque?: boolean;
}

@Component({
  selector: 'app-landing-prints',
  imports: [],
  templateUrl: './landing-prints.component.html',
  styleUrl: './landing-prints.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LandingPrintsComponent {
  // Capturas de um ambiente com dados fictícios — a página é pública e o
  // sistema guarda prontuário de saúde. Nenhum print pode sair de base real
  // (issue #244). `largura`/`altura` são as dimensões do arquivo em
  // `public/landing/` e existem para reservar o espaço antes do download,
  // evitando o deslocamento de layout na rolagem.
  readonly prints: PrintLanding[] = [
    {
      arquivo: 'dashboard',
      alt: 'Dashboard do sistema com o quadro de recados da equipe e os totais de pacientes, profissionais, receita e aulas do mês.',
      legenda: 'Dashboard: os recados da equipe e os números do mês.',
      largura: 1366,
      altura: 1147,
      destaque: true
    },
    {
      arquivo: 'agenda',
      alt: 'Agenda na visão Recepção: horários nas linhas, dias nas colunas e uma cor para cada fisioterapeuta, com as vagas de cada turma e os recados ao lado.',
      legenda: 'Agenda, visão Recepção: a semana por horário, com a cor de cada fisio.',
      largura: 1520,
      altura: 1077,
      destaque: true
    },
    {
      arquivo: 'confirmacoes',
      alt: 'Confirmações do dia com aulas confirmadas e pendentes, um paciente que não vem e a lista de reposições pendentes.',
      legenda: 'Confirmações do dia: quem vem, quem não vem e o que falta repor.',
      largura: 1366,
      altura: 1230,
      destaque: true
    },
    {
      arquivo: 'pacientes',
      alt: 'Listagem de pacientes com filtros por nome, e-mail, CPF, telefone e situação, e paginação.',
      legenda: 'Pacientes: busca, filtros e acesso ao prontuário.',
      largura: 1366,
      altura: 1096
    },
    {
      arquivo: 'prontuario',
      alt: 'Ficha de um paciente na área clínica, com os atalhos para avaliação, anamnese, análise postural, plano de tratamento e evoluções, e a exportação do prontuário em PDF.',
      legenda: 'Prontuário: todo o histórico clínico do paciente.',
      largura: 1366,
      altura: 1392
    }
  ];

  caminho(print: PrintLanding): string {
    return `landing/${print.arquivo}.webp`;
  }
}
