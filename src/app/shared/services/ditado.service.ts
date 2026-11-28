import { DOCUMENT } from '@angular/common';
import { Injectable, InjectionToken, NgZone, inject, signal } from '@angular/core';
import { IDIOMA_DITADO } from '../utils/ditado';

/**
 * Recorte da Web Speech API usado pelo ditado. Declarado aqui porque o
 * `lib.dom` do TypeScript não traz o `SpeechRecognition` (só o Chrome e o
 * Safari o expõem, e com prefixo `webkit`).
 */
export interface ReconhecimentoVoz {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((evento: EventoResultadoVoz) => void) | null;
  onerror: ((evento: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface EventoResultadoVoz {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

export type ConstrutorReconhecimentoVoz = new () => ReconhecimentoVoz;

/** O que o campo que está ditando recebe do reconhecimento. */
export interface OuvinteDitado {
  /** Texto ainda provisório da fala em andamento (substitui o parcial anterior). */
  aoParcial(texto: string): void;
  /** Trecho confirmado, para acrescentar ao campo. */
  aoFinal(texto: string): void;
  /** Código do `SpeechRecognitionErrorEvent` (`not-allowed`, `network`…). */
  aoErro(codigo: string): void;
  /** A escuta terminou: pelo botão, por silêncio, por erro ou porque outro campo começou. */
  aoEncerrar(): void;
}

/**
 * Construtor do reconhecimento de voz do navegador (`SpeechRecognition` ou
 * `webkitSpeechRecognition`), ou `null` sem suporte. Token para os specs
 * trocarem pela API simulada.
 */
export const RECONHECIMENTO_VOZ = new InjectionToken<ConstrutorReconhecimentoVoz | null>('RECONHECIMENTO_VOZ', {
  providedIn: 'root',
  factory: () => obterConstrutor(inject(DOCUMENT).defaultView)
});

interface SessaoDitado {
  dono: object;
  reconhecimento: ReconhecimentoVoz;
  ouvinte: OuvinteDitado;
}

/**
 * Ponto único do ditado por voz (issue #314). Garante **um campo ditando por
 * vez**: iniciar num campo encerra a escuta do anterior. Sem Web Speech API no
 * navegador (Firefox, por exemplo), `suportado` é `false` e o botão não aparece.
 *
 * No Chrome o áudio é processado pelo serviço de reconhecimento do Google; nada
 * é gravado nem enviado à API do estúdio.
 */
@Injectable({ providedIn: 'root' })
export class DitadoService {
  private readonly zone = inject(NgZone);
  private readonly construtor = inject(RECONHECIMENTO_VOZ);
  private sessao: SessaoDitado | null = null;
  private readonly donoAtivoSignal = signal<object | null>(null);

  /** `true` quando o navegador oferece reconhecimento de voz. */
  readonly suportado = this.construtor !== null;
  /** Quem está ditando agora (o componente do campo), ou `null`. */
  readonly donoAtivo = this.donoAtivoSignal.asReadonly();

  /** Começa a ditar para `dono`, encerrando antes qualquer outro campo. */
  iniciar(dono: object, ouvinte: OuvinteDitado): void {
    if (!this.construtor) return;
    this.encerrarSessao();

    const reconhecimento = new this.construtor();
    reconhecimento.lang = IDIOMA_DITADO;
    reconhecimento.continuous = true;
    reconhecimento.interimResults = true;

    const sessao: SessaoDitado = { dono, reconhecimento, ouvinte };
    reconhecimento.onresult = evento => this.zone.run(() => this.aoResultado(sessao, evento));
    reconhecimento.onerror = evento => this.zone.run(() => {
      if (this.sessao === sessao) ouvinte.aoErro(evento.error);
    });
    reconhecimento.onend = () => this.zone.run(() => {
      if (this.sessao !== sessao) return;
      this.sessao = null;
      this.donoAtivoSignal.set(null);
      ouvinte.aoEncerrar();
    });

    this.sessao = sessao;
    this.donoAtivoSignal.set(dono);
    try {
      reconhecimento.start();
    } catch {
      // `start()` lança se o serviço já estiver em uso; trata como erro genérico.
      this.encerrarSessao();
      ouvinte.aoErro('start-failed');
    }
  }

  /** Para a escuta de `dono` (ou a atual, sem argumento). O trecho já falado ainda chega. */
  parar(dono?: object): void {
    if (!this.sessao || (dono && this.sessao.dono !== dono)) return;
    this.sessao.reconhecimento.stop();
  }

  /** Encerra de imediato a escuta de `dono`, descartando o que não foi confirmado (tela fechada). */
  cancelar(dono: object): void {
    if (this.sessao?.dono === dono) this.encerrarSessao();
  }

  private aoResultado(sessao: SessaoDitado, evento: EventoResultadoVoz): void {
    if (this.sessao !== sessao) return;
    let parcial = '';
    for (let i = evento.resultIndex; i < evento.results.length; i++) {
      const resultado = evento.results[i];
      const texto = resultado[0].transcript;
      if (resultado.isFinal) {
        sessao.ouvinte.aoFinal(texto);
      } else {
        parcial += texto;
      }
    }
    sessao.ouvinte.aoParcial(parcial.trim());
  }

  private encerrarSessao(): void {
    const anterior = this.sessao;
    if (!anterior) return;
    this.sessao = null;
    this.donoAtivoSignal.set(null);
    anterior.reconhecimento.onresult = null;
    anterior.reconhecimento.onerror = null;
    anterior.reconhecimento.onend = null;
    anterior.reconhecimento.abort();
    anterior.ouvinte.aoEncerrar();
  }
}

function obterConstrutor(janela: (Window & typeof globalThis) | null): ConstrutorReconhecimentoVoz | null {
  if (!janela) return null;
  const comVoz = janela as unknown as {
    SpeechRecognition?: ConstrutorReconhecimentoVoz;
    webkitSpeechRecognition?: ConstrutorReconhecimentoVoz;
  };
  return comVoz.SpeechRecognition ?? comVoz.webkitSpeechRecognition ?? null;
}
