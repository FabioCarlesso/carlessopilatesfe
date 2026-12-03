import { PlanoResponseDTO } from '../../core/models/plano';
import {
  AULAS_POR_MES,
  complementoEstimado,
  contarReservadas,
  datasDoPacote,
  valorDaReservada,
  valorSugerido,
  ehComplemento,
  podeAjustarSessoes,
  podeExcluirPagamento,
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

  describe('podeExcluirPagamento (issue #330)', () => {
    it('aceita só cobrança de pacote ainda não paga', () => {
      expect(podeExcluirPagamento({ status: 'PENDENTE' })).toBeTrue();
      expect(podeExcluirPagamento({ status: 'VENCIDO', tipo: 'PACOTE' })).toBeTrue();
      expect(podeExcluirPagamento({ status: 'PAGO', tipo: 'PACOTE' })).toBeFalse();
    });

    it('recusa o complemento, que a API responde com 422', () => {
      expect(podeExcluirPagamento({ status: 'PENDENTE', tipo: 'COMPLEMENTO' })).toBeFalse();
    });
  });

  describe('podeAjustarSessoes (carlessopilatesapi#263, issue #321)', () => {
    it('aceita cobrança de pacote em aberto, com ou sem reserva', () => {
      expect(podeAjustarSessoes({ status: 'PENDENTE' })).toBeTrue();
      expect(podeAjustarSessoes({ status: 'VENCIDO', tipo: 'PACOTE' })).toBeTrue();
      expect(podeAjustarSessoes({ status: 'PAGO' })).toBeFalse();
      expect(temReserva({ reservaInicio: '2026-12-14' })).toBeTrue();
    });

    it('recusa o complemento, que não tem pacote', () => {
      expect(ehComplemento({ tipo: 'COMPLEMENTO' })).toBeTrue();
      expect(podeAjustarSessoes({ status: 'PENDENTE', tipo: 'COMPLEMENTO' })).toBeFalse();
    });
  });

  describe('reserva de horário (issue #321)', () => {
    const segQua = { diasSemana: ['MONDAY', 'WEDNESDAY'] as const } as unknown as Pick<PlanoResponseDTO, 'diasSemana'>;

    it('datasDoPacote lista as datas do pacote, como a API', () => {
      expect(datasDoPacote(segQua, '2026-12-07', 8)).toEqual([
        '2026-12-07', '2026-12-09', '2026-12-14', '2026-12-16', '2026-12-21', '2026-12-23', '2026-12-28', '2026-12-30'
      ]);
      expect(datasDoPacote({ diasSemana: [] }, '2026-12-07', 8)).toEqual([]);
    });

    it('contarReservadas conta as datas do pacote dentro da ausência, pontas inclusivas', () => {
      expect(contarReservadas(segQua, '2026-12-07', 8, '2026-12-14', '2026-12-21')).toBe(3);
      expect(contarReservadas(segQua, '2026-12-07', 8, '2027-02-01', '2027-02-05')).toBe(0);
      expect(contarReservadas(segQua, '2026-12-07', 8, '2026-12-21', '2026-12-14')).toBe(0);
      expect(contarReservadas(segQua, '2026-12-07', 8, '2026-12-14', null)).toBe(0);
    });

    it('valorSugerido segue a fórmula da API, multiplicando antes de dividir', () => {
      // R$ 400, 8 aulas, 5 normais e 3 reservadas a 70%: R$ 355,00.
      expect(valorSugerido(400, 8, 5, 3, 70)).toBe(355);
      // Pacote inteiro reservado: R$ 280,00.
      expect(valorSugerido(400, 8, 0, 8, 70)).toBe(280);
      // Sem reservadas, é o proporcional.
      expect(valorSugerido(200, 12, 5, 0, 70)).toBe(valorProporcional(200, 5, 12));
      expect(valorSugerido(400, 8, 0, 0, 70)).toBe(0);
    });

    it('valorDaReservada é a sessão pelo percentual', () => {
      expect(valorDaReservada(400, 8, 70)).toBe(35);
    });

    it('complementoEstimado é a diferença para a aula cheia, a partir da cobrança', () => {
      expect(complementoEstimado({ valor: 355, aulasPacote: 8, aulasReservadas: 3, percentualReserva: 70 })).toBe(15);
      // Valor digitado diferente do sugerido: a estimativa acompanha o valor da cobrança.
      expect(complementoEstimado({ valor: 400, aulasPacote: 8, aulasReservadas: 2, percentualReserva: 70 })).toBe(16.22);
      expect(complementoEstimado({ valor: 400, aulasPacote: 8, aulasReservadas: 0, percentualReserva: null })).toBeNull();
    });
  });
});
