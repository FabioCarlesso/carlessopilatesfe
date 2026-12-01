import {
  AULAS_POR_MES,
  ehComplemento,
  podeAjustarSessoes,
  temReserva,
  fimDoPacote,
  sessoesValidas,
  tamanhoDoPacote,
  valorPorSessao,
  valorProporcional
} from './cobranca-proporcional';

describe('cobranca-proporcional', () => {
  describe('tamanhoDoPacote', () => {
    it('multiplica as aulas por mês da frequência pelos meses do tipo, como a API', () => {
      expect(AULAS_POR_MES).toEqual({ UMA_VEZ: 4, DUAS_VEZES: 8, TRES_VEZES: 12 });
      expect(tamanhoDoPacote({ frequenciaSemanal: 'DUAS_VEZES', tipo: 'MENSAL' })).toBe(8);
      expect(tamanhoDoPacote({ frequenciaSemanal: 'UMA_VEZ', tipo: 'TRIMESTRAL' })).toBe(12);
      expect(tamanhoDoPacote({ frequenciaSemanal: 'TRES_VEZES', tipo: 'ANUAL' })).toBe(144);
    });
  });

  describe('valorProporcional', () => {
    it('sugere valor × sessões ÷ pacote em 2 casas', () => {
      expect(valorProporcional(400, 5, 8)).toBe(250);
      expect(valorProporcional(400, 8, 8)).toBe(400);
    });

    it('multiplica antes de dividir para não somar o arredondamento do valor por aula', () => {
      // 200 × 5 ÷ 12 = 83,333…; arredondar o valor por aula antes daria 5 × 16,67 = 83,35.
      expect(valorProporcional(200, 5, 12)).toBe(83.33);
    });

    it('arredonda meio para cima, sem o erro do ponto flutuante', () => {
      // 0,25 × 1 ÷ 2 = 0,125 → 0,13 (HALF_UP); com float puro, 0,125 poderia virar 0,12.
      expect(valorProporcional(0.25, 1, 2)).toBe(0.13);
      expect(valorProporcional(100.1, 1, 3)).toBe(33.37);
    });

    it('devolve 0 com sessões ou pacote inválidos', () => {
      expect(valorProporcional(400, 0, 8)).toBe(0);
      expect(valorProporcional(400, 5, 0)).toBe(0);
    });
  });

  describe('valorPorSessao', () => {
    it('divide o valor pelas sessões em 2 casas', () => {
      expect(valorPorSessao(250, 5)).toBe(50);
      expect(valorPorSessao(230, 5)).toBe(46);
      expect(valorPorSessao(100, 3)).toBe(33.33);
    });

    it('devolve null sem valor ou sem sessões', () => {
      expect(valorPorSessao(null, 5)).toBeNull();
      expect(valorPorSessao(250, 0)).toBeNull();
      expect(valorPorSessao(250, null)).toBeNull();
    });
  });

  describe('sessoesValidas', () => {
    it('aceita inteiros de 1 até o pacote', () => {
      expect(sessoesValidas(1, 8)).toBeTrue();
      expect(sessoesValidas(8, 8)).toBeTrue();
      expect(sessoesValidas(0, 8)).toBeFalse();
      expect(sessoesValidas(9, 8)).toBeFalse();
      expect(sessoesValidas(2.5, 8)).toBeFalse();
      expect(sessoesValidas('5', 8)).toBeFalse();
      expect(sessoesValidas(null, 8)).toBeFalse();
    });
  });

  describe('fimDoPacote', () => {
    const plano = { diasSemana: ['MONDAY', 'WEDNESDAY'] as const };

    it('é a última das primeiras N datas dos dias do plano a partir do início', () => {
      // 02/03/2026 é segunda: 2, 4, 9, 11 e 16 de março.
      expect(fimDoPacote({ diasSemana: [...plano.diasSemana] }, '2026-03-02', 5)).toBe('2026-03-16');
      expect(fimDoPacote({ diasSemana: [...plano.diasSemana] }, '2026-03-02', 8)).toBe('2026-03-25');
    });

    it('conta a partir do primeiro dia de aula quando o início não é dia de aula', () => {
      expect(fimDoPacote({ diasSemana: ['MONDAY'] }, '2026-03-01', 4)).toBe('2026-03-23');
    });

    it('atravessa a virada do ano', () => {
      expect(fimDoPacote({ diasSemana: ['WEDNESDAY'] }, '2026-12-30', 4)).toBe('2027-01-20');
    });

    it('devolve null sem dias ou sem sessões', () => {
      expect(fimDoPacote({ diasSemana: [] }, '2026-03-02', 5)).toBeNull();
      expect(fimDoPacote({ diasSemana: ['MONDAY'] }, '2026-03-02', 0)).toBeNull();
    });
  });

  describe('podeAjustarSessoes (carlessopilatesapi#263)', () => {
    it('aceita só cobrança de pacote em aberto e sem reserva', () => {
      expect(podeAjustarSessoes({ status: 'PENDENTE' })).toBeTrue();
      expect(podeAjustarSessoes({ status: 'VENCIDO', tipo: 'PACOTE', reservaInicio: null })).toBeTrue();
      expect(podeAjustarSessoes({ status: 'PAGO' })).toBeFalse();
    });

    it('recusa o complemento, que não tem pacote', () => {
      expect(ehComplemento({ tipo: 'COMPLEMENTO' })).toBeTrue();
      expect(podeAjustarSessoes({ status: 'PENDENTE', tipo: 'COMPLEMENTO' })).toBeFalse();
    });

    it('recusa a cobrança com reserva, para o ajuste não apagar o período de ausência', () => {
      expect(temReserva({ reservaInicio: '2026-12-14' })).toBeTrue();
      expect(podeAjustarSessoes({ status: 'PENDENTE', reservaInicio: '2026-12-14' })).toBeFalse();
    });
  });
});
