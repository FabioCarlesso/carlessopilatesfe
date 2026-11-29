/**
 * Mapa corporal de dor (issue #307, API carlessopilatesapi#249).
 *
 * Cada ponto guarda a vista, a posição normalizada (0 a 1) em relação ao
 * retângulo do desenho daquela vista e a `desenhoVersao` em que foi marcado: um
 * registro antigo abre sempre sobre o desenho da versão dele.
 */
export type VistaCorporal = 'FRENTE' | 'COSTAS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA';

export const VISTAS_CORPORAIS: readonly VistaCorporal[] = ['FRENTE', 'COSTAS', 'LATERAL_DIREITA', 'LATERAL_ESQUERDA'];

export const VISTA_CORPORAL_LABEL: Record<VistaCorporal, string> = {
  FRENTE: 'Frente',
  COSTAS: 'Costas',
  LATERAL_DIREITA: 'Lateral direita',
  LATERAL_ESQUERDA: 'Lateral esquerda'
};

/** Nome do arquivo de cada vista em `public/mapa-corporal/v{versao}/`. */
export const VISTA_CORPORAL_ARQUIVO: Record<VistaCorporal, string> = {
  FRENTE: 'frente',
  COSTAS: 'costas',
  LATERAL_DIREITA: 'lateral-direita',
  LATERAL_ESQUERDA: 'lateral-esquerda'
};

/**
 * Versão do desenho usada pelos pontos novos (v2, issue #313). Trocar o desenho é
 * criar a pasta `public/mapa-corporal/v{n}/`, declarar a versão em
 * {@link VERSOES_DESENHO} e mudar esta constante — ver `scripts/mapa-corporal/README.md`.
 */
export const DESENHO_VERSAO_ATUAL = 2;

/** Limite de pontos por registro, igual ao da API (51 → `400`). */
export const MAX_PONTOS_DOR = 50;

/** Tamanho máximo da observação do ponto, igual ao da API. */
export const MAX_OBSERVACAO_PONTO_DOR = 200;

/** Tamanho do desenho de uma vista, nas unidades do arquivo (`viewBox` do SVG ou pixels do PNG). */
export interface DimensoesDesenho {
  largura: number;
  altura: number;
}

/** Uma versão do desenho: a extensão dos arquivos e o tamanho de cada vista. */
export interface VersaoDesenho {
  extensao: 'svg' | 'png';
  dimensoes: Record<VistaCorporal, DimensoesDesenho>;
}

const VIEWBOX_V1: DimensoesDesenho = { largura: 240, altura: 520 };

/**
 * Versões do desenho. A v1 (#307) é SVG com o mesmo `viewBox` 240×520 nas quatro
 * vistas; a v2 (#313) é PNG com musculatura aparente, braços abertos na frente e
 * nas costas e laterais estreitas, então cada vista tem a sua proporção.
 */
export const VERSOES_DESENHO: Readonly<Record<number, VersaoDesenho>> = {
  1: {
    extensao: 'svg',
    dimensoes: { FRENTE: VIEWBOX_V1, COSTAS: VIEWBOX_V1, LATERAL_DIREITA: VIEWBOX_V1, LATERAL_ESQUERDA: VIEWBOX_V1 }
  },
  2: {
    extensao: 'png',
    dimensoes: {
      FRENTE: { largura: 342, altura: 431 },
      COSTAS: { largura: 336, altura: 433 },
      LATERAL_DIREITA: { largura: 82, altura: 433 },
      LATERAL_ESQUERDA: { largura: 82, altura: 433 }
    }
  }
};

/** Versão declarada, ou a v1 para uma versão desconhecida (gravada por um front mais novo). */
export function versaoDesenho(versao: number): VersaoDesenho {
  return VERSOES_DESENHO[versao] ?? VERSOES_DESENHO[1];
}

export function dimensoesDesenho(versao: number, vista: VistaCorporal): DimensoesDesenho {
  return versaoDesenho(versao).dimensoes[vista];
}

export interface PontoDor {
  vista: VistaCorporal;
  x: number;
  y: number;
  desenhoVersao: number;
  intensidade: number | null;
  observacao: string | null;
}

export interface PontoDorDTO extends PontoDor {
  id: number;
}

export interface PontosDorRequestDTO {
  pontos: PontoDor[];
}

/** Registro do paciente de onde vêm os pontos: avaliação fisioterapêutica ou reavaliação. */
export type OrigemPontosDor = 'AVALIACAO' | 'REAVALIACAO';

/** Item de `GET /pacientes/{id}/pontos-dor`: só registros com pontos, do mais antigo ao mais recente. */
export interface PontosDorRegistroDTO {
  origem: OrigemPontosDor;
  registroId: number;
  data: string;
  pontos: PontoDorDTO[];
}
