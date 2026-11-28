import { CATALOGO_OPCOES_TESTE } from '../../../testing/opcoes-avaliacao';
import {
  achadosExibidos,
  campoAchadosDaVista,
  opcoesAchadosDaVista,
  rotulosAchados,
  separarAchadosDaVista
} from './achados-posturais';

describe('achados-posturais', () => {
  const semAchados = { campos: [] };

  it('devolve as opções da vista e null sem catálogo ou sem a vista', () => {
    expect(opcoesAchadosDaVista(CATALOGO_OPCOES_TESTE, 'FRENTE')?.map(o => o.valor))
      .toEqual(['ROTACAO_CERVICAL', 'PE_ADUTO', 'GENO_VALGO']);
    expect(opcoesAchadosDaVista(null, 'FRENTE')).toBeNull();
    expect(opcoesAchadosDaVista(semAchados, 'COSTAS')).toBeNull();
  });

  it('monta o campo de seleção múltipla com o nome da vista no rótulo', () => {
    const campo = campoAchadosDaVista(CATALOGO_OPCOES_TESTE, 'LADO_DIREITO');

    expect(campo).toEqual(jasmine.objectContaining({
      campo: 'achados',
      rotulo: 'Achados posturais (Lado direito)',
      selecao: 'MULTIPLA',
      comResultado: false
    }));
    expect(campo?.opcoes.length).toBe(2);
    expect(campoAchadosDaVista(semAchados, 'FRENTE')).toBeNull();
  });

  it('separa os achados que a nova vista não aceita', () => {
    expect(separarAchadosDaVista(CATALOGO_OPCOES_TESTE, 'COSTAS', ['ROTACAO_CERVICAL', 'PE_ADUTO']))
      .toEqual({ mantidos: ['ROTACAO_CERVICAL'], removidos: ['PE_ADUTO'] });
  });

  it('não descarta nada sem a lista da vista (a API valida)', () => {
    expect(separarAchadosDaVista(null, 'COSTAS', ['PE_ADUTO'])).toEqual({ mantidos: ['PE_ADUTO'], removidos: [] });
  });

  it('exibe os achados na ordem do catálogo, marcando aposentado e desconhecido como antigos', () => {
    expect(achadosExibidos(CATALOGO_OPCOES_TESTE, 'COSTAS', ['DESCONHECIDO', 'PE_VALGO_ANTIGO', 'ESCOLIOSE_LOMBAR'])).toEqual([
      { valor: 'ESCOLIOSE_LOMBAR', rotulo: 'Escoliose lombar', antiga: false },
      { valor: 'PE_VALGO_ANTIGO', rotulo: 'Pé valgo antigo', antiga: true },
      { valor: 'DESCONHECIDO', rotulo: 'DESCONHECIDO', antiga: true }
    ]);
  });

  it('sem catálogo mostra os valores como gravados, e nada com lista vazia ou ausente', () => {
    expect(achadosExibidos(null, 'FRENTE', ['PE_ADUTO'])).toEqual([{ valor: 'PE_ADUTO', rotulo: 'PE_ADUTO', antiga: false }]);
    expect(achadosExibidos(CATALOGO_OPCOES_TESTE, 'FRENTE', undefined)).toEqual([]);
  });

  it('junta os rótulos para o aviso', () => {
    expect(rotulosAchados(CATALOGO_OPCOES_TESTE, ['PE_ADUTO', 'GENO_VALGO', 'X'])).toBe('Pé aduto, Geno valgo, X');
  });
});
