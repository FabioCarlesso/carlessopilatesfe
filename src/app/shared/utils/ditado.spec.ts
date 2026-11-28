import { acrescentarTranscricao, mensagemErroDitado } from './ditado';

describe('ditado (utils)', () => {
  describe('acrescentarTranscricao', () => {
    it('preenche o campo vazio com o trecho, começando em maiúscula', () => {
      expect(acrescentarTranscricao('', 'paciente relatou dor lombar')).toBe('Paciente relatou dor lombar');
      expect(acrescentarTranscricao(null, 'ok')).toBe('Ok');
      expect(acrescentarTranscricao(undefined, 'ok')).toBe('Ok');
    });

    it('acrescenta ao fim do texto existente, separado por espaço, sem substituir', () => {
      expect(acrescentarTranscricao('Dor ao agachar', 'melhorou com alongamento'))
        .toBe('Dor ao agachar melhorou com alongamento');
    });

    it('não duplica o espaço quando o texto já termina em espaço ou quebra de linha', () => {
      expect(acrescentarTranscricao('Dor ', 'leve')).toBe('Dor leve');
      expect(acrescentarTranscricao('Linha 1\n', 'linha dois')).toBe('Linha 1\nLinha dois');
    });

    it('começa com maiúscula depois de ponto final, exclamação ou interrogação', () => {
      expect(acrescentarTranscricao('Sem dor.', 'boa evolução')).toBe('Sem dor. Boa evolução');
      expect(acrescentarTranscricao('Melhorou?', 'sim')).toBe('Melhorou? Sim');
      expect(acrescentarTranscricao('Ótimo!  ', 'segue')).toBe('Ótimo!  Segue');
    });

    it('normaliza espaços do trecho e ignora trecho vazio', () => {
      expect(acrescentarTranscricao('A', '  b   c  ')).toBe('A b c');
      expect(acrescentarTranscricao('Texto', '   ')).toBe('Texto');
    });
  });

  describe('mensagemErroDitado', () => {
    it('não mostra erro quando a própria aplicação aborta a escuta', () => {
      expect(mensagemErroDitado('aborted')).toBeNull();
    });

    it('explica a permissão negada do microfone', () => {
      expect(mensagemErroDitado('not-allowed')).toContain('Permissão do microfone negada');
      expect(mensagemErroDitado('service-not-allowed')).toContain('Permissão do microfone negada');
    });

    it('tem mensagem própria para microfone ausente, rede e silêncio', () => {
      expect(mensagemErroDitado('audio-capture')).toBe('Nenhum microfone encontrado.');
      expect(mensagemErroDitado('network')).toContain('Sem conexão');
      expect(mensagemErroDitado('no-speech')).toContain('Nenhuma fala detectada');
      expect(mensagemErroDitado('language-not-supported')).toContain('português');
    });

    it('cai numa mensagem genérica para códigos desconhecidos', () => {
      expect(mensagemErroDitado('qualquer-coisa')).toContain('Não foi possível usar o ditado');
    });
  });
});
