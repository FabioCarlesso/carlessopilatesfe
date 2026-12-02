import { AulaResponseDTO } from '../../core/models/plano';
import { aulasARemover, impedimentoDeRemocao, podeCorrigirPagamento } from './correcao-pagamento';

const aula = (id: number, data: string, extra: Partial<AulaResponseDTO> = {}): AulaResponseDTO => ({
  id, pacienteId: 1, pacienteNome: 'Ana', pagamentoId: 34, data, horario: '08:00:00', realizada: false, ...extra
});

describe('correcao-pagamento', () => {
  describe('podeCorrigirPagamento', () => {
    it('accepts only paid package charges', () => {
      expect(podeCorrigirPagamento({ status: 'PAGO' })).toBeTrue();
      expect(podeCorrigirPagamento({ status: 'PAGO', tipo: 'PACOTE' })).toBeTrue();
      expect(podeCorrigirPagamento({ status: 'PAGO', tipo: 'COMPLEMENTO' })).toBeFalse();
      expect(podeCorrigirPagamento({ status: 'PENDENTE' })).toBeFalse();
      expect(podeCorrigirPagamento({ status: 'VENCIDO' })).toBeFalse();
    });
  });

  describe('aulasARemover', () => {
    it('removes the last classes by date, whatever the order received', () => {
      const aulas = [aula(5, '2026-12-30'), aula(1, '2026-12-02'), aula(3, '2026-12-16'), aula(2, '2026-12-09'), aula(4, '2026-12-23')];
      expect(aulasARemover(aulas, 4).map(a => a.id)).toEqual([5]);
      expect(aulasARemover(aulas, 2).map(a => a.id)).toEqual([3, 4, 5]);
    });

    it('removes nothing when the package is not reduced', () => {
      const aulas = [aula(1, '2026-12-02'), aula(2, '2026-12-09')];
      expect(aulasARemover(aulas, 2)).toEqual([]);
      expect(aulasARemover(aulas, 5)).toEqual([]);
    });

    it('breaks ties on the same date by time and id', () => {
      const aulas = [aula(2, '2026-12-02', { horario: '10:00:00' }), aula(1, '2026-12-02', { horario: '08:00:00' })];
      expect(aulasARemover(aulas, 1).map(a => a.id)).toEqual([2]);
    });
  });

  describe('impedimentoDeRemocao', () => {
    const hoje = '2026-12-10';

    it('allows a pending class without session', () => {
      expect(impedimentoDeRemocao(aula(1, '2026-12-30'), hoje)).toBeNull();
    });

    it('blocks realized, holiday and attended classes', () => {
      expect(impedimentoDeRemocao(aula(1, '2026-12-02', { realizada: true }), hoje)).toBe('já realizada');
      expect(impedimentoDeRemocao(aula(1, '2026-12-25', { realizada: true, feriado: true }), hoje)).toBe('aula de feriado');
      expect(impedimentoDeRemocao(aula(1, '2026-12-30', { sessaoId: 9 }), hoje)).toBe('tem atendimento');
    });

    it('allows a future reserved class and blocks a past one', () => {
      expect(impedimentoDeRemocao(aula(1, '2026-12-30', { realizada: true, reservada: true }), hoje)).toBeNull();
      expect(impedimentoDeRemocao(aula(1, '2026-12-10', { realizada: true, reservada: true }), hoje)).toBeNull();
      expect(impedimentoDeRemocao(aula(1, '2026-12-09', { realizada: true, reservada: true }), hoje)).toBe('reservada com data passada');
    });
  });
});
