import { CONFIGURACAO_FISCAL, DADOS_NOTA } from '../../../testing/nota-fiscal';
import {
  CampoFiscal, grupoParaApi, grupoParaFormulario, GRUPOS_CONFIGURACAO, GRUPOS_NOTA, paraApi, paraCopiar, paraLeitura,
  TipoCampoFiscal
} from './campos-fiscais';

describe('campos-fiscais', () => {
  const campo = (tipo: TipoCampoFiscal): CampoFiscal =>
    ({ nome: 'x', rotulo: 'X', tipo, opcoes: [{ valor: '1', rotulo: 'Não optante' }] });
  const daNota = GRUPOS_NOTA.flatMap(g => g.campos);

  it('should cover every field of the API once', () => {
    expect(daNota.map(c => c.nome).sort()).toEqual((Object.keys(DADOS_NOTA) as (keyof typeof DADOS_NOTA)[]).sort());
    const daConfiguracao = GRUPOS_CONFIGURACAO.flatMap(g => g.campos).map(c => c.nome as string);
    expect(daConfiguracao.sort()).toEqual(Object.keys(CONFIGURACAO_FISCAL).filter(c => c !== 'version').sort());
  });

  it('should give back to the API the same data it received', () => {
    expect(grupoParaApi(daNota, grupoParaFormulario(daNota, DADOS_NOTA)) as unknown).toEqual(DADOS_NOTA);
  });

  it('should remove masks and turn blanks into null', () => {
    expect(paraApi(campo('cpfCnpj'), '12.abc.345/01de-35')).toBe('12ABC34501DE35');
    expect(paraApi(campo('codigo'), '00.00.01')).toBe('000001');
    expect(paraApi(campo('telefone'), '(11) 99999-0000')).toBe('11999990000');
    expect(paraApi(campo('texto'), '  ')).toBeNull();
    expect(paraApi(campo('valor'), 0)).toBe(0);
    expect(paraApi(campo('simNao'), false)).toBeFalse();
  });

  it('should copy in the format of the portal', () => {
    expect(paraCopiar(campo('cpfCnpj'), '529.982.247-25')).toBe('52998224725');
    expect(paraCopiar(campo('cep'), '01001-000')).toBe('01001000');
    expect(paraCopiar(campo('data'), '2026-04-01')).toBe('01/04/2026');
    expect(paraCopiar(campo('valor'), 1234.5)).toBe('1234,50');
    expect(paraCopiar(campo('opcoes'), '1')).toBe('Não optante');
    expect(paraCopiar(campo('simNao'), false)).toBe('Não');
    expect(paraCopiar(campo('texto'), null)).toBe('');
  });

  it('should show masks, currency and a dash when reading', () => {
    expect(paraLeitura(campo('cpfCnpj'), '11222333000181')).toBe('11.222.333/0001-81');
    expect(paraLeitura(campo('valor'), 1234.5).replace(/\s/g, ' ')).toBe('R$ 1.234,50');
    expect(paraLeitura(campo('texto'), '')).toBe('—');
  });
});
