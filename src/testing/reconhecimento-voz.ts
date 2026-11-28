import { Provider } from '@angular/core';
import { EventoResultadoVoz, RECONHECIMENTO_VOZ, ReconhecimentoVoz } from '../app/shared/services/ditado.service';

/**
 * Web Speech API simulada para os specs do ditado (issue #314). Cada
 * `new` entra em `instancias`; os métodos `falar*`, `falhar` e `terminar`
 * disparam os eventos como o navegador faria.
 */
export class ReconhecimentoVozFalso implements ReconhecimentoVoz {
  static instancias: ReconhecimentoVozFalso[] = [];

  lang = '';
  continuous = false;
  interimResults = false;
  onresult: ((evento: EventoResultadoVoz) => void) | null = null;
  onerror: ((evento: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  iniciado = false;
  parado = false;
  abortado = false;

  constructor() {
    ReconhecimentoVozFalso.instancias.push(this);
  }

  static ultima(): ReconhecimentoVozFalso {
    return ReconhecimentoVozFalso.instancias[ReconhecimentoVozFalso.instancias.length - 1];
  }

  static limpar(): void {
    ReconhecimentoVozFalso.instancias = [];
  }

  start(): void {
    this.iniciado = true;
  }

  /** Como no navegador: parar entrega o que falta e depois dispara `end`. */
  stop(): void {
    this.parado = true;
    this.terminar();
  }

  abort(): void {
    this.abortado = true;
    this.terminar();
  }

  falarParcial(texto: string): void {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: false, 0: { transcript: texto } }] });
  }

  falarFinal(texto: string): void {
    this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: texto } }] });
  }

  falhar(codigo: string): void {
    this.onerror?.({ error: codigo });
  }

  terminar(): void {
    this.onend?.();
  }
}

/** Navegador com reconhecimento de voz, usando a API simulada. */
export function comReconhecimentoVoz(): Provider {
  ReconhecimentoVozFalso.limpar();
  return { provide: RECONHECIMENTO_VOZ, useValue: ReconhecimentoVozFalso };
}

/** Navegador sem reconhecimento de voz (ex.: Firefox): o botão não aparece. */
export function semReconhecimentoVoz(): Provider {
  return { provide: RECONHECIMENTO_VOZ, useValue: null };
}
