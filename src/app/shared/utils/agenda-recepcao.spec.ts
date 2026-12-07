import { BloqueioAgendaResponseDTO } from '../../core/models/bloqueio-agenda';
import { CalendarioDia, CalendarioEvento, montarGrade } from './calendario';
import {
  COR_SEM_PROFISSIONAL,
  colunasDaRecepcao,
  corDaPaleta,
  corDoProfissional,
  diaInicialDaRecepcao,
  horariosDoDia,
  mapaDeCores,
  montarGradeRecepcao,
  nomesCurtosDosProfissionais,
  ocupacaoDasAulas,
  PALETA_PROFISSIONAIS,
  razaoDeContraste,
  ROTULO_SEM_PROFISSIONAL,
  rotuloOcupacao,
  rotuloTurma
} from './agenda-recepcao';

/** `--bg-elev` dos dois temas (`src/styles/_tokens.scss`). */
const BG_ELEV_CLARO = '#ffffff';
const BG_ELEV_ESCURO = '#182230';

let sequencia = 0;
function evento(dados: Partial<CalendarioEvento> & { dia: string }): CalendarioEvento {
  sequencia += 1;
  return {
    chave: `AULA-${sequencia}`,
    origem: 'AULA',
    id: sequencia,
    horario: '07:00',
    duracao: null,
    titulo: dados.paciente ?? 'Paciente',
    rotulo: 'Aula',
    status: 'AGENDADA',
    statusLabel: 'Agendada',
    feriado: false,
    reservada: false,
    tipo: null,
    profissional: 'Claudia',
    profissionalId: 1,
    pacienteId: sequencia,
    paciente: 'Paciente',
    descricao: 'Aula',
    link: [],
    ...dados
  };
}

/** Semana de 06/12/2026 (domingo) a 12/12/2026 (sábado). */
function semana(eventos: CalendarioEvento[]): CalendarioDia[] {
  return montarGrade('semanal', '2026-12-09', eventos, '2026-12-09').dias;
}

function bloqueio(dados: Partial<BloqueioAgendaResponseDTO> & { dataInicio: string }): BloqueioAgendaResponseDTO {
  return {
    id: 1,
    dataFim: dados.dataInicio,
    horaInicio: null,
    horaFim: null,
    diaInteiro: true,
    motivo: 'Feriado',
    dataCriacao: '2026-01-01T00:00:00',
    dataAtualizacao: null,
    ...dados
  };
}

const profissionais = [
  { id: 1, nome: 'Claudia' },
  { id: 2, nome: 'Camila' }
];

describe('agenda-recepcao', () => {
  describe('paleta', () => {
    it('keeps every color AA in both themes', () => {
      for (const cor of [...PALETA_PROFISSIONAIS, COR_SEM_PROFISSIONAL]) {
        for (const [tons, fundoDaTela] of [[cor.claro, BG_ELEV_CLARO], [cor.escuro, BG_ELEV_ESCURO]] as const) {
          expect(razaoDeContraste(tons.texto, tons.fundo)).withContext(`${cor.nome} texto`).toBeGreaterThanOrEqual(4.5);
          expect(razaoDeContraste(tons.destaque, fundoDaTela)).withContext(`${cor.nome} destaque/tela`).toBeGreaterThanOrEqual(3);
          expect(razaoDeContraste(tons.destaque, tons.fundo)).withContext(`${cor.nome} destaque/fundo`).toBeGreaterThanOrEqual(3);
        }
      }
    });

    it('computes the WCAG contrast ratio', () => {
      expect(razaoDeContraste('#000000', '#ffffff')).toBeCloseTo(21, 5);
      expect(razaoDeContraste('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    });

    it('starts with pink and blue, the colors of the spreadsheet', () => {
      expect(PALETA_PROFISSIONAIS[0].nome).toBe('rosa');
      expect(PALETA_PROFISSIONAIS[1].nome).toBe('azul');
    });

    it('assigns colors by id order, stable regardless of the input order', () => {
      const mapa = mapaDeCores([{ id: 9 }, { id: 2 }, { id: 5 }]);
      expect(mapa.get(2)).toBe(PALETA_PROFISSIONAIS[0]);
      expect(mapa.get(5)).toBe(PALETA_PROFISSIONAIS[1]);
      expect(mapa.get(9)).toBe(PALETA_PROFISSIONAIS[2]);
    });

    it('repeats the palette after the last color', () => {
      const muitos = Array.from({ length: PALETA_PROFISSIONAIS.length + 1 }, (_, i) => ({ id: i + 1 }));
      const mapa = mapaDeCores(muitos);
      expect(mapa.get(PALETA_PROFISSIONAIS.length + 1)).toBe(PALETA_PROFISSIONAIS[0]);
    });

    // Issue #337: o código é o que vai para a API (`#RRGGBB` em maiúsculas).
    it('gives every color a unique API code, the light highlight in uppercase', () => {
      const codigos = PALETA_PROFISSIONAIS.map(cor => cor.codigo);
      expect(new Set(codigos).size).toBe(codigos.length);
      for (const cor of PALETA_PROFISSIONAIS) {
        expect(cor.codigo).toMatch(/^#[0-9A-F]{6}$/);
        expect(cor.codigo).toBe(cor.claro.destaque.toUpperCase());
      }
    });

    it('finds a palette color by its code, ignoring case, and nothing outside the palette', () => {
      expect(corDaPaleta('#BE185D')).toBe(PALETA_PROFISSIONAIS[0]);
      expect(corDaPaleta('#1d4ed8')).toBe(PALETA_PROFISSIONAIS[1]);
      expect(corDaPaleta('#123456')).toBeNull();
      expect(corDaPaleta('')).toBeNull();
      expect(corDaPaleta(null)).toBeNull();
      expect(corDaPaleta(undefined)).toBeNull();
    });

    it('uses the color chosen in the registry over the automatic one', () => {
      const azul = PALETA_PROFISSIONAIS[1];
      const rosa = PALETA_PROFISSIONAIS[0];
      const mapa = mapaDeCores([
        { id: 1, cor: azul.codigo },
        { id: 2, cor: rosa.codigo }
      ]);
      expect(mapa.get(1)).toBe(azul);
      expect(mapa.get(2)).toBe(rosa);
    });

    it('keeps the automatic color for a professional without a color, skipping the chosen ones', () => {
      const mapa = mapaDeCores([
        { id: 1, cor: null },
        { id: 2, cor: PALETA_PROFISSIONAIS[0].codigo },
        { id: 3 }
      ]);
      expect(mapa.get(2)).toBe(PALETA_PROFISSIONAIS[0]);
      expect(mapa.get(1)).toBe(PALETA_PROFISSIONAIS[1]);
      expect(mapa.get(3)).toBe(PALETA_PROFISSIONAIS[2]);
    });

    it('treats a color outside the palette as no color', () => {
      const mapa = mapaDeCores([{ id: 1, cor: '#123456' }, { id: 2 }]);
      expect(mapa.get(1)).toBe(PALETA_PROFISSIONAIS[0]);
      expect(mapa.get(2)).toBe(PALETA_PROFISSIONAIS[1]);
    });

    it('repeats the whole palette for the automatic colors when every color is taken', () => {
      const todos = PALETA_PROFISSIONAIS.map((cor, i) => ({ id: i + 1, cor: cor.codigo }));
      const mapa = mapaDeCores([...todos, { id: 100 }]);
      expect(mapa.get(100)).toBe(PALETA_PROFISSIONAIS[0]);
    });

    it('falls back to a stable color for an unknown id and to gray without a professional', () => {
      const mapa = mapaDeCores([]);
      expect(corDoProfissional(10, mapa)).toBe(corDoProfissional(10, mapa));
      expect(corDoProfissional(null, mapa)).toBe(COR_SEM_PROFISSIONAL);
    });
  });

  describe('colunasDaRecepcao', () => {
    it('shows Monday to Saturday without Sunday when Sunday is empty', () => {
      const colunas = colunasDaRecepcao(semana([]));
      expect(colunas.map(c => c.dia)).toEqual([
        '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'
      ]);
    });

    it('shows Sunday, at the end, when it has an event', () => {
      const colunas = colunasDaRecepcao(semana([evento({ dia: '2026-12-06' })]));
      expect(colunas.length).toBe(7);
      expect(colunas[6].dia).toBe('2026-12-06');
    });
  });

  describe('montarGradeRecepcao', () => {
    it('groups by time with one sub-line per professional and the class in the same cell', () => {
      const dias = semana([
        evento({ dia: '2026-12-09', paciente: 'Marcinha', pacienteId: 11 }),
        evento({ dia: '2026-12-09', paciente: 'Jane', pacienteId: 12 }),
        evento({ dia: '2026-12-09', paciente: 'Raquel', pacienteId: 13, profissionalId: 2, profissional: 'Camila' }),
        evento({ dia: '2026-12-10', horario: '18:00', paciente: 'Vagner', pacienteId: 14 })
      ]);

      const grade = montarGradeRecepcao(dias, [], profissionais, 3);

      expect(grade.linhas.map(l => l.horario)).toEqual(['07:00', '18:00']);
      const sete = grade.linhas[0];
      expect(sete.subLinhas.map(s => s.profissional)).toEqual(['Claudia', 'Camila']);
      const quarta = sete.subLinhas[0].celulas[2];
      expect(quarta.dia).toBe('2026-12-09');
      expect(rotuloTurma(quarta)).toBe('Jane · Marcinha');
      expect(quarta.ocupacao).toBe(2);
      expect(quarta.vagas).toBe(1);
      expect(rotuloOcupacao(quarta)).toBe('2/3 · 1 vaga');
      expect(grade.legenda.map(l => l.profissional)).toEqual(['Claudia', 'Camila']);
      expect(grade.legenda[0].cor).toBe(PALETA_PROFISSIONAIS[0]);
      expect(grade.legenda[1].cor).toBe(PALETA_PROFISSIONAIS[1]);
    });

    // Issue #337: Claudia em rosa e Camila em azul, na sub-linha e na legenda.
    it('paints the sub-lines and the legend with the color chosen in the registry', () => {
      const [rosa, azul] = PALETA_PROFISSIONAIS;
      const dias = semana([
        evento({ dia: '2026-12-09', paciente: 'Marcinha', pacienteId: 11 }),
        evento({ dia: '2026-12-09', paciente: 'Raquel', pacienteId: 13, profissionalId: 2, profissional: 'Camila' })
      ]);

      const grade = montarGradeRecepcao(
        dias,
        [],
        [
          { id: 1, nome: 'Claudia', cor: azul.codigo },
          { id: 2, nome: 'Camila', cor: rosa.codigo }
        ],
        3
      );

      expect(grade.legenda.map(l => l.cor)).toEqual([azul, rosa]);
      expect(grade.linhas[0].subLinhas.map(s => s.cor)).toEqual([azul, rosa]);
    });

    it('counts only distinct patients of classes, not sessions', () => {
      const eventos = [
        evento({ dia: '2026-12-09', pacienteId: 1 }),
        evento({ dia: '2026-12-09', pacienteId: 1 }),
        evento({ dia: '2026-12-09', pacienteId: 2, origem: 'SESSAO', chave: 'SESSAO-x' })
      ];
      expect(ocupacaoDasAulas(eventos)).toBe(1);
    });

    // Issue #334: quem avisou que não vem libera a vaga, nos dois desfechos.
    it('does not count a "Não vem" class in the occupancy', () => {
      const dias = semana([
        evento({ dia: '2026-12-09', pacienteId: 1 }),
        evento({ dia: '2026-12-09', pacienteId: 2, confirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO' }),
        evento({ dia: '2026-12-09', pacienteId: 3, confirmacao: 'NAO_VEM', desfechoAusencia: 'REALIZADA', status: 'REALIZADA' }),
        evento({ dia: '2026-12-09', pacienteId: 4, confirmacao: 'CONFIRMADA' })
      ]);
      const celula = montarGradeRecepcao(dias, [], profissionais, 3).linhas[0].subLinhas[0].celulas[2];
      expect(celula.eventos.length).toBe(4);
      expect(celula.ocupacao).toBe(2);
      expect(rotuloOcupacao(celula)).toBe('2/3 · 1 vaga');
    });

    it('shows the freed slot of a cell whose only class is "Não vem"', () => {
      const dias = semana([evento({ dia: '2026-12-09', pacienteId: 1, confirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO' })]);
      const celula = montarGradeRecepcao(dias, [], profissionais, 3).linhas[0].subLinhas[0].celulas[2];
      expect(rotuloOcupacao(celula)).toBe('0/3 · 3 vagas');
      const semCapacidade = montarGradeRecepcao(dias, [], profissionais, null).linhas[0].subLinhas[0].celulas[2];
      expect(rotuloOcupacao(semCapacidade)).toBe('0 alunos');
    });

    it('shows full and the count without a known capacity', () => {
      const dias = semana([1, 2, 3].map(id => evento({ dia: '2026-12-09', pacienteId: id })));
      const cheia = montarGradeRecepcao(dias, [], profissionais, 3).linhas[0].subLinhas[0].celulas[2];
      expect(rotuloOcupacao(cheia)).toBe('3/3 · lotado');

      const semCapacidade = montarGradeRecepcao(dias, [], profissionais, null).linhas[0].subLinhas[0].celulas[2];
      expect(semCapacidade.vagas).toBeNull();
      expect(rotuloOcupacao(semCapacidade)).toBe('3 alunos');
    });

    it('puts classes without a professional in a gray sub-line, last', () => {
      const dias = semana([
        evento({ dia: '2026-12-09', profissionalId: null, profissional: null }),
        evento({ dia: '2026-12-09' })
      ]);
      const subLinhas = montarGradeRecepcao(dias, [], profissionais, 3).linhas[0].subLinhas;
      expect(subLinhas.map(s => s.profissional)).toEqual(['Claudia', ROTULO_SEM_PROFISSIONAL]);
      expect(subLinhas[1].cor).toBe(COR_SEM_PROFISSIONAL);
    });

    it('uses the name from the event when the professional list did not load', () => {
      const dias = semana([evento({ dia: '2026-12-09', profissionalId: 7, profissional: 'Bia' })]);
      expect(montarGradeRecepcao(dias, [], [], 3).linhas[0].subLinhas[0].profissional).toBe('Bia');
    });

    it('marks every sub-line of a full-day block and only the covered times of a partial one', () => {
      const dias = semana([
        evento({ dia: '2026-12-09', horario: '07:00' }),
        evento({ dia: '2026-12-09', horario: '07:00', profissionalId: 2, profissional: 'Camila' }),
        evento({ dia: '2026-12-10', horario: '18:00' })
      ]);
      const bloqueios = [
        bloqueio({ dataInicio: '2026-12-09' }),
        bloqueio({ id: 2, dataInicio: '2026-12-10', horaInicio: '17:30:00', horaFim: '19:00:00', diaInteiro: false })
      ];

      const grade = montarGradeRecepcao(dias, bloqueios, profissionais, 3);
      const [sete, dezoito] = grade.linhas;
      expect(sete.subLinhas.every(s => s.celulas[2].bloqueios.length === 1)).toBeTrue();
      expect(sete.subLinhas[0].celulas[3].bloqueios.length).toBe(0);
      expect(dezoito.subLinhas[0].celulas[3].bloqueios.length).toBe(1);
    });

    it('puts events without a time last', () => {
      const dias = semana([
        evento({ dia: '2026-12-09', horario: null }),
        evento({ dia: '2026-12-09', horario: '19:00' })
      ]);
      expect(montarGradeRecepcao(dias, [], profissionais, 3).linhas.map(l => l.horario)).toEqual(['19:00', 'Sem horário']);
    });
  });

  describe('mobile day', () => {
    const dias = semana([
      evento({ dia: '2026-12-08', horario: '07:00' }),
      evento({ dia: '2026-12-10', horario: '18:00', profissionalId: 2, profissional: 'Camila' })
    ]);
    const grade = montarGradeRecepcao(dias, [], profissionais, 3);

    it('lists only the times and professionals with events on that day', () => {
      const quinta = horariosDoDia(grade, '2026-12-10');
      expect(quinta.map(h => h.horario)).toEqual(['18:00']);
      expect(quinta[0].turmas.map(t => t.subLinha.profissional)).toEqual(['Camila']);
      expect(horariosDoDia(grade, '2026-12-11')).toEqual([]);
      expect(horariosDoDia(grade, '2026-12-06')).toEqual([]);
    });

    it('opens on today, then on the first day with events, then on Monday', () => {
      expect(diaInicialDaRecepcao(grade.colunas, '2026-12-09')).toBe('2026-12-09');
      expect(diaInicialDaRecepcao(grade.colunas, '2026-12-20')).toBe('2026-12-08');
      const vazia = montarGradeRecepcao(semana([]), [], profissionais, 3);
      expect(diaInicialDaRecepcao(vazia.colunas, '2026-12-20')).toBe('2026-12-07');
      expect(diaInicialDaRecepcao([], '2026-12-20')).toBeNull();
    });
  });

  it('returns empty occupation for a cell without classes', () => {
    const grade = montarGradeRecepcao(semana([evento({ dia: '2026-12-09' })]), [], profissionais, 3);
    expect(rotuloOcupacao(grade.linhas[0].subLinhas[0].celulas[0])).toBe('');
    expect(rotuloOcupacao({ ...grade.linhas[0].subLinhas[0].celulas[2], capacidade: null, vagas: null })).toBe('1 aluno');
  });

  describe('nomesCurtosDosProfissionais (issue #350)', () => {
    const curtos = (...nomes: (string | null)[]) => [...nomesCurtosDosProfissionais(nomes.map((nome, indice) => ({
      profissionalId: nome === null ? null : indice + 1,
      profissional: nome ?? ROTULO_SEM_PROFISSIONAL
    }))).values()];

    it('uses the first name and keeps the line without professional', () => {
      expect(curtos('Claudia Carlesso', 'Camila Souza', null)).toEqual(['Claudia', 'Camila', 'Sem profissional']);
    });

    it('adds the last surname only to repeated first names, ignoring case and accents', () => {
      expect(curtos('Cláudia da Silva', 'claudia Lima', 'Camila Souza')).toEqual(['Cláudia Silva', 'claudia Lima', 'Camila']);
    });

    it('falls back to the full name when the surname also repeats', () => {
      expect(curtos('Ana Paula Lima', 'Ana Maria Lima')).toEqual(['Ana Paula Lima', 'Ana Maria Lima']);
    });
  });

  it('keeps the text readable over the soft row background (issue #350)', () => {
    // `--text-secondary` de cada tema; o fundo da linha fica entre `--bg-elev` e o da cor.
    const temas = [['claro', '#455157', BG_ELEV_CLARO], ['escuro', '#b9bcc1', BG_ELEV_ESCURO]] as const;
    for (const cor of [...PALETA_PROFISSIONAIS, COR_SEM_PROFISSIONAL]) {
      for (const [tema, texto, tela] of temas) {
        const meio = '#' + [1, 3, 5].map(i => Math.round(
          (parseInt(cor[tema].fundo.slice(i, i + 2), 16) + parseInt(tela.slice(i, i + 2), 16)) / 2
        ).toString(16).padStart(2, '0')).join('');
        expect(razaoDeContraste(texto, meio)).withContext(`${cor.nome} ${tema}`).toBeGreaterThanOrEqual(4.5);
        expect(razaoDeContraste(cor[tema].destaque, meio)).withContext(`${cor.nome} ${tema}, faixa`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
