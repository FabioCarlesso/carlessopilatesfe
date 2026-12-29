import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { NotaFiscalEmitidaResponseDTO } from '../../../core/models/nfse-emitida';
import { PacienteResponseDTO } from '../../../core/models/paciente';
import { NfseEmitidaService } from '../../../core/services/nfse-emitida.service';
import { PacienteService } from '../../../core/services/paciente.service';
import { PacienteNfseEmitidaListComponent } from './paciente-nfse-emitida-list.component';
import { normalizarEspacos, provideLocalePtBr } from '../../../../testing/locale';

const mockPaciente: PacienteResponseDTO = {
  version: 0,
  id: 10,
  nome: 'Ana Silva',
  email: 'ana@email.com',
  cpf: '123.456.789-00',
  telefone: '(11) 99999-9999',
  dataNascimento: '1990-05-15',
  endereco: null,
  ativo: true,
  cpfNaNota: false,
  tomadorId: null,
  tomadorNome: null,
  tomadorCpfCnpj: null
};

const mockNota: NotaFiscalEmitidaResponseDTO = {
  id: 1,
  pacienteId: 10,
  nomePaciente: 'Ana Silva',
  competencia: '05/2026',
  numeroNota: '12345',
  dataEmissao: '2026-05-20',
  valor: 350,
  observacoes: 'Nota emitida no portal.',
  linkArquivo: null,
  dataCriacao: '2026-05-20T09:00:00',
  dataAtualizacao: null
};

const mockNotaAntiga: NotaFiscalEmitidaResponseDTO = {
  ...mockNota,
  id: 2,
  competencia: '04/2026',
  numeroNota: '11111',
  dataEmissao: '2026-04-18'
};

describe('PacienteNfseEmitidaListComponent', () => {
  let component: PacienteNfseEmitidaListComponent;
  let fixture: ComponentFixture<PacienteNfseEmitidaListComponent>;
  let pacienteServiceSpy: jasmine.SpyObj<PacienteService>;
  let nfseEmitidaServiceSpy: jasmine.SpyObj<NfseEmitidaService>;

  async function setup(
    notas: NotaFiscalEmitidaResponseDTO[] = [mockNota],
    pacienteId = '10'
  ) {
    pacienteServiceSpy = jasmine.createSpyObj('PacienteService', ['buscar']);
    nfseEmitidaServiceSpy = jasmine.createSpyObj('NfseEmitidaService', ['listarPorPaciente', 'salvar']);

    pacienteServiceSpy.buscar.and.returnValue(of(mockPaciente));
    nfseEmitidaServiceSpy.listarPorPaciente.and.returnValue(of(notas));

    await TestBed.configureTestingModule({
      imports: [PacienteNfseEmitidaListComponent, RouterTestingModule],
      providers: [
        provideLocalePtBr(),
        { provide: PacienteService, useValue: pacienteServiceSpy },
        { provide: NfseEmitidaService, useValue: nfseEmitidaServiceSpy },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ pacienteId }) } } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(PacienteNfseEmitidaListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('should render the nota value in Brazilian currency format', async () => {
    await setup([mockNota]);

    const valores = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.detail-item'))
      .filter(item => item.querySelector('.label')?.textContent?.trim() === 'Valor')
      .map(item => normalizarEspacos(item.querySelector('span:not(.label)')?.textContent).trim());
    expect(valores).toEqual(['R$ 350,00']);
  });

  it('should create and load patient and notas', async () => {
    await setup([mockNota]);

    expect(component).toBeTruthy();
    expect(pacienteServiceSpy.buscar).toHaveBeenCalledWith(10);
    expect(nfseEmitidaServiceSpy.listarPorPaciente).toHaveBeenCalledWith(10);
    expect(component.paciente).toEqual(mockPaciente);
    expect(component.notas).toEqual([mockNota]);
    expect(component.loading).toBeFalse();
    expect(component.erro).toBeNull();
  });

  it('should order notas by emission date descending and expose the latest', async () => {
    await setup([mockNotaAntiga, mockNota]);

    expect(component.notas[0]).toEqual(mockNota);
    expect(component.ultimaNota).toEqual(mockNota);
  });

  it('should break ties on equal emission dates by id descending', async () => {
    const mesmaData = { ...mockNota, id: 5, dataEmissao: '2026-05-20' };
    const mesmaDataAntiga = { ...mockNota, id: 3, dataEmissao: '2026-05-20' };

    await setup([mesmaDataAntiga, mesmaData]);

    expect(component.notas[0].id).toBe(5);
    expect(component.ultimaNota?.id).toBe(5);
  });

  it('should show empty state and null ultimaNota when no notas exist', async () => {
    await setup([]);

    expect(component.notas.length).toBe(0);
    expect(component.ultimaNota).toBeNull();
    expect(component.erro).toBeNull();
  });

  it('should display date-only values without timezone shift', async () => {
    await setup([mockNota]);

    const dateElement: HTMLElement | null = fixture.nativeElement.querySelector('.nfse-data');

    expect(dateElement?.textContent?.trim()).toBe('20/05/2026');
  });

  it('should set erro when patient loading fails', async () => {
    await setup([]);
    pacienteServiceSpy.buscar.and.returnValue(throwError(() => new Error('fail')));

    component.carregar();

    expect(component.erro).toBe('Erro ao carregar dados do paciente.');
    expect(component.loading).toBeFalse();
  });

  it('should set erro when notas loading fails', async () => {
    await setup([]);
    nfseEmitidaServiceSpy.listarPorPaciente.and.returnValue(throwError(() => new Error('fail')));

    component['carregarNotas']();

    expect(component.erro).toBe('Erro ao carregar NFSEs emitidas.');
    expect(component.loading).toBeFalse();
  });

  it('should set erro when pacienteId is invalid', async () => {
    await setup([], 'abc');

    expect(component.erro).toBe('Identificador inválido.');
    expect(pacienteServiceSpy.buscar).not.toHaveBeenCalled();
  });

  // Os cards usavam `--surface`, `--c-primary` e `--radius-lg`, que nunca foram
  // definidos em `_tokens.scss`: o fundo não era pintado, a borda de destaque caía
  // para `currentColor` (faixa creme de 4px no tema escuro) e o raio para `0`
  // (issue #213). O guard trava os nomes que existem de fato, no card da listagem
  // e no destaque da última nota, que é quem tem a borda esquerda.
  it('should paint the cards with real tokens in both themes', async () => {
    await setup([mockNota]);
    document.body.appendChild(fixture.nativeElement);
    const temaAnterior = document.documentElement.getAttribute('data-theme');

    try {
      const el = fixture.nativeElement as HTMLElement;
      const card = el.querySelector('.nfse-card') as HTMLElement;
      const destaque = el.querySelector('.ultima-nota') as HTMLElement;

      expect(getComputedStyle(card).borderRadius).toBe('8px');
      expect(getComputedStyle(destaque).borderRadius).toBe('8px');

      document.documentElement.setAttribute('data-theme', 'light');
      expect(getComputedStyle(card).backgroundColor).toBe('rgb(255, 255, 255)');
      expect(getComputedStyle(destaque).backgroundColor).toBe('rgb(255, 255, 255)');
      expect(getComputedStyle(destaque).borderLeftColor).toBe('rgb(55, 79, 108)');

      document.documentElement.setAttribute('data-theme', 'dark');
      expect(getComputedStyle(card).backgroundColor).toBe('rgb(24, 34, 48)');
      expect(getComputedStyle(destaque).backgroundColor).toBe('rgb(24, 34, 48)');
      expect(getComputedStyle(destaque).borderLeftColor).toBe('rgb(168, 188, 202)');
    } finally {
      if (temaAnterior === null) {
        document.documentElement.removeAttribute('data-theme');
      } else {
        document.documentElement.setAttribute('data-theme', temaAnterior);
      }
      document.body.removeChild(fixture.nativeElement);
    }
  });

  it('should offer the create CTA in the empty state (issue #146)', async () => {
    await setup([]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.empty-state__mensagem')?.textContent?.trim()).toBe('Nenhuma NFSE emitida cadastrada para este paciente.');
    const cta = el.querySelector('.empty-state__acoes a');
    expect(cta?.textContent?.trim()).toBe('Registrar NFSE');
    expect(cta?.getAttribute('href')).toBe('/pacientes/10/nfse-emitidas/nova');
  });

  describe('Abrir NFSE (issue #359)', () => {
    const comLink: NotaFiscalEmitidaResponseDTO = { ...mockNota, linkArquivo: 'https://drive.example.com/nota-12345.pdf' };

    function botoesAbrir(): HTMLAnchorElement[] {
      return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('.nfse-acoes a'))
        .filter(a => a.textContent?.trim() === 'Abrir NFSE');
    }

    it('should open the file in a new tab when the nota has a link', async () => {
      await setup([comLink]);

      const [botao] = botoesAbrir();
      expect(botao).toBeDefined();
      expect(botao.getAttribute('href')).toBe('https://drive.example.com/nota-12345.pdf');
      expect(botao.getAttribute('target')).toBe('_blank');
      expect(botao.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('should not show the button when the nota has no link', async () => {
      await setup([mockNota]);
      expect(botoesAbrir().length).toBe(0);
    });

    it('should show the button only on the notas that have a link', async () => {
      await setup([comLink, mockNotaAntiga]);
      expect(botoesAbrir().length).toBe(1);
    });
  });

  it('should edit the nota of a payment in its own screen (issue #366)', async () => {
    await setup([{ ...mockNota, pagamentoId: 7 }, mockNotaAntiga]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/notas-fiscais/pagamento/7"]')).not.toBeNull();
    expect(el.querySelector('a[href="/pacientes/10/nfse-emitidas/2/editar"]')).not.toBeNull();
  });

  it('should wrap a 50-digit nota number inside its own column', async () => {
    const chave = '3'.repeat(50);
    await setup([{ ...mockNota, numeroNota: chave }]);
    const el = fixture.nativeElement as HTMLElement;
    el.style.width = '400px';
    document.body.appendChild(el);
    try {
      const item = Array.from(el.querySelectorAll<HTMLElement>('.detail-item'))
        .find(i => i.querySelector('.label')?.textContent?.trim() === 'Número da nota')!;
      expect(getComputedStyle(item).overflowWrap).toBe('anywhere');
      expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
      expect(getComputedStyle(el.querySelector('.ultima-nota-valor')!).overflowWrap).toBe('anywhere');
    } finally {
      document.body.removeChild(el);
    }
  });
});
