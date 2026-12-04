import { RecadoResponseDTO } from '../../core/models/recado';
import {
  descreverAutoria,
  diaDosRecados,
  filtrarRecados,
  formatarDiaCurto,
  ordenarResolvidos,
  podeExcluirRecado
} from './recados';

function recado(parcial: Partial<RecadoResponseDTO>): RecadoResponseDTO {
  return {
    id: 1,
    texto: 'Recado',
    profissionalId: null,
    profissionalNome: null,
    pacienteId: null,
    pacienteNome: null,
    dataLembrete: null,
    resolvido: false,
    resolvidoPor: null,
    resolvidoEm: null,
    criadoPor: 'recepcao@x.com',
    dataCriacao: '2026-12-04T10:00:00',
    ...parcial
  };
}

describe('recados (issue #336)', () => {
  const geral = recado({ id: 1, texto: 'Reunião sexta' });
  const claudia = recado({ id: 2, texto: 'Para Claudia', profissionalId: 10 });
  const camila = recado({ id: 3, texto: 'Para Camila', profissionalId: 20 });
  const todos = [geral, claudia, camila];

  it('should keep the general messages in every professional filter', () => {
    expect(filtrarRecados(todos, 'todos').map(r => r.id)).toEqual([1, 2, 3]);
    expect(filtrarRecados(todos, 'geral').map(r => r.id)).toEqual([1]);
    expect(filtrarRecados(todos, 10).map(r => r.id)).toEqual([1, 2]);
    expect(filtrarRecados(todos, 20).map(r => r.id)).toEqual([1, 3]);
    expect(filtrarRecados(todos, 99).map(r => r.id)).toEqual([1]);
  });

  it('should let only the author (case-insensitive) or ADMIN delete', () => {
    expect(podeExcluirRecado(geral, 'RECEPCAO@x.com', false)).toBeTrue();
    expect(podeExcluirRecado(geral, 'outro@x.com', false)).toBeFalse();
    expect(podeExcluirRecado(geral, 'outro@x.com', true)).toBeTrue();
    expect(podeExcluirRecado(geral, null, false)).toBeFalse();
    expect(podeExcluirRecado({ criadoPor: null }, 'recepcao@x.com', false)).toBeFalse();
  });

  it('should format the short day, with the year only when it differs', () => {
    expect(formatarDiaCurto('2026-12-09', '2026')).toBe('09/12');
    expect(formatarDiaCurto('2027-01-05', '2026')).toBe('05/01/2027');
    expect(formatarDiaCurto('2026-12-09')).toBe('09/12');
    expect(formatarDiaCurto(null)).toBe('');
    expect(formatarDiaCurto('ontem')).toBe('ontem');
  });

  it('should describe the authorship with e-mail and time', () => {
    expect(descreverAutoria('r@x.com', '2026-12-04T14:05:33')).toBe('r@x.com em 04/12 às 14:05');
    expect(descreverAutoria('r@x.com', null)).toBe('r@x.com');
    expect(descreverAutoria(null, 'x')).toBe('');
  });

  it('should list the resolved ones from the most recent', () => {
    const ordem = ordenarResolvidos([
      recado({ id: 1, resolvidoEm: '2026-12-01T10:00:00' }),
      recado({ id: 2, resolvidoEm: '2026-12-03T10:00:00' }),
      recado({ id: 3, resolvidoEm: null })
    ]);
    expect(ordem.map(r => r.id)).toEqual([2, 1, 3]);
  });

  it('should pick today inside the period, or its first day', () => {
    expect(diaDosRecados('2026-12-07', '2026-12-13', '2026-12-09')).toBe('2026-12-09');
    expect(diaDosRecados('2026-12-14', '2026-12-20', '2026-12-09')).toBe('2026-12-14');
    expect(diaDosRecados('2026-12-09', '2026-12-09', '2026-12-09')).toBe('2026-12-09');
  });
});
