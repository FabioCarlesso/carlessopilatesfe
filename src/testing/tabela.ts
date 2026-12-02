/**
 * Confere o padrão de tabela da issue #327 numa tela renderizada e devolve a
 * lista de problemas encontrados (vazia quando está tudo certo):
 *
 * - toda célula (`td`/`th`) de uma `.table` continua com `display: table-cell`:
 *   com `flex` ou `grid` ela deixa de empurrar a altura da linha, e os botões
 *   que quebram vazam por cima da linha seguinte (o bug da listagem de
 *   profissionais);
 * - as ações de cada linha ficam num `<div class="acoes">` dentro de um
 *   `<td class="acoes-cell">`, e nunca direto no `td`.
 *
 * Use com as linhas já renderizadas; `janela` é a do iframe quando a tela foi
 * montada com `renderizarEmViewport`.
 */
export function problemasNaTabela(raiz: HTMLElement, janela: Window = window): string[] {
  const problemas: string[] = [];
  raiz.querySelectorAll<HTMLTableElement>('table.table').forEach((tabela, t) => {
    tabela.querySelectorAll<HTMLTableCellElement>('td, th').forEach(celula => {
      const display = janela.getComputedStyle(celula).display;
      if (display !== 'table-cell' && display !== 'none') {
        problemas.push(`tabela ${t}: ${celula.tagName.toLowerCase()}.${celula.className} com display ${display}`);
      }
    });
    tabela.querySelectorAll<HTMLElement>('tbody .acoes').forEach(acoes => {
      const celula = acoes.parentElement;
      if (acoes.tagName !== 'DIV' || celula?.tagName !== 'TD' || !celula.classList.contains('acoes-cell')) {
        problemas.push(`tabela ${t}: .acoes fora do padrão td.acoes-cell > div.acoes (${acoes.tagName.toLowerCase()})`);
      }
    });
  });
  return problemas;
}
