import { BloqueioAgendaResponseDTO } from '../../core/models/bloqueio-agenda';
import {
  agruparBloqueiosPorDia,
  bloqueiosDoDia,
  bloqueiosDoHorario,
  cobreDia,
  descreverBloqueio,
  rotuloTipoBloqueio,
  tipoDoBloqueio,
  ehDiaInteiro,
  formatarFaixaHoraria,
  formatarPeriodo,
  bloqueiosDaAgenda,
  descreverQuando,
  diaSemanaDe,
  ehDoEstudio,
  motivoDoBloqueio,
  ocorrenciaComoBloqueio,
  podeAlterarBloqueio,
  rotuloCurtoBloqueio
} from './bloqueio-agenda';

function bloqueio(
  dados: Partial<BloqueioAgendaResponseDTO> & { id: number; dataInicio: string }
): BloqueioAgendaResponseDTO {
  const horaInicio = dados.horaInicio ?? null;
  const horaFim = dados.horaFim ?? null;
  return {
    dataFim: dados.dataInicio,
    horaInicio,
    horaFim,
    diaInteiro: horaInicio === null && horaFim === null,
    motivo: 'Feriado',
    dataCriacao: '2026-01-02T09:00:00',
    dataAtualizacao: null,
    ...dados
  };
}

describe('bloqueio-agenda utils', () => {
  describe('ehDiaInteiro', () => {
    it('should be true when there is no time range', () => {
      expect(ehDiaInteiro(bloqueio({ id: 1, dataInicio: '2026-12-25' }))).toBeTrue();
    });

    it('should be false when both hours are informed', () => {
      const comFaixa = bloqueio({ id: 1, dataInicio: '2026-12-25', horaInicio: '08:00', horaFim: '12:00' });
      expect(ehDiaInteiro(comFaixa)).toBeFalse();
    });

    // As horas são a fonte de verdade: um `diaInteiro` divergente esconderia a
    // faixa da tela sem que ninguém percebesse.
    it('should follow the hours, not the diaInteiro flag', () => {
      const inconsistente = bloqueio({
        id: 1,
        dataInicio: '2026-12-25',
        horaInicio: '08:00',
        horaFim: '12:00',
        diaInteiro: true
      });
      expect(ehDiaInteiro(inconsistente)).toBeFalse();
    });
  });

  describe('cobreDia', () => {
    const natal = bloqueio({ id: 1, dataInicio: '2026-12-24', dataFim: '2026-12-26' });

    it('should include both ends of the period', () => {
      expect(cobreDia(natal, '2026-12-24')).toBeTrue();
      expect(cobreDia(natal, '2026-12-26')).toBeTrue();
      expect(cobreDia(natal, '2026-12-25')).toBeTrue();
    });

    it('should exclude days outside the period', () => {
      expect(cobreDia(natal, '2026-12-23')).toBeFalse();
      expect(cobreDia(natal, '2026-12-27')).toBeFalse();
    });
  });

  describe('bloqueiosDoDia', () => {
    const bloqueios = [
      bloqueio({ id: 1, dataInicio: '2026-12-24', dataFim: '2026-12-26', motivo: 'Recesso' }),
      bloqueio({ id: 2, dataInicio: '2026-12-25', motivo: 'Natal' }),
      bloqueio({ id: 3, dataInicio: '2027-01-01', motivo: 'Ano novo' })
    ];

    it('should return every block covering the day', () => {
      expect(bloqueiosDoDia(bloqueios, '2026-12-25').map(b => b.id)).toEqual([1, 2]);
    });

    it('should return an empty list for a free day', () => {
      expect(bloqueiosDoDia(bloqueios, '2026-12-27')).toEqual([]);
    });
  });

  describe('agruparBloqueiosPorDia', () => {
    const bloqueios = [bloqueio({ id: 1, dataInicio: '2026-12-24', dataFim: '2026-12-25' })];

    it('should index only the days that have blocks', () => {
      const porDia = agruparBloqueiosPorDia(bloqueios, ['2026-12-23', '2026-12-24', '2026-12-25']);

      expect(porDia.get('2026-12-24')?.map(b => b.id)).toEqual([1]);
      expect(porDia.get('2026-12-25')?.map(b => b.id)).toEqual([1]);
      expect(porDia.has('2026-12-23')).toBeFalse();
    });

    it('should ignore blocks outside the informed days', () => {
      expect(agruparBloqueiosPorDia(bloqueios, ['2027-01-01']).size).toBe(0);
    });
  });

  describe('bloqueiosDoHorario', () => {
    const diaInteiro = bloqueio({ id: 1, dataInicio: '2026-12-25', motivo: 'Natal' });
    const manha = bloqueio({
      id: 2,
      dataInicio: '2026-12-28',
      horaInicio: '08:00',
      horaFim: '12:00',
      motivo: 'Manutenção'
    });

    it('should catch any time of a full-day block', () => {
      expect(bloqueiosDoHorario([diaInteiro], '2026-12-25T19:00', 60).map(b => b.id)).toEqual([1]);
    });

    it('should catch a session that starts inside the range', () => {
      expect(bloqueiosDoHorario([manha], '2026-12-28T09:00', 60).map(b => b.id)).toEqual([2]);
    });

    // A sobreposição é o critério: começar antes do bloqueio não livra a sessão
    // que avança sobre ele.
    it('should catch a session that starts before but overlaps the range', () => {
      expect(bloqueiosDoHorario([manha], '2026-12-28T07:00', 120).map(b => b.id)).toEqual([2]);
    });

    it('should not catch a session that ends exactly when the range starts', () => {
      expect(bloqueiosDoHorario([manha], '2026-12-28T07:00', 60)).toEqual([]);
    });

    it('should not catch a session that starts exactly when the range ends', () => {
      expect(bloqueiosDoHorario([manha], '2026-12-28T12:00', 60)).toEqual([]);
    });

    it('should not catch a session outside the range', () => {
      expect(bloqueiosDoHorario([manha], '2026-12-28T14:00', 60)).toEqual([]);
    });

    it('should not catch a session on another day', () => {
      expect(bloqueiosDoHorario([manha], '2026-12-29T09:00', 60)).toEqual([]);
    });

    // Duração ausente ainda avisa quem escolheu um horário dentro da faixa: o
    // campo é preenchido depois da data e hora no formulário.
    it('should treat a missing duration as an instant', () => {
      expect(bloqueiosDoHorario([manha], '2026-12-28T08:00', null).map(b => b.id)).toEqual([2]);
      expect(bloqueiosDoHorario([manha], '2026-12-28T13:00', null)).toEqual([]);
    });

    it('should return an empty list without a date', () => {
      expect(bloqueiosDoHorario([manha], '', 60)).toEqual([]);
      expect(bloqueiosDoHorario([manha], null, 60)).toEqual([]);
      expect(bloqueiosDoHorario([manha], '2026-12-28', 60)).toEqual([]);
    });
  });

  describe('formatting', () => {
    it('should describe a full-day block', () => {
      const natal = bloqueio({ id: 1, dataInicio: '2026-12-25', motivo: 'Natal' });

      expect(formatarFaixaHoraria(natal)).toBe('Dia inteiro');
      expect(formatarPeriodo(natal)).toBe('25/12/2026');
      expect(descreverBloqueio(natal)).toBe('Natal — 25/12/2026, dia inteiro');
    });

    it('should describe a block with a time range over several days', () => {
      const manutencao = bloqueio({
        id: 2,
        dataInicio: '2026-12-28',
        dataFim: '2026-12-30',
        horaInicio: '08:00:00',
        horaFim: '12:00:00',
        motivo: 'Manutenção dos equipamentos'
      });

      expect(formatarFaixaHoraria(manutencao)).toBe('Das 08:00 às 12:00');
      expect(formatarPeriodo(manutencao)).toBe('28/12/2026 a 30/12/2026');
      expect(descreverBloqueio(manutencao)).toBe(
        'Manutenção dos equipamentos — 28/12/2026 a 30/12/2026, das 08:00 às 12:00'
      );
    });
    it('should flag a holiday in the description (issue #299)', () => {
      const natal = bloqueio({ id: 1, dataInicio: '2026-12-25', motivo: 'Natal', tipo: 'FERIADO' });

      expect(descreverBloqueio(natal)).toBe('Natal (feriado) — 25/12/2026, dia inteiro');
    });
  });

  describe('type', () => {
    it('should default a block without type to OUTRO', () => {
      const antigo = bloqueio({ id: 1, dataInicio: '2026-12-25', motivo: 'Natal' });

      expect(tipoDoBloqueio(antigo)).toBe('OUTRO');
      expect(rotuloTipoBloqueio(antigo)).toBe('Outro');
    });

    it('should label a holiday', () => {
      const natal = bloqueio({ id: 1, dataInicio: '2026-12-25', motivo: 'Natal', tipo: 'FERIADO' });

      expect(tipoDoBloqueio(natal)).toBe('FERIADO');
      expect(rotuloTipoBloqueio(natal)).toBe('Feriado');
    });
  });

  describe('bloqueio do profissional e recorrência (issue #333)', () => {
    // 2026-12-08 é uma terça.
    const tercasSemFim = bloqueio({
      id: 7, dataInicio: '2026-12-08', dataFim: null, horaInicio: '18:00:00', horaFim: '19:00:00',
      motivo: null, profissionalId: 4, profissionalNome: 'Claudia', diasSemana: ['TUESDAY'], recorrente: true
    });

    it('should read the weekday in local time', () => {
      expect(diaSemanaDe('2026-12-08')).toBe('TUESDAY');
      expect(diaSemanaDe('2026-12-13')).toBe('SUNDAY');
    });

    it('should cover only the listed weekdays of an open-ended recurring block', () => {
      expect(cobreDia(tercasSemFim, '2026-12-08')).toBeTrue();
      expect(cobreDia(tercasSemFim, '2027-06-01')).toBeTrue();
      expect(cobreDia(tercasSemFim, '2026-12-09')).toBeFalse();
      expect(cobreDia(tercasSemFim, '2026-12-01')).toBeFalse();
    });

    it('should stop covering after the end date of an ended recurrence', () => {
      const encerrado = { ...tercasSemFim, dataFim: '2026-12-15' };
      expect(cobreDia(encerrado, '2026-12-15')).toBeTrue();
      expect(cobreDia(encerrado, '2026-12-22')).toBeFalse();
    });

    it('should tell studio blocks from professional blocks, and old blocks are the studio', () => {
      expect(ehDoEstudio(tercasSemFim)).toBeFalse();
      expect(ehDoEstudio(bloqueio({ id: 1, dataInicio: '2026-12-25' }))).toBeTrue();
      expect(ehDoEstudio(bloqueio({ id: 1, dataInicio: '2026-12-25', profissionalId: null }))).toBeTrue();
    });

    it('should keep the studio blocks and the professional own blocks only', () => {
      const estudio = bloqueio({ id: 1, dataInicio: '2026-12-08' });
      const camila = { ...tercasSemFim, id: 8, profissionalId: 5 };
      expect(bloqueiosDaAgenda([estudio, tercasSemFim, camila], 4).map(b => b.id)).toEqual([1, 7]);
      expect(bloqueiosDaAgenda([estudio, tercasSemFim, camila], null).map(b => b.id)).toEqual([1]);
    });

    it('should turn an occurrence into a one-day block that keeps the block id', () => {
      const dia = ocorrenciaComoBloqueio({
        bloqueioId: 7, data: '2026-12-15', horaInicio: '18:00:00', horaFim: '19:00:00', diaInteiro: false,
        profissionalId: 4, profissionalNome: 'Claudia', motivo: null, tipo: 'OUTRO', recorrente: true
      });
      expect(dia.id).toBe(7);
      expect([dia.dataInicio, dia.dataFim]).toEqual(['2026-12-15', '2026-12-15']);
      expect(dia.diasSemana).toEqual([]);
      expect(cobreDia(dia, '2026-12-15')).toBeTrue();
      expect(cobreDia(dia, '2026-12-22')).toBeFalse();
    });

    it('should describe the owner and the missing reason of a professional block', () => {
      const dia = { ...tercasSemFim, dataFim: '2026-12-08', diasSemana: [] };
      expect(descreverBloqueio(dia)).toBe('Claudia: Bloqueado — 08/12/2026, das 18:00 às 19:00');
      expect(motivoDoBloqueio(dia)).toBe('Bloqueado');
      expect(rotuloCurtoBloqueio(dia)).toBe('Claudia: bloqueado');
      expect(rotuloCurtoBloqueio({ ...dia, motivo: 'Curso' })).toBe('Claudia: Curso');
    });

    it('should describe when a recurring block happens', () => {
      expect(descreverQuando(tercasSemFim)).toBe('Toda terça, 18:00–19:00, a partir de 08/12/2026, sem data final');
      expect(descreverQuando({ ...tercasSemFim, diasSemana: ['TUESDAY', 'THURSDAY'], dataFim: '2027-03-31' }))
        .toBe('Toda terça e quinta, 18:00–19:00, de 08/12/2026 a 31/03/2027');
      expect(descreverQuando({ ...tercasSemFim, diasSemana: ['SATURDAY'], horaInicio: null, horaFim: null }))
        .toBe('Todo sábado, dia inteiro, a partir de 08/12/2026, sem data final');
      expect(formatarPeriodo(tercasSemFim)).toBe('a partir de 08/12/2026');
    });

    it('should allow changes by role like the API', () => {
      expect(podeAlterarBloqueio(['ADMIN'], null, null)).toBeTrue();
      expect(podeAlterarBloqueio(['RECEPCAO'], null, null)).toBeFalse();
      expect(podeAlterarBloqueio(['RECEPCAO'], null, 5)).toBeTrue();
      expect(podeAlterarBloqueio(['PROFISSIONAL'], 4, 4)).toBeTrue();
      expect(podeAlterarBloqueio(['PROFISSIONAL'], 4, 5)).toBeFalse();
      expect(podeAlterarBloqueio(['PROFISSIONAL'], null, 4)).toBeFalse();
      expect(podeAlterarBloqueio(['FINANCEIRO'], null, 4)).toBeFalse();
    });
  });
});
