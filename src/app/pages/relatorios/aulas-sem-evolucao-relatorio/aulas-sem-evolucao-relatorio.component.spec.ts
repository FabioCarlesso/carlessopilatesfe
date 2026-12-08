import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import {
  AulasSemEvolucaoRelatorioComponent,
  MENSAGEM_SEM_PERMISSAO_AULAS_SEM_EVOLUCAO
} from './aulas-sem-evolucao-relatorio.component';
import { RelatorioService } from '../../../core/services/relatorio.service';
import { ProfissionalService } from '../../../core/services/profissional.service';
import { ProfissionalPage } from '../../../core/models/profissional';
import { RelatorioAulasSemEvolucaoDTO, SituacaoAulaSemEvolucao } from '../../../core/models/relatorio-aulas-sem-evolucao';
import { periodoDoMesAtual } from '../../../shared/utils/indicadores';
import { normalizarEspacos, provideLocalePtBr } from '../../../../testing/locale';

const relatorio: RelatorioAulasSemEvolucaoDTO = {
  periodo: { inicio: '2026-10-01', fim: '2026-11-30' },
  filtros: { profissionalId: null, profissionalNome: null, situacao: null },
  resumo: {
    totalAulas: 3,
    totalConsideradas: 8,
    comEvolucao: 5,
    naoMarcadas: 2,
    realizadasSemEvolucao: 1,
    percentualEmDia: 62,
    porProfissional: [
      {
        profissionalId: 5,
        profissionalNome: 'Camila',
        quantidade: 2,
        totalConsideradas: 7,
        comEvolucao: 5,
        naoMarcadas: 1,
        realizadasSemEvolucao: 1,
        percentualEmDia: 71
      },
      {
        profissionalId: null,
        profissionalNome: 'Sem profissional',
        quantidade: 1,
        totalConsideradas: 1,
        comEvolucao: 0,
        naoMarcadas: 1,
        realizadasSemEvolucao: 0,
        percentualEmDia: 0
      }
    ]
  },
  aulas: [
    {
      aulaId: 11,
      data: '2026-10-05',
      horario: '08:00:00',
      pacienteId: 7,
      pacienteNome: 'Ana Souza',
      profissionalId: 5,
      profissionalNome: 'Camila',
      situacao: 'REALIZADA_SEM_EVOLUCAO',
      diasAtraso: 6
    },
    {
      aulaId: 12,
      data: '2026-10-06',
      horario: null,
      pacienteId: 8,
      pacienteNome: 'Bruno Lima',
      profissionalId: null,
      profissionalNome: null,
      situacao: 'NAO_MARCADA',
      diasAtraso: 1
    },
    {
      aulaId: 13,
      data: '2026-10-07',
      horario: '18:30:00',
      pacienteId: 7,
      pacienteNome: 'Ana Souza',
      profissionalId: 5,
      profissionalNome: 'Camila',
      situacao: 'NAO_MARCADA',
      diasAtraso: 0
    }
  ],
  geradoEm: '2026-11-25T10:00:00'
};

const profissionais = {
  content: [{ id: 5, nome: 'Camila' }],
  totalElements: 1,
  totalPages: 1,
  number: 0,
  size: 100
} as unknown as ProfissionalPage;

function arquivo(nome: string): HttpResponse<Blob> {
  return new HttpResponse({
    body: new Blob(['conteudo']),
    headers: new HttpHeaders({ 'Content-Disposition': `attachment; filename="${nome}"` })
  });
}

describe('AulasSemEvolucaoRelatorioComponent', () => {
  let fixture: ComponentFixture<AulasSemEvolucaoRelatorioComponent>;
  let component: AulasSemEvolucaoRelatorioComponent;
  let serviceSpy: jasmine.SpyObj<RelatorioService>;
  let profissionalSpy: jasmine.SpyObj<ProfissionalService>;

  const el = () => fixture.nativeElement as HTMLElement;
  const texto = (seletor: string) => normalizarEspacos(el().querySelector(seletor)?.textContent).trim();
  const consultar = (valores: {
    inicio: string;
    fim: string;
    profissionalId?: number | null;
    situacao?: SituacaoAulaSemEvolucao | null;
  }) => {
    component.form.setValue({ profissionalId: null, situacao: null, ...valores });
    component.consultar();
    fixture.detectChanges();
  };
  const botaoExportar = () =>
    el().querySelector<HTMLButtonElement>('.form-actions button[type="button"]')!;

  beforeEach(async () => {
    serviceSpy = jasmine.createSpyObj<RelatorioService>('RelatorioService', [
      'relatorioAulasSemEvolucao',
      'exportarRelatorioAulasSemEvolucao'
    ]);
    serviceSpy.relatorioAulasSemEvolucao.and.returnValue(of(relatorio));
    serviceSpy.exportarRelatorioAulasSemEvolucao.and.returnValue(of(arquivo('relatorio.xlsx')));
    profissionalSpy = jasmine.createSpyObj<ProfissionalService>('ProfissionalService', ['listar']);
    profissionalSpy.listar.and.returnValue(of(profissionais));

    await TestBed.configureTestingModule({
      imports: [AulasSemEvolucaoRelatorioComponent],
      providers: [
        provideRouter([]),
        provideLocalePtBr(),
        { provide: RelatorioService, useValue: serviceSpy },
        { provide: ProfissionalService, useValue: profissionalSpy }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AulasSemEvolucaoRelatorioComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should suggest the current month and query it without filters on open', () => {
    const { inicio, fim } = periodoDoMesAtual();

    expect(component.form.value).toEqual({ inicio, fim, profissionalId: null, situacao: null });
    expect(serviceSpy.relatorioAulasSemEvolucao).toHaveBeenCalledOnceWith(inicio, fim, {
      profissionalId: null,
      situacao: null
    });
  });

  it('should list the professionals in the filter and keep working when they fail to load', () => {
    const opcoes = Array.from(el().querySelectorAll('#profissionalId option')).map(o => o.textContent?.trim());
    expect(opcoes).toEqual(['Todos os profissionais', 'Camila']);

    profissionalSpy.listar.and.returnValue(throwError(() => new Error('falha')));
    component.carregarProfissionais();
    fixture.detectChanges();
    expect(component.erroProfissionais).toContain('profissionais');
    expect(el().querySelector('table')).toBeTruthy();
  });

  it('should show the totals of the API in the cards', () => {
    expect(texto('[data-card="pendentes"] strong')).toBe('3');
    expect(texto('[data-card="nao-marcadas"] strong')).toBe('2');
    expect(texto('[data-card="realizadas"] strong')).toBe('1');
    expect(texto('[data-card="em-dia"] strong')).toBe('5 de 8 (62%)');
  });

  it('should render the summary per professional in a table', () => {
    const linhas = Array.from(el().querySelectorAll('.tabela-resumo tbody tr')).map(tr =>
      Array.from(tr.querySelectorAll('td')).map(td => normalizarEspacos(td.textContent).trim())
    );

    expect(linhas).toEqual([
      ['Camila', '7', '5', '1', '1', '71%'],
      ['Sem profissional', '1', '0', '1', '0', '0%']
    ]);
    expect(el().querySelector('.tabela-resumo tr:last-child td')?.classList).toContain('sem-profissional');
    expect(component.percentual(null)).toBe('—');
  });

  it('should show each class with date, time, patient and professional, with placeholders for missing data', () => {
    const linhas = Array.from(el().querySelectorAll('.tabela-aulas tbody tr')).map(tr =>
      Array.from(tr.querySelectorAll('td')).slice(0, 6).map(td => normalizarEspacos(td.textContent).trim())
    );

    expect(linhas).toEqual([
      ['05/10/2026', '08:00', 'Ana Souza', 'Camila', 'Realizada sem evolução', '6 dias'],
      ['06/10/2026', '—', 'Bruno Lima', 'Sem profissional', 'Não marcada', '1 dia'],
      ['07/10/2026', '18:30', 'Ana Souza', 'Camila', 'Não marcada', 'hoje']
    ]);
    expect(texto('.linha-total')).toBe('Total (3)');
  });

  it('should link "Registrar evolução" to the atendimento of the class of the row', () => {
    const acoes = Array.from(el().querySelectorAll<HTMLAnchorElement>('tbody a.btn-outline'));

    expect(acoes.map(a => normalizarEspacos(a.textContent).trim())).toEqual([
      'Registrar evolução',
      'Registrar evolução',
      'Registrar evolução'
    ]);
    expect(acoes.map(a => a.getAttribute('href'))).toEqual([
      '/aulas/11/atendimento',
      '/aulas/12/atendimento',
      '/aulas/13/atendimento'
    ]);
    expect(acoes[0].getAttribute('aria-label')).toBe('Registrar evolução da aula de Ana Souza em 05/10/2026');
  });

  it('should link "Ver na agenda" to the week of the class only for the unmarked ones', () => {
    const links = Array.from(el().querySelectorAll<HTMLAnchorElement>('tbody a[href^="/agenda"]'));

    expect(links.map(a => a.getAttribute('href'))).toEqual(['/agenda?data=2026-10-06', '/agenda?data=2026-10-07']);
    expect(links[0].getAttribute('aria-label')).toBe('Ver na agenda a aula de Bruno Lima em 06/10/2026');
  });

  it('should send the status filter and keep the cards of the period', () => {
    const opcoes = Array.from(el().querySelectorAll('#situacao option')).map(o => o.textContent?.trim());
    expect(opcoes).toEqual(['Todas', 'Não marcada', 'Realizada sem evolução']);

    serviceSpy.relatorioAulasSemEvolucao.and.returnValue(of({ ...relatorio, aulas: relatorio.aulas.slice(0, 1) }));
    consultar({ inicio: '2026-10-01', fim: '2026-11-30', situacao: 'REALIZADA_SEM_EVOLUCAO' });

    expect(serviceSpy.relatorioAulasSemEvolucao).toHaveBeenCalledWith('2026-10-01', '2026-11-30', {
      profissionalId: null,
      situacao: 'REALIZADA_SEM_EVOLUCAO'
    });
    expect(texto('[data-card="pendentes"] strong')).toBe('3');
    expect(texto('.linha-total')).toBe('Total (1)');
  });

  it('should send the professional filter', () => {
    consultar({ inicio: '2026-10-01', fim: '2026-11-30', profissionalId: 5 });

    expect(serviceSpy.relatorioAulasSemEvolucao).toHaveBeenCalledWith('2026-10-01', '2026-11-30', {
      profissionalId: 5,
      situacao: null
    });
  });

  describe('tabela vazia', () => {
    const semLinhas = (resumo: Partial<RelatorioAulasSemEvolucaoDTO['resumo']>) => {
      serviceSpy.relatorioAulasSemEvolucao.and.returnValue(
        of({ ...relatorio, resumo: { ...relatorio.resumo, ...resumo }, aulas: [] })
      );
      consultar({ inicio: '2026-10-01', fim: '2026-11-30' });
      expect(el().querySelector('.tabela-aulas')).toBeNull();
      expect(el().querySelector('.alert-danger')).toBeNull();
    };

    it('should say everything is up to date when there were classes and none is pending', () => {
      semLinhas({ totalAulas: 0, naoMarcadas: 0, realizadasSemEvolucao: 0, comEvolucao: 8, percentualEmDia: 100 });

      expect(texto('.empty-state')).toBe('Todas as evoluções do período estão em dia.');
      expect(texto('[data-card="em-dia"] strong')).toBe('8 de 8 (100%)');
    });

    it('should not claim it is up to date, nor show a percentage, without classes in the period', () => {
      semLinhas({
        totalAulas: 0,
        totalConsideradas: 0,
        comEvolucao: 0,
        naoMarcadas: 0,
        realizadasSemEvolucao: 0,
        percentualEmDia: null,
        porProfissional: []
      });

      expect(texto('.empty-state')).toBe('Nenhuma aula aconteceu no período com os filtros informados.');
      expect(texto('[data-card="em-dia"] strong')).toBe('—');
      expect(el().querySelector('.tabela-resumo')).toBeNull();
    });

    it('should not claim it is up to date when the status filter hid the pending classes', () => {
      semLinhas({});

      expect(texto('.empty-state')).toBe('Nenhuma aula com a situação escolhida, mas há pendências em outra situação.');
    });
  });

  it('should block an inverted period and a period longer than the API limit', () => {
    serviceSpy.relatorioAulasSemEvolucao.calls.reset();

    consultar({ inicio: '2026-11-30', fim: '2026-11-01' });
    expect(texto('.periodo-erro')).toBe('A data inicial deve ser menor ou igual à data final.');
    expect(el().querySelector('#inicio')?.classList).toContain('is-invalid');

    consultar({ inicio: '2025-01-01', fim: '2026-11-30' });
    expect(component.erroPeriodo).toContain('366');

    expect(serviceSpy.relatorioAulasSemEvolucao).not.toHaveBeenCalled();
    expect(component.relatorio).toBeNull();
  });

  it('should show a permission message on 403 and the API detail on other errors', () => {
    serviceSpy.relatorioAulasSemEvolucao.and.returnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    consultar({ inicio: '2026-10-01', fim: '2026-11-30' });
    expect(texto('.alert-danger')).toBe(MENSAGEM_SEM_PERMISSAO_AULAS_SEM_EVOLUCAO);
    expect(component.loading).toBeFalse();

    serviceSpy.relatorioAulasSemEvolucao.and.returnValue(
      throwError(() => new HttpErrorResponse({ status: 400, error: { detail: 'Consulta por período limitada a 366 dias' } }))
    );
    consultar({ inicio: '2026-10-01', fim: '2026-11-30' });
    expect(texto('.alert-danger')).toBe('Consulta por período limitada a 366 dias');
  });

  it('should fall back to a friendly message on network failure', () => {
    serviceSpy.relatorioAulasSemEvolucao.and.returnValue(throwError(() => new Error('falha')));
    consultar({ inicio: '2026-10-01', fim: '2026-11-30' });

    expect(component.erro).toBe('Erro ao carregar o relatório de aulas sem evolução.');
  });

  describe('exportação', () => {
    /** `Blob.text()` resolve fora do controle do teste: espera a leitura do corpo terminar. */
    async function aguardarExportacao(): Promise<void> {
      for (let i = 0; i < 50 && component.exportando; i++) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      fixture.detectChanges();
    }

    it('should disable the button while generating the Excel and download with the API file name', () => {
      const resposta$ = new Subject<HttpResponse<Blob>>();
      serviceSpy.exportarRelatorioAulasSemEvolucao.and.returnValue(resposta$);
      spyOn(window.URL, 'createObjectURL').and.returnValue('blob:relatorio');
      spyOn(window.URL, 'revokeObjectURL');
      const cliques: string[] = [];
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        cliques.push(this.download);
      });
      consultar({ inicio: '2026-10-01', fim: '2026-11-30', profissionalId: 5, situacao: 'NAO_MARCADA' });

      component.exportar();
      fixture.detectChanges();

      expect(serviceSpy.exportarRelatorioAulasSemEvolucao).toHaveBeenCalledWith('2026-10-01', '2026-11-30', {
        profissionalId: 5,
        situacao: 'NAO_MARCADA'
      });
      expect(botaoExportar().disabled).toBeTrue();
      expect(normalizarEspacos(botaoExportar().textContent).trim()).toBe('Gerando Excel...');

      resposta$.next(arquivo('relatorio-aulas-sem-evolucao-2026-10-01-2026-11-30.xlsx'));
      resposta$.complete();
      fixture.detectChanges();

      expect(cliques).toEqual(['relatorio-aulas-sem-evolucao-2026-10-01-2026-11-30.xlsx']);
      expect(component.exportando).toBeFalse();
      expect(botaoExportar().disabled).toBeFalse();
    });

    it('should export the last successful query, not unsubmitted form edits', () => {
      // Sem os stubs, o clique de download é real e grava o Blob falso em ~/Downloads.
      spyOn(window.URL, 'createObjectURL').and.returnValue('blob:relatorio');
      spyOn(window.URL, 'revokeObjectURL');
      spyOn(HTMLAnchorElement.prototype, 'click');
      consultar({ inicio: '2026-10-01', fim: '2026-11-30', profissionalId: 5, situacao: 'NAO_MARCADA' });
      component.form.patchValue({ profissionalId: null, situacao: null, inicio: '2026-09-01' });

      component.exportar();

      expect(serviceSpy.exportarRelatorioAulasSemEvolucao).toHaveBeenCalledOnceWith('2026-10-01', '2026-11-30', {
        profissionalId: 5,
        situacao: 'NAO_MARCADA'
      });
    });

    it('should not export while there is no successful query on screen', () => {
      consultar({ inicio: '2026-11-30', fim: '2026-11-01' });
      component.exportar();
      expect(botaoExportar().disabled).toBeTrue();

      serviceSpy.relatorioAulasSemEvolucao.and.returnValue(throwError(() => new Error('falha')));
      consultar({ inicio: '2026-10-01', fim: '2026-11-30' });
      component.exportar();
      expect(botaoExportar().disabled).toBeTrue();

      expect(serviceSpy.exportarRelatorioAulasSemEvolucao).not.toHaveBeenCalled();
    });

    it('should show the API detail read from the Blob body when the export fails', async () => {
      const corpo = new Blob([JSON.stringify({ detail: 'Resultado acima de 5000 linhas' })], {
        type: 'application/problem+json'
      });
      serviceSpy.exportarRelatorioAulasSemEvolucao.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: corpo }))
      );

      component.exportar();
      await aguardarExportacao();

      expect(component.erro).toBe('Resultado acima de 5000 linhas');
      expect(component.exportando).toBeFalse();
    });

    it('should show friendly messages for a 403 and for an unreadable failure', async () => {
      serviceSpy.exportarRelatorioAulasSemEvolucao.and.returnValue(
        throwError(() => new HttpErrorResponse({ status: 403 }))
      );
      component.exportar();
      expect(component.erro).toBe(MENSAGEM_SEM_PERMISSAO_AULAS_SEM_EVOLUCAO);
      expect(component.exportando).toBeFalse();

      serviceSpy.exportarRelatorioAulasSemEvolucao.and.returnValue(throwError(() => new Error('falha')));
      component.exportar();
      await aguardarExportacao();
      expect(component.erro).toBe('Erro ao exportar o relatório em Excel.');
      expect(component.exportando).toBeFalse();
    });
  });
});
