import { CalendarioDia, CalendarioEvento } from './calendario';
import {
  colunasDaImpressao,
  compararParaImpressao,
  formatarGeradoEm,
  montarLinhasDaSemana,
  nomeDoArquivoDaImpressao,
  nomeParaFolha,
  ordenarEventosDoDia,
  regraDePagina,
  SEM_HORARIO,
  SIGLA_SEM_PROFISSIONAL,
  siglasDosProfissionais
} from './agenda-impressao';

function evento(dados: Partial<CalendarioEvento> & { chave: string; dia: string }): CalendarioEvento {
  return {
    origem: 'AULA',
    id: 1,
    horario: '08:00',
    duracao: null,
    titulo: 'Aula',
    rotulo: 'Aula',
    status: 'AGENDADA',
    statusLabel: 'Agendada',
    feriado: false,
    reservada: false,
    tipo: null,
    profissional: 'Paula',
    profissionalId: 5,
    pacienteId: 1,
    paciente: 'Ana',
    descricao: '',
    link: ['/'],
    ...dados
  };
}

function dia(data: string, eventos: CalendarioEvento[]): CalendarioDia {
  return { dia: data, numero: Number(data.slice(8)), doPeriodo: true, hoje: false, rotulo: data, eventos };
}

describe('agenda-impressao utils', () => {
  describe('compararParaImpressao', () => {
    it('should order by time, leaving events without time last, then by patient name', () => {
      const eventos = [
        evento({ chave: 'a', dia: '2026-11-23', horario: null, paciente: 'Zé' }),
        evento({ chave: 'b', dia: '2026-11-23', horario: '10:00', paciente: 'Bruno' }),
        evento({ chave: 'c', dia: '2026-11-23', horario: '08:00', paciente: 'Carla' }),
        evento({ chave: 'd', dia: '2026-11-23', horario: '08:00', paciente: 'Ana' })
      ];

      expect(eventos.sort(compararParaImpressao).map(e => e.chave)).toEqual(['d', 'c', 'b', 'a']);
    });
  });

  describe('montarLinhasDaSemana', () => {
    it('should build one row per time with events, one cell per day, without empty rows', () => {
      const segunda = dia('2026-11-23', [
        evento({ chave: 's1', dia: '2026-11-23', horario: '18:00', paciente: 'Bruno' }),
        evento({ chave: 's2', dia: '2026-11-23', horario: '08:00', paciente: 'Carla' }),
        evento({ chave: 's3', dia: '2026-11-23', horario: '08:00', paciente: 'Ana' })
      ]);
      const terca = dia('2026-11-24', [evento({ chave: 't1', dia: '2026-11-24', horario: null })]);
      const quarta = dia('2026-11-25', []);

      const linhas = montarLinhasDaSemana([segunda, terca, quarta]);

      expect(linhas.map(l => l.horario)).toEqual(['08:00', '18:00', SEM_HORARIO]);
      expect(linhas[0].celulas.map(c => c.map(e => e.chave))).toEqual([['s3', 's2'], [], []]);
      expect(linhas[1].celulas.map(c => c.map(e => e.chave))).toEqual([['s1'], [], []]);
      expect(linhas[2].celulas.map(c => c.map(e => e.chave))).toEqual([[], ['t1'], []]);
    });

    it('should return no rows for a week without events', () => {
      expect(montarLinhasDaSemana([dia('2026-11-23', [])])).toEqual([]);
    });

    it('should keep every event of the week in exactly one cell', () => {
      const dias = [
        dia('2026-11-23', [evento({ chave: 'a', dia: '2026-11-23', horario: '07:00' })]),
        dia('2026-11-24', [
          evento({ chave: 'b', dia: '2026-11-24', horario: '07:00' }),
          evento({ chave: 'c', dia: '2026-11-24', horario: '19:30' })
        ])
      ];

      const chaves = montarLinhasDaSemana(dias).flatMap(l => l.celulas.flat().map(e => e.chave));

      expect(chaves.sort()).toEqual(['a', 'b', 'c']);
    });
  });

  describe('ordenarEventosDoDia', () => {
    it('should list the day in time order without mutating the day', () => {
      const eventos = [
        evento({ chave: 'tarde', dia: '2026-11-23', horario: '15:00' }),
        evento({ chave: 'manha', dia: '2026-11-23', horario: '07:00' })
      ];
      const doDia = dia('2026-11-23', eventos);

      expect(ordenarEventosDoDia(doDia).map(e => e.chave)).toEqual(['manha', 'tarde']);
      expect(doDia.eventos.map(e => e.chave)).toEqual(['tarde', 'manha']);
    });
  });

  describe('formatarGeradoEm', () => {
    it('should format the local date and time with two digits', () => {
      expect(formatarGeradoEm(new Date(2026, 10, 5, 9, 7))).toBe('05/11/2026 às 09:07');
    });
  });

  describe('regraDePagina', () => {
    it('should print the week in A4 landscape and the day in A4 portrait', () => {
      expect(regraDePagina('semanal')).toBe('@page { size: A4 landscape; margin: 0; }');
      expect(regraDePagina('diaria')).toBe('@page { size: A4 portrait; margin: 0; }');
    });
  });

  describe('colunasDaImpressao (issue #358)', () => {
    // 06/12/2026 é domingo; a agenda abre a semana no domingo.
    const semana = (domingo: CalendarioEvento[] = []) => [
      dia('2026-12-06', domingo),
      ...['07', '08', '09', '10', '11', '12'].map(n => dia(`2026-12-${n}`, []))
    ];
    const datas = (dias: { dia: string }[]) => dias.map(d => d.dia.slice(8));

    it('should print monday to saturday and drop an empty sunday', () => {
      expect(datas(colunasDaImpressao(semana(), () => false))).toEqual(['07', '08', '09', '10', '11', '12']);
    });

    it('should move a sunday with an event to the end', () => {
      const colunas = colunasDaImpressao(semana([evento({ chave: 'a', dia: '2026-12-06' })]), () => false);
      expect(datas(colunas)).toEqual(['07', '08', '09', '10', '11', '12', '06']);
    });

    it('should keep a sunday that only has a block', () => {
      const colunas = colunasDaImpressao(semana(), d => d.dia === '2026-12-06');
      expect(datas(colunas)).toEqual(['07', '08', '09', '10', '11', '12', '06']);
    });

    it('should ignore padding days outside the period', () => {
      const dias = semana();
      dias[1] = { ...dias[1], doPeriodo: false };
      expect(datas(colunasDaImpressao(dias, () => false))).toEqual(['08', '09', '10', '11', '12']);
    });
  });

  describe('nomeParaFolha (issue #358)', () => {
    it('should title-case names written all in capitals, keeping the particles lowercase', () => {
      expect(nomeParaFolha('MARIA DA SILVA')).toBe('Maria da Silva');
      expect(nomeParaFolha('JOÃO DOS SANTOS E SOUZA')).toBe('João dos Santos e Souza');
      expect(nomeParaFolha('ANA DE OLIVEIRA-LIMA')).toBe('Ana de Oliveira-Lima');
      expect(nomeParaFolha('  DÉBORA   D’ÁVILA ')).toBe('Débora D’Ávila');
    });

    it('should keep names that already have lowercase letters as they were typed', () => {
      expect(nomeParaFolha('Maria DA Silva')).toBe('Maria DA Silva');
      expect(nomeParaFolha('ana souza')).toBe('ana souza');
    });

    it('should handle empty values and text without letters', () => {
      expect(nomeParaFolha(null)).toBe('');
      expect(nomeParaFolha(undefined)).toBe('');
      expect(nomeParaFolha('123')).toBe('123');
    });
  });

  describe('siglasDosProfissionais (issue #358)', () => {
    const itens = (...nomes: (string | null)[]) =>
      nomes.map((nome, i) => ({ profissionalId: nome === null ? null : i + 1, profissional: nome ?? 'Sem profissional' }));

    it('should use the initials of the first and last names', () => {
      const siglas = siglasDosProfissionais(itens('Claudia Carlesso', 'Camila Souza'));
      expect([...siglas.values()]).toEqual(['CC', 'CS']);
    });

    it('should lengthen only the colliding initials until they are unique', () => {
      const siglas = siglasDosProfissionais(itens('Claudia Carlesso', 'Camila Carlesso', 'Paula Reis'));
      expect(siglas.get(1)).toBe('ClC');
      expect(siglas.get(2)).toBe('CaC');
      expect(siglas.get(3)).toBe('PR');
    });

    it('should ignore particles, capitals and handle single names', () => {
      const siglas = siglasDosProfissionais(itens('MARIA DA SILVA', 'Ana'));
      expect(siglas.get(1)).toBe('MS');
      expect(siglas.get(2)).toBe('An');
    });

    it('should lengthen the last name when the first names are equal', () => {
      const siglas = siglasDosProfissionais(itens('Ana Lima', 'Ana Lopes'));
      expect(siglas.get(1)).toBe('ALi');
      expect(siglas.get(2)).toBe('ALo');
    });

    it('should number identical names right after the initials', () => {
      const siglas = siglasDosProfissionais(itens('Fernanda Lima', 'Paula Mendes', 'FERNANDA LIMA'));
      expect(siglas.get(1)).toBe('FL');
      expect(siglas.get(2)).toBe('PM');
      expect(siglas.get(3)).toBe('FL2');
    });

    it('should keep the siglas unique in a crowded sheet', () => {
      const lista = itens('Ana Lima', 'Ana Lopes', 'Alice Lima', 'Ana Luz', 'A', 'Amanda');
      const siglas = siglasDosProfissionais(lista);
      const valores = [...siglas.values()].map(v => v.toLowerCase());
      expect(new Set(valores).size).toBe(lista.length);
      expect(siglas.get(5)).toBe('A');
    });

    it('should mark the class without professional', () => {
      const siglas = siglasDosProfissionais(itens('Paula Reis', null));
      expect(siglas.get(null)).toBe(SIGLA_SEM_PROFISSIONAL);
      expect(siglas.size).toBe(2);
    });
  });

  describe('nomeDoArquivoDaImpressao (issue #358)', () => {
    it('should name a week inside one month', () => {
      expect(nomeDoArquivoDaImpressao('2026-12-06', '2026-12-12')).toBe('Agenda Carlesso Pilates - 06 a 12-12-2026');
    });

    it('should write both full dates across months and years', () => {
      expect(nomeDoArquivoDaImpressao('2026-11-29', '2026-12-05')).toBe('Agenda Carlesso Pilates - 29-11-2026 a 05-12-2026');
      expect(nomeDoArquivoDaImpressao('2026-12-27', '2027-01-02')).toBe('Agenda Carlesso Pilates - 27-12-2026 a 02-01-2027');
    });

    it('should name a single day', () => {
      expect(nomeDoArquivoDaImpressao('2026-12-08', '2026-12-08')).toBe('Agenda Carlesso Pilates - 08-12-2026');
    });

    it('should append the filtered professional, without characters forbidden in file names', () => {
      expect(nomeDoArquivoDaImpressao('2026-12-08', '2026-12-08', 'Camila')).toBe('Agenda Carlesso Pilates - 08-12-2026 - Camila');
      expect(nomeDoArquivoDaImpressao('2026-12-06', '2026-12-12', 'ANA/LIMA')).toBe('Agenda Carlesso Pilates - 06 a 12-12-2026 - Ana Lima');
    });
  });
});
