import { TestBed } from '@angular/core/testing';
import { ReconhecimentoVozFalso, comReconhecimentoVoz, semReconhecimentoVoz } from '../../../testing/reconhecimento-voz';
import { DitadoService, OuvinteDitado } from './ditado.service';

function ouvinte(): jasmine.SpyObj<OuvinteDitado> {
  return jasmine.createSpyObj<OuvinteDitado>('OuvinteDitado', ['aoParcial', 'aoFinal', 'aoErro', 'aoEncerrar']);
}

describe('DitadoService', () => {
  describe('sem Web Speech API', () => {
    it('não é suportado e iniciar não faz nada', () => {
      TestBed.configureTestingModule({ providers: [semReconhecimentoVoz()] });
      const service = TestBed.inject(DitadoService);
      const dono = {};
      service.iniciar(dono, ouvinte());
      expect(service.suportado).toBeFalse();
      expect(service.donoAtivo()).toBeNull();
    });
  });

  describe('com Web Speech API', () => {
    let service: DitadoService;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [comReconhecimentoVoz()] });
      service = TestBed.inject(DitadoService);
    });

    it('configura o reconhecimento em português, contínuo e com resultados parciais', () => {
      service.iniciar({}, ouvinte());
      const rec = ReconhecimentoVozFalso.ultima();
      expect(service.suportado).toBeTrue();
      expect(rec.lang).toBe('pt-BR');
      expect(rec.continuous).toBeTrue();
      expect(rec.interimResults).toBeTrue();
      expect(rec.iniciado).toBeTrue();
    });

    it('entrega parciais e trechos finais ao ouvinte', () => {
      const o = ouvinte();
      service.iniciar({}, o);
      const rec = ReconhecimentoVozFalso.ultima();
      rec.falarParcial('dor no');
      expect(o.aoParcial).toHaveBeenCalledWith('dor no');
      rec.falarFinal('dor no ombro');
      expect(o.aoFinal).toHaveBeenCalledWith('dor no ombro');
      expect(o.aoParcial).toHaveBeenCalledWith('');
    });

    it('mantém um campo ditando por vez: iniciar outro encerra o anterior', () => {
      const primeiro = {};
      const segundo = {};
      const o1 = ouvinte();
      const o2 = ouvinte();
      service.iniciar(primeiro, o1);
      const rec1 = ReconhecimentoVozFalso.ultima();
      service.iniciar(segundo, o2);

      expect(rec1.abortado).toBeTrue();
      expect(o1.aoEncerrar).toHaveBeenCalledTimes(1);
      expect(service.donoAtivo()).toBe(segundo);

      rec1.falarFinal('atrasado');
      expect(o1.aoFinal).not.toHaveBeenCalled();
    });

    it('parar encerra a escuta e libera o dono', () => {
      const dono = {};
      const o = ouvinte();
      service.iniciar(dono, o);
      service.parar(dono);
      expect(ReconhecimentoVozFalso.ultima().parado).toBeTrue();
      expect(o.aoEncerrar).toHaveBeenCalled();
      expect(service.donoAtivo()).toBeNull();
    });

    it('parar com outro dono não interrompe quem está ditando', () => {
      const dono = {};
      service.iniciar(dono, ouvinte());
      service.parar({});
      expect(ReconhecimentoVozFalso.ultima().parado).toBeFalse();
      expect(service.donoAtivo()).toBe(dono);
    });

    it('repassa o código de erro e encerra quando o navegador termina', () => {
      const o = ouvinte();
      service.iniciar({}, o);
      const rec = ReconhecimentoVozFalso.ultima();
      rec.falhar('not-allowed');
      rec.terminar();
      expect(o.aoErro).toHaveBeenCalledWith('not-allowed');
      expect(o.aoEncerrar).toHaveBeenCalled();
      expect(service.donoAtivo()).toBeNull();
    });

    it('cancelar descarta a escuta do dono (tela fechada)', () => {
      const dono = {};
      const o = ouvinte();
      service.iniciar(dono, o);
      service.cancelar(dono);
      expect(ReconhecimentoVozFalso.ultima().abortado).toBeTrue();
      expect(service.donoAtivo()).toBeNull();
    });

    it('trata falha ao iniciar como erro', () => {
      const o = ouvinte();
      spyOn(ReconhecimentoVozFalso.prototype, 'start').and.throwError('ocupado');
      service.iniciar({}, o);
      expect(o.aoErro).toHaveBeenCalledWith('start-failed');
      expect(service.donoAtivo()).toBeNull();
    });
  });
});
