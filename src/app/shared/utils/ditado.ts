/**
 * Regras do ditado por voz (issue #314) que não dependem do DOM: como o trecho
 * reconhecido entra no campo e que mensagem cada erro da Web Speech API mostra.
 */

/** Idioma pedido ao reconhecimento de voz do navegador. */
export const IDIOMA_DITADO = 'pt-BR';

/**
 * Acrescenta o trecho ditado ao fim do texto do campo — o ditado **nunca**
 * substitui o que já estava escrito.
 *
 * - Separa com um espaço quando o texto atual não termina em espaço ou quebra de linha.
 * - Começa com maiúscula quando o campo está vazio ou a frase anterior terminou
 *   (`.`, `!`, `?` ou quebra de linha): o reconhecimento devolve tudo em minúsculas.
 * - Trecho vazio (só espaços) devolve o texto atual sem mudança.
 */
export function acrescentarTranscricao(atual: string | null | undefined, trecho: string): string {
  const texto = atual ?? '';
  const novo = trecho.trim().replace(/\s+/g, ' ');
  if (!novo) return texto;

  const semEspacoFinal = texto.replace(/[ \t]+$/, '');
  const iniciaFrase = semEspacoFinal === '' || /[.!?\n]$/.test(semEspacoFinal);
  const trechoFinal = iniciaFrase ? novo.charAt(0).toLocaleUpperCase('pt-BR') + novo.slice(1) : novo;

  if (texto === '') return trechoFinal;
  const separador = /\s$/.test(texto) ? '' : ' ';
  return texto + separador + trechoFinal;
}

/**
 * Mensagem visível para o código de erro do `SpeechRecognitionErrorEvent`.
 * `aborted` é o próprio sistema encerrando a escuta (outro campo começou a
 * ditar, a tela foi fechada) e não é erro para quem usa: devolve `null`.
 */
export function mensagemErroDitado(codigo: string): string | null {
  switch (codigo) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Permissão do microfone negada. Libere o microfone nas configurações do navegador para ditar.';
    case 'audio-capture':
      return 'Nenhum microfone encontrado.';
    case 'network':
      return 'Sem conexão com o serviço de reconhecimento de voz. Verifique a internet e tente de novo.';
    case 'no-speech':
      return 'Nenhuma fala detectada. Toque no microfone e fale de novo.';
    case 'language-not-supported':
      return 'O navegador não reconhece fala em português.';
    default:
      return 'Não foi possível usar o ditado agora. Tente de novo.';
  }
}
