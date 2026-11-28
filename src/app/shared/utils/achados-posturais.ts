import { VISTA_POSTURAL_LABEL, VistaPostural } from '../../core/models/avaliacao-postural';
import { CampoOpcoesAvaliacao, CatalogoOpcoesAvaliacao, OpcaoAvaliacao } from '../../core/models/opcoes-avaliacao';

/**
 * Achados posturais por vista na análise postural (issue #315,
 * carlessopilatesapi#256). A lista de cada vista vem do catálogo
 * `GET /api/avaliacoes/opcoes` (`achadosPorVista`); o FE não repete nenhuma.
 */

/** Opções da vista no catálogo, ou `null` quando o catálogo não traz a vista (API anterior à #256). */
export function opcoesAchadosDaVista(
  catalogo: CatalogoOpcoesAvaliacao | null,
  vista: VistaPostural
): OpcaoAvaliacao[] | null {
  return catalogo?.achadosPorVista?.find(a => a.vista === vista)?.opcoes ?? null;
}

/**
 * Campo no formato do `app-seletor-opcoes` (seleção múltipla), para o checklist
 * reaproveitar os chips das opções pré-definidas da #306. `null` sem catálogo da vista.
 */
export function campoAchadosDaVista(
  catalogo: CatalogoOpcoesAvaliacao | null,
  vista: VistaPostural
): CampoOpcoesAvaliacao | null {
  const opcoes = opcoesAchadosDaVista(catalogo, vista);
  if (!opcoes) return null;
  return {
    campo: 'achados',
    rotulo: `Achados posturais (${VISTA_POSTURAL_LABEL[vista]})`,
    selecao: 'MULTIPLA',
    comResultado: false,
    opcoes
  };
}

/**
 * Separa os achados marcados entre os que a vista aceita e os que não aceita —
 * usado ao trocar a vista de uma análise ainda não criada. Sem a lista da vista,
 * nada é descartado (a API é quem valida).
 */
export function separarAchadosDaVista(
  catalogo: CatalogoOpcoesAvaliacao | null,
  vista: VistaPostural,
  achados: readonly string[]
): { mantidos: string[]; removidos: string[] } {
  const opcoes = opcoesAchadosDaVista(catalogo, vista);
  if (!opcoes) return { mantidos: [...achados], removidos: [] };
  const aceitos = new Set(opcoes.map(o => o.valor));
  return {
    mantidos: achados.filter(a => aceitos.has(a)),
    removidos: achados.filter(a => !aceitos.has(a))
  };
}

export interface AchadoExibido {
  valor: string;
  rotulo: string;
  /** Aposentado no catálogo ou fora dele: aparece porque o registro o tem. */
  antiga: boolean;
}

/**
 * Rótulos dos achados gravados, na ordem do catálogo. Sem catálogo os valores
 * aparecem como gravados, sem a marca de opção antiga, para nada sumir da tela.
 */
export function achadosExibidos(
  catalogo: CatalogoOpcoesAvaliacao | null,
  vista: VistaPostural,
  achados: readonly string[] | null | undefined
): AchadoExibido[] {
  const valores = achados ?? [];
  const lista = opcoesAchadosDaVista(catalogo, vista);
  const opcoes = lista ?? [];
  const porValor = new Map(opcoes.map((o, i) => [o.valor, { opcao: o, ordem: i }]));
  return [...valores]
    .sort((a, b) => (porValor.get(a)?.ordem ?? Infinity) - (porValor.get(b)?.ordem ?? Infinity))
    .map(valor => {
      const conhecido = porValor.get(valor)?.opcao;
      // Sem a lista da vista não dá para dizer se o achado foi aposentado.
      return { valor, rotulo: conhecido?.rotulo ?? valor, antiga: lista !== null && (!conhecido || !conhecido.ativa) };
    });
}

/** Texto curto dos rótulos ("Rotação cervical, Pé aduto") para avisos. */
export function rotulosAchados(catalogo: CatalogoOpcoesAvaliacao | null, achados: readonly string[]): string {
  const todos = catalogo?.achadosPorVista?.flatMap(a => a.opcoes) ?? [];
  const rotulo = new Map(todos.map(o => [o.valor, o.rotulo]));
  return achados.map(a => rotulo.get(a) ?? a).join(', ');
}
