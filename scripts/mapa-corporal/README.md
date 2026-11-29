# Mapa corporal de dor — desenhos

Desenhos usados no mapa corporal de dor (FabioCarlesso/carlessopilatesfe#307, API FabioCarlesso/carlessopilatesapi#249).
Cada ponto guarda a `desenhoVersao` em que foi marcado e sempre abre sobre o desenho dessa versão, então as pastas
das versões antigas não podem ser apagadas.

## Versão 2 (atual, issue #313)

![Prévia das quatro vistas da v2](../../docs/imagens/mapa-corporal-v2.png)

- Arquivos: `public/mapa-corporal/v2/frente.png`, `costas.png`, `lateral-direita.png`, `lateral-esquerda.png`.
- Desenhos com a musculatura aparente, criados à mão pela clínica — fonte e licença em
  `public/mapa-corporal/v2/LICENCA.md`. Tratados por `preparar_v2.py`
  (`python3 scripts/mapa-corporal/preparar_v2.py <pasta-das-imagens> <pasta-de-saida>`): sem o rótulo, fundo
  transparente, PNG com paleta.
- Frente e costas com os braços abertos; nas laterais o braço fica ao longo do corpo.
- Tamanhos: frente 342×431, costas 336×433, laterais 82×433 (px).

## Versão 1 (issue #307)

![Prévia das quatro vistas da v1](../../docs/imagens/mapa-corporal-v1.png)

- Arquivos: `public/mapa-corporal/v1/frente.svg`, `costas.svg`, `lateral-direita.svg`, `lateral-esquerda.svg`.
- Desenho original do projeto, gerado por `gerar_corpo_v1.py` (`python3 scripts/mapa-corporal/gerar_corpo_v1.py <pasta-de-saida>`).
- Posição anatômica: braços levemente abertos e palmas para a frente; nas laterais o braço fica ao longo do corpo.
- Todas as vistas usam `viewBox="0 0 240 520"`.

Nas duas versões, lateral direita = figura olhando para a direita da imagem (o observador vê o lado direito do paciente).

## Contrato com os pontos de dor

- O ponto é gravado com `x` e `y` normalizados (0 a 1) em relação ao retângulo do desenho da vista e com a `vista`.
- Cada versão declara, em `VERSOES_DESENHO` (`src/app/core/models/ponto-dor.ts`), a extensão dos arquivos e o tamanho
  de cada vista. O contêiner do desenho usa essa proporção, então o ponto cai no mesmo lugar em qualquer tamanho de tela.
- A região aproximada mostrada na lista (`regiaoAproximada`, `src/app/shared/utils/mapa-corporal.ts`) tem faixas
  próprias por versão, nas unidades do arquivo.

## Como trocar os desenhos

1. Criar a pasta da versão nova (`public/mapa-corporal/v3/`) com os quatro arquivos, com os mesmos nomes, e registrar
   fonte e licença nela.
2. Declarar a versão em `VERSOES_DESENHO` (extensão e tamanho de cada vista) e escrever as faixas de região dela.
3. Mudar `DESENHO_VERSAO_ATUAL`. Os registros antigos continuam abrindo com a versão em que foram marcados.
