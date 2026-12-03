import { problemasNaTabela } from './tabela';

describe('problemasNaTabela', () => {
  let raiz: HTMLElement;

  function montar(html: string): HTMLElement {
    raiz = document.createElement('div');
    raiz.innerHTML = html;
    document.body.appendChild(raiz);
    return raiz;
  }

  afterEach(() => raiz?.remove());

  it('should accept actions in a div inside td.acoes-cell', () => {
    montar(`<table class="table"><tbody><tr><td>Ana</td>
      <td class="acoes-cell"><div class="acoes"><button class="btn btn-sm">Ver</button></div></td>
    </tr></tbody></table>`);

    expect(problemasNaTabela(raiz)).toEqual([]);
  });

  it('should flag actions placed directly in the td (the #327 markup)', () => {
    montar(`<table class="table"><tbody><tr><td>Ana</td>
      <td class="acoes"><button class="btn btn-sm">Ver</button></td>
    </tr></tbody></table>`);

    expect(problemasNaTabela(raiz)).toEqual([
      'tabela 0: .acoes fora do padrão td.acoes-cell > div.acoes (td)'
    ]);
  });

  it('should keep a stray td.acoes as a table cell, thanks to the global guard', () => {
    montar(`<table class="table"><tbody><tr>
      <td class="acoes"><button class="btn btn-sm">Ver</button></td>
    </tr></tbody></table>`);

    const celula = raiz.querySelector('td') as HTMLElement;
    expect(getComputedStyle(celula).display).toBe('table-cell');
  });

  it('should flag a cell turned into a flex container', () => {
    montar(`<table class="table"><tbody><tr>
      <td style="display: flex">Ana</td>
    </tr></tbody></table>`);

    expect(problemasNaTabela(raiz)).toEqual(['tabela 0: td. com display flex']);
  });
});
