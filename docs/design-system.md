# Design System

Tokens, nomenclatura, responsividade e tema da interface. As armadilhas descritas
aqui vieram de bugs em produção — as issues citadas explicam por que cada regra existe.

## Tokens e nomenclatura

Os arquivos de referência do Design System ficam em `assets/`, incluindo `Fundacao.html`, `Componentes.html`, `Marca.html`, `tokens.css` e os auxiliares React usados pelos protótipos. As páginas usam `DesignCanvas`, `DCSection`, `DCArtboard`, `BrowserWindow`, `Frame` e painel de tweaks próprios.

No Angular, os tokens foram migrados para `src/styles/_tokens.scss` e importados por `src/styles.scss`. O sistema usa `data-theme="light|dark"` e `data-density="default|compact|comfortable"` no `documentElement`, aplicado pelo `StylePreferencesService`.

A nomenclatura é **`--bg-*` para superfície, `--text-*` para texto, `--border-*` para borda, `--sp-*` para espaçamento e `--r-*` para raio** — nomes comuns de outros design systems (`--surface`, `--space-md`, `--radius-lg`, `--c-primary`) não existem aqui. Escrever um nome inexistente não quebra build, lint nem teste: `var(--inexistente)` sem fallback torna a declaração inválida no momento da computação e a propriedade cai para o valor herdado ou inicial (fundo transparente, `currentColor`, raio `0`), enquanto `var(--inexistente, 1rem)` renderiza pelo literal e escapa do tema escuro. Foi assim que quatro telas do prontuário e os badges de `/admin/usuarios` ficaram meses fora do padrão (issue #213). Por isso `npm run lint:tokens` (`scripts/lint-tokens.mjs`), encadeado em `npm run lint` e portanto executado tanto localmente quanto no job de lint da CI, valida que todo `var(--token)` de `src/` aponta para um token de `_tokens.scss` ou para uma variável declarada na **pasta** de quem o usa — o escopo é a pasta porque um componente é uma pasta aqui, e uma variável local pode nascer no `.scss` e ser consumida por um `[style.--x]` no `.html` irmão. O nome é conferido inclusive quando há fallback, e comentários são descartados antes da análise: sem isso, uma custom property escrita dentro de um bloco `/* */` passaria a valer como declaração e uma menção a `var(--x)` em comentário seria acusada como uso.

Componentes globais como botões, inputs, cards, badges, tabelas, paginação, alertas e diálogos consomem tokens semânticos de cor, tipografia, raio, sombra e densidade.

Ao ajustar um componente global dentro do SCSS de uma página, mexa apenas em como ele se **posiciona** no layout: `margin` (com os tokens `--sp-*`) e, quando a página precisar, `width` — é assim que `forbidden` e `aula-list` deixam os botões com largura total no mobile. Não sobrescreva as propriedades que montam o interior do componente — `display`, `padding`, `min-height`, `line-height` —, porque o SCSS da página ganha o atributo `[_ngcontent-*]` do encapsulamento emulado e vence o estilo global em especificidade. O `.btn`, por exemplo, é um `inline-flex` que centraliza o rótulo por `align-items`/`justify-content` e não tem padding vertical: trocar o `display` por `inline-block` desliga o contexto flex e joga o texto para o topo da borda (issue #199).

Pela mesma razão, em elemento que depende de `background-image` herdado do estilo global use `background-color:` e nunca a shorthand `background:` — a shorthand redefine *todas* as propriedades de fundo, e o `background-image` não declarado volta a `none`. Foi o que apagou a seta dos selects nos filtros das listagens e no `.form-control-sm` de `aula-list` (issue #200). Quando um campo precisa de um fundo desenhado, o desenho mora num token (`--select-chevron`) com uma versão por tema, porque a cor fica dentro do data URI do SVG e `url()` não interpola `var()`. E todo SVG usado como `background-image` precisa de `background-size` explícito: sem tamanho intrínseco declarado, o CSS o escala por *contain* até a altura do elemento.

> Os cards das listagens de reavaliações, sessões, NFSEs e planos de tratamento usavam `--surface`, `--c-primary` e `--radius-lg`, que **não existem** em `src/styles/_tokens.scss`: o fundo não era pintado, a borda de destaque caía para `currentColor` (uma faixa creme de 4px no tema escuro) e o raio para `0`. Corrigido na issue #213 — todos usam agora `--bg-elev` para a superfície elevada, `--text-brand` para o destaque (é o único token de marca com versão própria no tema escuro) e `--r-lg` para o raio, com guard de `getComputedStyle` nos specs e `npm run lint:tokens` barrando nomes inexistentes na CI. Use os mesmos nomes em card novo.

### Checkbox e marcação de estado do dia

O primeiro `input[type="checkbox"]` da aplicação nasceu no formulário de bloqueio de agenda (issue #135) e fixa o padrão: o campo fica num `.form-group--checkbox`, cujo `label` envolve a caixa e o texto — o rótulo passa a ser a própria linha clicável, em vez do bloco acima do campo —, com `18px` de lado para o alvo de toque do tablet da recepção e `accent-color: var(--text-brand)`. **Não** use `--primary` aqui: `--c-horizonte` é o mesmo nos dois temas, e a caixa marcada renderia cerca de 1,8:1 sobre `--bg-elev` no escuro, abaixo do piso de 3:1 da WCAG 1.4.11 para componentes de interface; `--text-brand` é o único token de marca com variante escura própria. Quando o checkbox governa outros campos (ali, "Bloquear o dia inteiro" esconde a faixa de horário), o estado desmarcado é que revela os campos — e eles são **desabilitados**, não apenas ocultados, para saírem do cálculo de validade do formulário.

Dia bloqueado na agenda usa a família âmbar: `--c-warning-bg` no fundo da célula e `--c-warning-text` no texto do motivo. O fundo sinaliza a célula inteira sem competir com as cores de situação dos chips — o bloqueio é uma condição do dia, não um evento dele —, e o motivo é escrito na célula porque cor sozinha não é sinal suficiente (WCAG 1.4.1); a frase completa fica no `title` e no `aria-label` da célula.

### Seletor de opções em chips

As opções pré-definidas da avaliação (issue #306) usam o componente `app-seletor-opcoes` (`shared/components/seletor-opcoes/`), e não um padrão novo de controle: o chip é o `<label>` que envolve o **input nativo**, que continua visível — checkbox na seleção múltipla, radio (mesmo `name` por grupo, com **Não informado** para limpar) na única. Assim teclado (Tab, Espaço, setas no grupo de radios), foco visível e leitor de tela vêm do navegador, sem `role` nem `tabindex` próprios. O grupo é um `fieldset` com `legend` no caption de `.form-group label`; o resultado do teste funcional é um `fieldset` aninhado com legenda visualmente oculta ("Resultado do teste Schober"). O chip segue a regra do checkbox: `18px`, `accent-color: var(--text-brand)` e alvo de `44px`; marcado, troca a borda para `--text-brand` e o fundo para `--bg-sunken` — o input marcado continua sendo o sinal principal, a cor só reforça (WCAG 1.4.1). Opção aposentada leva o texto "(opção antiga)" em `--text-secondary`, nunca só uma cor. Na leitura (`app-opcoes-avaliacao-resumo`), os valores são tags com borda `--border-default` e raio `--r-pill`, e o comparativo fica num bloco `--bg-sunken` com filete `--text-brand`.

### Faixas de largura total e cor de rótulo sobre fundo fixo

Telas que montam o próprio layout de ponta a ponta declaram `data: { layoutFluido: true }`
na rota. O `AppComponent` lê esse dado do nó mais profundo da árvore a cada `NavigationEnd`
e só então aplica (ou não) a classe `.container` ao `<main>` — sem isso, o `max-width: 1120px`
e o gutter vertical do contêiner cortariam as faixas de fundo no meio do viewport. A landing
de produto é a primeira e única tela assim (issue #244). O contorno alternativo, `width: 100vw`
com margem negativa, foi descartado porque `100vw` inclui a largura da barra de rolagem e
produz scroll horizontal no desktop. Dentro dessas telas, cada faixa repete `max-width: 1120px`
e o padding do `.container` num wrapper interno, exatamente como o `.navbar-inner` faz, para o
conteúdo permanecer alinhado à mesma coluna do resto do sistema. Os mixins ficam em
`pages/landing/_secao.scss`, e não em regra global, para o CSS acompanhar o componente
lazy-loaded em vez de pesar no `styles.css` de todas as telas.

**Rótulo sobre fundo que não muda com o tema não pode usar token que muda.** Essa é a regra
que a navbar já seguia com cores literais e que o `.btn-primary` violava: o fundo é
`--c-horizonte` (idêntico nos dois temas), mas o texto era `--c-cloud-dancer`, que o tema
escuro redefine para `#0e1620` — o rótulo caía para **2,16:1**, abaixo do piso de 4,5:1 da
WCAG 1.4.3, em todo botão primário do sistema. Hoje usa `--text-on-dark`, que é claro nos dois
temas (7,2:1 no claro, 6,9:1 no escuro) e, ao contrário de um literal, é conferido por
`lint:tokens`. O numeral dos passos da landing repetiu o mesmo erro sobre o mesmo fundo e
recebeu a mesma correção. Pelo mesmo motivo, o CTA sobre a faixa `--bg-headline` usa
`--c-branco` e `--c-azul-soft`, fixos, em vez das variantes de `--c-cloud-dancer`.

Quando o fundo **é** do tema, vale o oposto — o token precisa ter variante escura. O
`.btn-secondary` passou de `--c-horizonte` para `--text-brand`, saindo de ~2,2:1 para ~9,6:1
sobre o `--bg-app` escuro, e os accents de marca da landing (borda de hover dos cards, barra
dos números) trocaram `--border-brand` por `--text-brand`: aquele não tem variante escura e
rendia 1,9:1 sobre `--bg-elev`. A mesma armadilha vale para `--text-muted`, que rende 2,6:1
sobre `--bg-app` no tema **claro** — serve para texto acessório, não para conteúdo.

A landing abre uma **exceção consciente** à regra de não mexer no interior de componente
global: seus dois CTAs crescem em altura e respiro lateral, porque um botão de formulário é
pequeno demais para o papel. O que a regra protege continua intocado — o contexto flex que
centraliza o rótulo (issue #199) —, e a altura sai de `calc(var(--btn-h) + var(--sp-2))`, e não
de um valor cravado, para o botão continuar acompanhando `[data-density]`.

### Valores monetários e datas

Valores em reais saem do `CurrencyPipe` como `{{ valor | currency:'BRL' }}`, sem outros argumentos: o símbolo, as duas casas e o padrão brasileiro (`R$ 250,00`, `R$ 1.250,00`) vêm do `LOCALE_ID` `pt-BR` do `appConfig` (issue #254). Datas usam formato fixo (`date:'dd/MM/yyyy'`, `'dd/MM/yyyy HH:mm'`) e datas puras `yyyy-MM-dd` da API podem passar pelo `localDate`, que não converte fuso. **Não** passe locale ao pipe (`:'pt-BR'`, `:'pt'`): ele já é o da aplicação, e um argumento explícito vira uma segunda fonte a manter.

### Situação do atendimento da aula

A situação do atendimento (issue #303) usa as variantes globais de `.badge`, sem cor nova: **Sem atendimento** na badge neutra (`--bg-sunken`/`--text-secondary`), **Sem evolução** em `.badge--warning` (pendência do prontuário) e **Evoluída** em `.badge--success`; a classe e o texto saem de `shared/utils/atendimento.ts` (`SITUACAO_ATENDIMENTO_CLASSE`/`_LABEL`), e a página só posiciona a badge (`.badge-atendimento`, margem), como a do feriado. O texto é sempre escrito e a frase completa vai no `title` — cor não é o único sinal (WCAG 1.4.1). No chip da grade semanal da agenda, onde não cabe a badge, a aula realizada leva uma marca curta herdando a cor do chip — **✓** evoluída, **!** sem evolução —, explicada na legenda e escrita por extenso no `aria-label` do chip; a aula ainda não dada fica sem marca, para não repetir "sem atendimento" em toda a semana.

### Gráficos de proporção

Partes de um todo — pagamentos por status, aulas realizadas × agendadas, pacientes ativos × inativos — usam o componente compartilhado `app-grafico-proporcao` (`shared/components/grafico-proporcao/`), criado para o dashboard (issue #120). Ele desenha uma **rosca** (`tipo="rosca"`, SVG inline com um `<circle>` por fatia e `pathLength="100"`) ou uma **barra empilhada** (`tipo="barra"`, o padrão, feita em CSS), e recebe as partes como `SegmentoProporcao` (`chave`, `rotulo`, `valor`, `variante`). Os percentuais e a posição de cada fatia saem de `calcularProporcao`, em `shared/utils/grafico-proporcao.ts`, que arredonda pelo maior resto para a legenda sempre somar 100%.

A cor vem da **variante**, nunca de um literal: `marca` (`--text-brand`), `sucesso` (`--c-success-text`), `alerta` (`--c-warning-text`), `perigo` (`--c-danger-text`) e `neutro` (`--text-muted`) — todos com versão no tema escuro, onde `--c-success`/`--c-danger` ficariam em ~2:1 sobre `--bg-elev`. O trilho vazio é `--border-default`. O desenho é `aria-hidden`: o `figure` tem o `titulo` como nome acessível, e a legenda em `<ul>` escreve rótulo, valor e percentual de cada parte, inclusive as zeradas, porque cor sozinha não é informação (WCAG 1.4.1). Com total zero o trilho continua visível, sem fatia, e a frase de `textoVazio` explica o vazio. Na barra, um vão de 2px entre as partes deixa o trilho aparecer na fronteira, para partes vizinhas continuarem separáveis sem depender da cor.

### Mapa corporal de dor

O desenho do `app-mapa-corporal` (issue #307) tem cores próprias e fica claro nos dois temas, como a foto do simetrógrafo: o contêiner usa `--c-branco` e o desenho não muda com o tema (os PNGs da v2, issue #313, têm fundo transparente, então também ficariam legíveis sem ele). Por isso o ponto usa `--c-danger` — que não é clareado no tema escuro — com borda `--c-branco`, e a intensidade aparece no **tamanho** (raio de 6 a 12 unidades de um desenho de 520 de altura, sem intensidade = 8 — o tamanho acompanha a altura do corpo, igual numa vista larga e numa estreita) e na **opacidade** do vermelho (`color-mix` de 55% a 100% por faixa: leve 0–3, moderada 4–6, intensa 7–10). A cor não é o único sinal: a intensidade está também no `aria-label` do ponto e na lista textual. Como o ponto fica sobre esse fundo claro fixo, ele redefine `--focus-ring-color` para `--c-horizonte`. Os pontos são botões posicionados em porcentagem sobre o desenho, com área de toque ampliada por um pseudo-elemento. Como cada versão e vista tem a sua proporção (a frente da v2 é larga, a lateral é estreita), as vistas ficam lado a lado com a mesma altura, `--mapa-altura` (360px; 300px em `≤768px`), e a largura sai de `--mapa-proporcao`, que o componente põe em cada figura; num espaço mais estreito, como o cartão do comparativo (220px, com `min-width: 0` para o desenho largo não alargá-lo), o desenho encolhe mantendo a proporção. A figura tem largura mínima de 7,5rem para a legenda "Lateral esquerda" caber sob a lateral estreita.

### Estado de carregamento

Todo carregamento usa o componente compartilhado `app-carregando` (`shared/components/carregando/`, issue #147) — não escreva `<div class="loading">Texto</div>` à mão. O elemento raiz é `role="status"` com `aria-live="polite"`, para o leitor de tela anunciar o estado, e mantém a classe global `.loading` (padding e `--text-muted`). Duas variantes:

- `spinner` (padrão): anel em CSS puro (`--border-default` com o arco em `--text-brand`, ambos com versão no tema escuro) ao lado da `mensagem` visível. A mensagem padrão é **Carregando...**; mensagens contextuais vão pelo input, inclusive dinâmicas — os relatórios usam `[mensagem]="exportando… ? 'Gerando arquivo...' : 'Carregando...'"`.
- `skeleton`: `linhas` barras (padrão 5) com a altura de `--row-h`, reservando o espaço da tabela para reduzir o salto de layout; a mensagem fica visualmente oculta, só para o leitor de tela. Usada nas listagens principais (pacientes, profissionais e usuários). O preenchimento é `--border-subtle`, uma sobreposição translúcida que aparece nos dois temas — `--bg-sunken` quase não se distingue de `--bg-app`.

Com `prefers-reduced-motion: reduce` o spinner gira mais devagar e o skeleton fica estático.

### Estado vazio

Listagem sem linhas usa o componente compartilhado `app-empty-state` (`shared/components/empty-state/`, issue #146) — não escreva `<div class="empty-state">Texto</div>` à mão numa listagem. Ele recebe `mensagem` (obrigatória), `texto` opcional (explicação em `--fs-body-sm`, como a das aulas) e `variante`: `vazio` (padrão, ícone de caixa) ou `filtrado` (ícone de lupa, classe `empty-state--filtrado`). As ações entram por **content projection**, então a página continua dona da rota, do `(click)` e da regra de papel do botão: `btn-primary` para o CTA de criação, `btn-outline` para **Limpar filtros**.

O ícone é SVG inline em `--text-muted`, com `aria-hidden="true"` e `focusable="false"`. Mensagem e texto ficam num `role="status"`, e as ações ficam **fora** dele — região viva com controle interativo dentro é desaconselhada. Quando a tela já tem uma região viva descrevendo o mesmo resultado (o resumo de filtro do histórico de evoluções), passe `[anunciar]="false"`. A raiz mantém a classe global `.empty-state` (padding e centralização); o componente acrescenta a coluna centralizada com `gap: var(--sp-3)`, a mensagem em `--text-secondary` e o contêiner de ações com `wrap`, que some quando nada é projetado. Como o estilo é encapsulado no componente, regras `.empty-state` no SCSS da página não o alcançam.

### Responsividade

O layout é pensado também para uso em tablet na recepção. A navbar colapsa num menu (botão ☰) em telas `≤1024px`, cobrindo a faixa de tablet (retrato e paisagem) em que os links e ações não caberiam na barra — o breakpoint tem fonte única em `shared/utils/breakpoints.ts` (`DESKTOP_MIN_WIDTH`/`MEDIA_QUERY_COMPACTO`), consumida pelo `AppComponent`, que fecha o menu ao voltar para o desktop, pelo `MenuContaComponent`, que alterna entre dropdown e lista plana, e espelhada no media query de `styles.scss`. Acima desse limite a barra nunca quebra: marca, navegação e menu de conta são `flex: none` com `white-space: nowrap`, e a busca global é o único elemento elástico (`flex: 0 1 260px`, `min-width: 160px`), de modo que a pressão de espaço estreita o campo em vez de empilhar a barra em duas linhas (issue #219). O conteúdo da navbar fica num `.navbar-inner` que repete o `max-width: 1120px` e o padding do `.container`, alinhando marca e ações às mesmas colunas do conteúdo das páginas enquanto só a faixa de fundo sangra de ponta a ponta. As tabelas rolam horizontalmente dentro do contêiner (`.table-responsive`/`.table-wrap`) sem gerar scroll da página — e esse contêiner sinaliza o transbordo com sombras nas bordas, feitas de quatro camadas de `background-image`: duas tampas opacas com `background-attachment: local`, que rolam junto com a tabela, sobre duas sombras presas ao contêiner (`scroll`); sem transbordo as tampas cobrem as sombras e nada aparece, e por isso a tabela dentro do contêiner não pode ter fundo próprio (issue #164). Tabelas largas podem congelar a coluna que identifica a linha com a classe utilitária `.table-sticky-first-col` (usada nos relatórios) e anunciar o scroll com um `.table-scroll-hint`, visível apenas em `≤768px` — uma tabela que rola também em larguras maiores (como a do relatório de pacientes, issue #298, com `min-width` acima da largura útil do `.container` abaixo de 1120px) estende esse media query no SCSS da própria página. O separador da coluna congelada é um pseudo-elemento, não `border-right` nem `box-shadow` da célula: em tabela com `border-collapse: collapse` a borda pertence à tabela — o WebKit não a repinta na posição sticky — e o Chromium não pinta box-shadow de célula colapsada. Todo contêiner de tabela é `tabindex="0"` + `role="region"` com `aria-label`, para o teclado alcançar o scroll horizontal (WCAG 2.1.1) — em `aula-list` os atributos são condicionais, porque em `≤640px` a tabela vira cards e deixa de rolar. O foco desse contêiner usa o mesmo anel global descrito em [Acessibilidade](#acessibilidade-checklist-para-telas-novas). Além disso, os formulários passam de múltiplas colunas para uma coluna em `≤768px`, e botões de ação de linha e paginação usam alvo de toque de `≥44px` em `≤1024px`. Em `≤768px` a paginação das listagens (pacientes, profissionais e usuários) passa a um formato compacto de uma única linha — **Anterior / Página X de N / Próxima** —, ocultando a janela de páginas numeradas (mantida no desktop `≥769px`) para evitar quebra em várias linhas no mobile. Cabeçalho de linha (`<th scope="row">`, usado nas tabelas de `/relatorios/indicadores` para o leitor de tela anunciar o mês ou o profissional de cada valor) tem regra própria em `.table tbody th[scope="row"]`, que o devolve à aparência de célula comum: sem ela, herdaria a caixa alta, a fonte miúda e o fundo do cabeçalho de coluna. Linha com **mais de uma ação** usa o contêiner global `.table .acoes` (flex com `wrap` e `gap: var(--sp-2)`, e alvo de toque de 44px por `.table .acoes .btn`) — não crie classe própria para isso; em `aula-list`, onde a tabela vira cards em `≤640px`, o SCSS da página só acrescenta `flex-direction: column`, porque lado a lado os botões ficariam estreitos demais para o toque (issue #131). Tema e densidade são preservados em todas as larguras.

### Acessibilidade: checklist para telas novas

**Foco visível.** Todo controle interativo recebe o mesmo anel de foco de teclado por uma regra global `:focus-visible` em `styles.scss`, montada com os tokens `--focus-ring-color`, `--focus-ring-width` e `--focus-ring-offset` (issue #150). É um `outline` sólido, e não o `--shadow-focus`: com 18% de alfa aquele halo rende 1,32:1 sobre `--bg-app`, abaixo dos 3:1 da WCAG 1.4.11. A cor padrão é `--text-brand`, que tem variante escura (7,2:1 no claro, 9,7:1 no escuro). Sobre fundo fixo escuro — a navbar, a faixa `--bg-headline` da landing — o contêiner redefine `--focus-ring-color: var(--text-on-dark)`; painéis `--bg-elev` aninhados nele (o dropdown do menu de conta, o painel da busca) voltam a `--text-brand`. Campos `.form-control` mantêm o halo `--shadow-focus` no `:focus` do mouse e ganham o anel no `:focus-visible`. O `--shadow-focus` continua existindo como reforço, nunca como único indicador.

Antes de abrir PR de uma tela nova, confira:

- [ ] **Nome acessível em todo controle.** Campo com `<label for>`/`id` ou envolvido pelo `<label>`; controle sem texto visível (botão de ícone, select dentro de tabela) com `aria-label` — e, quando se repete por linha, com o contexto da linha: o select de profissional de `aula-list` diz "Profissional responsável pela aula de 05/05/2026 às 08:00", não só "Profissional". Cabeçalho de coluna não rotula campo.
- [ ] **Ícone decorativo com `aria-hidden="true"`.** Emoji, seta, `☰`, `✕` ou SVG que só enfeita um texto vizinho fica oculto do leitor de tela — sem isso ele anuncia "prancheta, Planos". Botão só com ícone leva `aria-label` e o glifo vai dentro dele sem precisar de mais nada; SVG informativo leva `role="img"` + `aria-label`.
- [ ] **Paginação.** Cada botão de página tem `aria-label="Página N"` e o atual, `aria-current="page"`; o contêiner é `role="navigation"` com `aria-label` próprio ("Paginação de pacientes"). Botões fora de `<form>` também levam `type="button"`.
- [ ] **Foco.** Não zere `outline` sem pôr outro indicador visível de contraste ≥3:1 no lugar; prefira não declarar foco nenhum e herdar o anel global. Se precisar de desenho próprio, use os tokens `--focus-ring-*`. Sobre fundo fixo escuro, redefina `--focus-ring-color` no contêiner. Confira com Tab nos dois temas.
- [ ] **Alcance por teclado.** Ação só em `<button>` ou `<a>` — nunca `(click)` em `div`/`span`. Contêiner de scroll horizontal com `tabindex="0"`, `role="region"` e `aria-label`. `input[type=file]` oculto e acionado por botão sai da tabulação (`tabindex="-1"`) mas mantém `aria-label`.
- [ ] **Cor não é o único sinal** (WCAG 1.4.1) e texto tem 4,5:1 sobre o fundo nos dois temas — veja as regras de token acima.
- [ ] **Estados anunciados.** Carregamento por `app-carregando`; mensagens de erro ligadas ao campo por `aria-describedby` e `aria-invalid`; avisos dinâmicos em `role="status"`/`aria-live`.
- [ ] **Imagem com `alt`** descritivo, ou `alt=""` se for decorativa.

A primeira passada de axe (issue #150) achou a mesma armadilha do `.btn-primary` na própria navbar: marca, links em hover, busca, botão de menu, contador de filtros das listagens e página atual da paginação escreviam `--c-cloud-dancer` sobre o `--c-horizonte` fixo e caíam para ~2:1 no tema escuro — hoje todos usam `--text-on-dark`. Ficaram de fora, para issue própria, contrastes que dependem de revisão da paleta: badges de status, rótulos `.label` em `--text-muted` do detalhe e dicas de formulário.

Uma passada com axe (extensão do navegador ou `@axe-core/cli`) nas telas alteradas pega a maior parte desses itens; foco e ordem de tabulação só se verificam navegando.

### Tema claro/escuro

O `StylePreferencesService` persiste a preferência de tema e densidade em `localStorage` (chave `carlesso.style-preferences`). No primeiro acesso, sem preferência salva, o tema inicial segue `prefers-color-scheme` do sistema operacional; depois disso a escolha do usuário tem prioridade e permanece após recarregar a página ou reabrir o sistema no mesmo navegador. O menu de conta da navbar e a tela de login expõem o controle **Tema claro/Tema escuro**, permitindo alternar o tema via `StylePreferencesService.toggleTheme()` antes ou depois da autenticação, com `aria-label` e `aria-pressed` para acessibilidade. O dark mode é definido inteiramente pelos tokens em `[data-theme="dark"]` — ao ajustar tokens, mantenha `src/styles/_tokens.scss` e `assets/tokens.css` em sincronia.
