import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import {
  MENSAGEM_SEM_PERMISSAO_PLANOS_SEM_COBRANCA,
  PlanosSemCobrancaRelatorioComponent
} from './planos-sem-cobranca-relatorio.component';
import { PlanoSemCobranca, RelatorioPlanosSemCobrancaDTO } from '../../../core/models/relatorio-planos-sem-cobranca';
import { RelatorioService } from '../../../core/services/relatorio.service';
import { normalizarEspacos, provideLocalePtBr } from '../../../../testing/locale';

const plano: PlanoSemCobranca['plano'] = {
  id: 10,
  tipo: 'MENSAL',
  frequenciaSemanal: 'DUAS_VEZES',
  diasSemana: ['MONDAY', 'WEDNESDAY'],
  horario: '08:00:00',
  valor: 590
};

const relatorio: RelatorioPlanosSemCobrancaDTO = {
  dias: 15,
  totais: { total: 3, semCobranca: 1, encerrados: 1, aEncerrar: 1, valorNaoLancado: 1180 },
  planos: [
    {
      paciente: { id: 1, nome: 'Zélia Nova', telefone: null },
      plano: { ...plano, diasSemana: [], horario: null },
      situacao: 'SEM_COBRANCA',
      periodoFim: null,
      diasRestantes: null,
      aulasRealizadas: null,
      aulasPacote: null,
      periodoInicioSugerido: '2026-12-01'
    },
    {
      paciente: { id: 2, nome: 'Bruno Lima', telefone: '(45) 99999-0000' },
      plano: { ...plano, id: 11 },
      situacao: 'ENCERRADO',
      periodoFim: '2026-12-05',
      diasRestantes: -3,
      aulasRealizadas: 8,
      aulasPacote: 8,
      periodoInicioSugerido: '2026-12-06'
    },
    {
      paciente: { id: 3, nome: 'Ana Souza', telefone: '(45) 98888-0000' },
      plano: { ...plano, id: 12 },
      situacao: 'A_ENCERRAR',
      periodoFim: '2026-12-25',
      diasRestantes: 0,
      aulasRealizadas: 0,
      aulasPacote: 8,
      periodoInicioSugerido: '2026-12-26'
    }
  ],
  geradoEm: '2026-12-08T10:00:00'
};

describe('PlanosSemCobrancaRelatorioComponent', () => {
  let fixture: ComponentFixture<PlanosSemCobrancaRelatorioComponent>;
  let component: PlanosSemCobrancaRelatorioComponent;
  let serviceSpy: jasmine.SpyObj<RelatorioService>;

  const el = () => fixture.nativeElement as HTMLElement;
  const limpar = (texto?: string | null) => normalizarEspacos(texto).trim();
  const texto = (seletor: string) => limpar(el().querySelector(seletor)?.textContent);
  const botaoExportar = () => el().querySelector<HTMLButtonElement>('.form-actions button[type="button"]')!;
  const nomes = () => Array.from(el().querySelectorAll('tbody .coluna-nome')).map(td => limpar(td.textContent));

  function digitarDias(valor: string): void {
    const campo = el().querySelector<HTMLInputElement>('#dias')!;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    campo.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  beforeEach(async () => {
    serviceSpy = jasmine.createSpyObj<RelatorioService>('RelatorioService', [
      'relatorioPlanosSemCobranca',
      'exportarRelatorioPlanosSemCobranca'
    ]);
    serviceSpy.relatorioPlanosSemCobranca.and.returnValue(of(relatorio));

    await TestBed.configureTestingModule({
      imports: [PlanosSemCobrancaRelatorioComponent],
      providers: [provideRouter([]), provideLocalePtBr(), { provide: RelatorioService, useValue: serviceSpy }]
    }).compileComponents();

    fixture = TestBed.createComponent(PlanosSemCobrancaRelatorioComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should query 15 days ahead on open and show the totals of the API', () => {
    expect(serviceSpy.relatorioPlanosSemCobranca).toHaveBeenCalledOnceWith(15);
    expect(texto('[data-card="sem-cobranca"] strong')).toBe('1');
    expect(texto('[data-card="encerrados"] strong')).toBe('1');
    expect(texto('[data-card="a-encerrar"] strong')).toBe('1');
    expect(texto('[data-card="valor"] strong')).toBe('R$ 1.180,00');
  });

  it('should list the plans in the order of the API, with the status in text and dashes without charges', () => {
    const linhas = Array.from(el().querySelectorAll('tbody tr')).map(tr =>
      Array.from(tr.querySelectorAll('td')).slice(0, 7).map(td => limpar(td.textContent))
    );

    expect(linhas).toEqual([
      ['Zélia Nova', '—', 'Mensal · 2x por semanaR$ 590,00', 'Sem cobrança', '—', '—', '—'],
      ['Bruno Lima', '(45) 99999-0000', 'Mensal · 2x por semana · Seg, Qua · 08:00R$ 590,00', 'Período encerrado',
        '05/12/2026', '-3', '8 de 8'],
      ['Ana Souza', '(45) 98888-0000', 'Mensal · 2x por semana · Seg, Qua · 08:00R$ 590,00', 'A encerrar',
        '25/12/2026', '0', '0 de 8']
    ]);
    expect(el().querySelector('tbody .coluna-nome a')?.getAttribute('href')).toBe('/pacientes/1');
  });

  it('should link "Lançar cobrança" to the payment form already filled in', () => {
    const links = Array.from(el().querySelectorAll('tbody a.btn')).map(a => a.getAttribute('href'));

    expect(links).toEqual([
      '/pagamentos/novo/1?planoId=10&valor=590&periodoInicio=2026-12-01&dataVencimento=2026-12-11',
      '/pagamentos/novo/2?planoId=11&valor=590&periodoInicio=2026-12-06&dataVencimento=2026-12-16',
      '/pagamentos/novo/3?planoId=12&valor=590&periodoInicio=2026-12-26&dataVencimento=2027-01-05'
    ]);
  });

  it('should query again when the days change, including zero', () => {
    digitarDias('0');

    expect(serviceSpy.relatorioPlanosSemCobranca.calls.allArgs()).toEqual([[15], [0]]);
    expect(component.erroDias).toBeNull();
  });

  for (const invalido of ['-1', '61', '1.5', '']) {
    it(`should show an error and not query for "${invalido}" days`, () => {
      digitarDias(invalido);

      expect(serviceSpy.relatorioPlanosSemCobranca).toHaveBeenCalledTimes(1);
      expect(texto('.dias-erro')).toBe('Informe um número inteiro de 0 a 60.');
      expect(el().querySelector('table')).toBeNull();
      expect(botaoExportar().disabled).toBeTrue();
    });
  }

  it('should ignore the late answer of a previous query', () => {
    const lenta$ = new Subject<RelatorioPlanosSemCobrancaDTO>();
    serviceSpy.relatorioPlanosSemCobranca.and.returnValue(lenta$);
    digitarDias('30');
    digitarDias('99');

    lenta$.next({ ...relatorio, dias: 30 });
    fixture.detectChanges();

    expect(component.relatorio).toBeNull();
    expect(component.loading).toBeFalse();
  });

  it('should filter by status on the client, keeping the cards', () => {
    component.form.patchValue({ situacao: 'ENCERRADO' });
    fixture.detectChanges();

    expect(nomes()).toEqual(['Bruno Lima']);
    expect(texto('[data-card="sem-cobranca"] strong')).toBe('1');
    expect(serviceSpy.relatorioPlanosSemCobranca).toHaveBeenCalledTimes(1);
  });

  it('should tell an empty filter from every plan being charged', () => {
    serviceSpy.relatorioPlanosSemCobranca.and.returnValue(of({ ...relatorio, planos: relatorio.planos.slice(0, 1) }));
    component.consultar();
    component.form.patchValue({ situacao: 'ENCERRADO' });
    fixture.detectChanges();
    expect(texto('.empty-state')).toBe('Nenhum plano com a situação escolhida.');

    serviceSpy.relatorioPlanosSemCobranca.and.returnValue(of({ ...relatorio, planos: [] }));
    component.consultar();
    fixture.detectChanges();
    expect(texto('.empty-state')).toBe('Todos os planos ativos têm cobrança vigente.');
  });

  it('should show the error instead of the empty list', () => {
    serviceSpy.relatorioPlanosSemCobranca.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    component.consultar();
    fixture.detectChanges();
    expect(texto('.alert-danger')).toBe(MENSAGEM_SEM_PERMISSAO_PLANOS_SEM_COBRANCA);

    serviceSpy.relatorioPlanosSemCobranca.and.returnValue(throwError(() => new Error('falha')));
    component.consultar();
    fixture.detectChanges();
    expect(texto('.alert-danger')).toBe('Erro ao carregar o relatório de planos sem cobrança.');
    expect(el().querySelector('.empty-state')).toBeNull();
    expect(component.loading).toBeFalse();
  });

  describe('exportação', () => {
    it('should export the days of the last query, ignoring unsubmitted edits, and block the button meanwhile', () => {
      const resposta$ = new Subject<HttpResponse<Blob>>();
      serviceSpy.exportarRelatorioPlanosSemCobranca.and.returnValue(resposta$);
      // Sem os stubs, o clique de download é real e grava o Blob falso em ~/Downloads.
      spyOn(window.URL, 'createObjectURL').and.returnValue('blob:relatorio');
      spyOn(window.URL, 'revokeObjectURL');
      const arquivos: string[] = [];
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        arquivos.push(this.download);
      });
      component.form.patchValue({ dias: 40, situacao: 'ENCERRADO' });

      component.exportar();
      fixture.detectChanges();
      expect(serviceSpy.exportarRelatorioPlanosSemCobranca).toHaveBeenCalledOnceWith(15);
      expect(botaoExportar().disabled).toBeTrue();

      resposta$.next(new HttpResponse({
        body: new Blob(['x']),
        headers: new HttpHeaders({ 'Content-Disposition': 'attachment; filename="planos.xlsx"' })
      }));
      fixture.detectChanges();
      expect(arquivos).toEqual(['planos.xlsx']);
      expect(botaoExportar().disabled).toBeFalse();
    });

    it('should show the failure without hiding the list', async () => {
      serviceSpy.exportarRelatorioPlanosSemCobranca.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 403 }))
      );
      component.exportar();
      expect(component.erro).toBe(MENSAGEM_SEM_PERMISSAO_PLANOS_SEM_COBRANCA);

      serviceSpy.exportarRelatorioPlanosSemCobranca.and.returnValue(throwError(() => new Error('falha')));
      component.exportar();
      for (let i = 0; i < 50 && component.exportando; i++) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      fixture.detectChanges();
      expect(texto('.alert-danger')).toBe('Erro ao exportar o relatório em Excel.');
      expect(nomes().length).toBe(3);
    });
  });
});
