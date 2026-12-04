import { AulaResponseDTO } from '../../core/models/plano';
import { BloqueioAgendaResponseDTO } from '../../core/models/bloqueio-agenda';
import {
  aceitaConfirmacao,
  agruparPorHorario,
  contarConfirmacoes,
  descreverMarcacao,
  estudioFechado,
  linkWhatsApp,
  podeMarcarNaoVem,
  proximoDiaUtil,
  ROTULO_SEM_PROFISSIONAL_CONFIRMACAO
} from './confirmacao';
import { SEM_HORARIO } from './agenda-impressao';

// Dezembro de 2026: 03 qui, 04 sex, 05 sáb, 06 dom, 07 seg, 08 ter.
function aula(dados: Partial<AulaResponseDTO> & { id: number }): AulaResponseDTO {
  return {
    pacienteId: dados.id,
    pacienteNome: `Paciente ${dados.id}`,
    pagamentoId: 1,
    data: '2026-12-04',
    horario: '08:00:00',
    realizada: false,
    ...dados
  };
}

function bloqueio(dados: Partial<BloqueioAgendaResponseDTO>): BloqueioAgendaResponseDTO {
  return {
    id: 1,
    dataInicio: '2026-12-08',
    // Ocorrência expandida (`ocorrenciaComoBloqueio`): o próprio dia. `null` seria o recorrente sem fim.
    dataFim: '2026-12-08',
    horaInicio: null,
    horaFim: null,
    diaInteiro: true,
    motivo: 'Feriado',
    tipo: 'FERIADO',
    profissionalId: null,
    dataCriacao: '2026-12-01T10:00:00',
    dataAtualizacao: null,
    ...dados
  };
}

describe('confirmacao utils', () => {
  describe('proximoDiaUtil', () => {
    const nenhumFechado = () => false;

    it('na sexta, vai para o sábado quando há aula no sábado', () => {
      expect(proximoDiaUtil('2026-12-04', dia => dia === '2026-12-05', nenhumFechado)).toBe('2026-12-05');
    });

    it('na sexta sem aula no sábado, pula sábado e domingo e vai para a segunda', () => {
      expect(proximoDiaUtil('2026-12-04', () => false, nenhumFechado)).toBe('2026-12-07');
    });

    it('no sábado, vai para a segunda (pula o domingo)', () => {
      expect(proximoDiaUtil('2026-12-05', () => true, nenhumFechado)).toBe('2026-12-07');
    });

    it('num dia de semana comum, vai para o dia seguinte mesmo sem aula', () => {
      expect(proximoDiaUtil('2026-12-07', () => false, nenhumFechado)).toBe('2026-12-08');
    });

    it('na véspera de um feriado de dia inteiro, pula o feriado', () => {
      const feriados = [bloqueio({ dataInicio: '2026-12-08' })];
      expect(proximoDiaUtil('2026-12-07', () => true, dia => estudioFechado(feriados, dia))).toBe('2026-12-09');
    });

    it('feriado na segunda depois de uma sexta sem sábado vai para a terça', () => {
      const feriados = [bloqueio({ dataInicio: '2026-12-07', dataFim: '2026-12-07' })];
      expect(proximoDiaUtil('2026-12-04', () => false, dia => estudioFechado(feriados, dia))).toBe('2026-12-08');
    });

    it('devolve null quando a janela inteira está fechada', () => {
      expect(proximoDiaUtil('2026-12-04', () => true, () => true, 5)).toBeNull();
    });
  });

  describe('estudioFechado', () => {
    it('fecha com bloqueio do estúdio de dia inteiro', () => {
      expect(estudioFechado([bloqueio({})], '2026-12-08')).toBeTrue();
    });

    it('não fecha com bloqueio parcial do estúdio', () => {
      const parcial = bloqueio({ diaInteiro: false, horaInicio: '08:00:00', horaFim: '12:00:00' });
      expect(estudioFechado([parcial], '2026-12-08')).toBeFalse();
    });

    it('não fecha com bloqueio de dia inteiro de um fisio', () => {
      expect(estudioFechado([bloqueio({ profissionalId: 3 })], '2026-12-08')).toBeFalse();
    });

    it('não fecha outro dia', () => {
      expect(estudioFechado([bloqueio({})], '2026-12-09')).toBeFalse();
    });
  });

  describe('linkWhatsApp', () => {
    it('monta 55 + o telefone só com dígitos, sem texto', () => {
      expect(linkWhatsApp('(11) 98765-4321')).toBe('https://wa.me/5511987654321');
    });

    it('aceita o fixo com DDD', () => {
      expect(linkWhatsApp('11 3456-7890')).toBe('https://wa.me/551134567890');
    });

    it('não duplica o 55 de um número já gravado com o DDI', () => {
      expect(linkWhatsApp('+55 (11) 98765-4321')).toBe('https://wa.me/5511987654321');
    });

    it('descarta o zero à frente do DDD', () => {
      expect(linkWhatsApp('011 98765-4321')).toBe('https://wa.me/5511987654321');
    });

    it('devolve null sem telefone ou sem DDD', () => {
      expect(linkWhatsApp(null)).toBeNull();
      expect(linkWhatsApp('')).toBeNull();
      expect(linkWhatsApp('   ')).toBeNull();
      expect(linkWhatsApp('98765-4321')).toBeNull();
    });
  });

  describe('aceitaConfirmacao e podeMarcarNaoVem', () => {
    it('recusa a aula de feriado e a reservada', () => {
      expect(aceitaConfirmacao(aula({ id: 1, feriado: true }))).toBeFalse();
      expect(aceitaConfirmacao(aula({ id: 1, reservada: true }))).toBeFalse();
      expect(aceitaConfirmacao(aula({ id: 1 }))).toBeTrue();
    });

    it('"Não vem" só na aula não realizada, sem atendimento e ainda não marcada como ausência', () => {
      expect(podeMarcarNaoVem(aula({ id: 1 }))).toBeTrue();
      expect(podeMarcarNaoVem(aula({ id: 1, statusConfirmacao: 'CONFIRMADA' }))).toBeTrue();
      expect(podeMarcarNaoVem(aula({ id: 1, realizada: true }))).toBeFalse();
      expect(podeMarcarNaoVem(aula({ id: 1, sessaoId: 9 }))).toBeFalse();
      expect(podeMarcarNaoVem(aula({ id: 1, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REPOSICAO' }))).toBeFalse();
      expect(podeMarcarNaoVem(aula({ id: 1, feriado: true, realizada: true }))).toBeFalse();
    });
  });

  describe('contarConfirmacoes', () => {
    it('conta confirmadas, pendentes e ausências, fora feriado e reservada', () => {
      const contadores = contarConfirmacoes([
        aula({ id: 1, statusConfirmacao: 'CONFIRMADA' }),
        aula({ id: 2, statusConfirmacao: 'CONFIRMADA' }),
        aula({ id: 3 }),
        aula({ id: 4, statusConfirmacao: 'PENDENTE' }),
        aula({ id: 5, statusConfirmacao: 'NAO_VEM', desfechoAusencia: 'REALIZADA', realizada: true }),
        aula({ id: 6, feriado: true, realizada: true }),
        aula({ id: 7, reservada: true, realizada: true })
      ]);
      expect(contadores).toEqual({ confirmadas: 2, pendentes: 2, ausencias: 1 });
    });

    it('lista vazia zera tudo', () => {
      expect(contarConfirmacoes([])).toEqual({ confirmadas: 0, pendentes: 0, ausencias: 0 });
    });
  });

  describe('agruparPorHorario', () => {
    it('agrupa por horário e, dentro dele, por fisio na ordem do id, com o sem profissional por último', () => {
      const grupos = agruparPorHorario([
        aula({ id: 1, horario: '09:00:00', profissionalId: 2, profissionalNome: 'Camila', pacienteNome: 'Bruna' }),
        aula({ id: 2, horario: '08:00:00', profissionalId: null, pacienteNome: 'Zé' }),
        aula({ id: 3, horario: '08:00:00', profissionalId: 2, profissionalNome: 'Camila', pacienteNome: 'Ana' }),
        aula({ id: 4, horario: '08:00:00', profissionalId: 1, profissionalNome: 'Claudia', pacienteNome: 'Íris' }),
        aula({ id: 5, horario: '08:00:00', profissionalId: 1, profissionalNome: 'Claudia', pacienteNome: 'Beto' }),
        aula({ id: 6, horario: null, profissionalId: 1, profissionalNome: 'Claudia' })
      ]);
      expect(grupos.map(g => g.horario)).toEqual(['08:00', '09:00', SEM_HORARIO]);
      expect(grupos[0].profissionais.map(p => p.profissional)).toEqual([
        'Claudia',
        'Camila',
        ROTULO_SEM_PROFISSIONAL_CONFIRMACAO
      ]);
      expect(grupos[0].profissionais[0].aulas.map(a => a.pacienteNome)).toEqual(['Beto', 'Íris']);
    });
  });

  describe('descreverMarcacao', () => {
    it('diz quem confirmou e quando', () => {
      expect(
        descreverMarcacao({
          statusConfirmacao: 'CONFIRMADA',
          confirmacaoPor: 'recepcao@carlessopilates.com',
          confirmacaoEm: '2026-12-03T14:05:12'
        })
      ).toBe('Confirmada por recepcao@carlessopilates.com em 03/12 às 14:05');
    });

    it('descreve a ausência sem data quando ela não veio', () => {
      expect(descreverMarcacao({ statusConfirmacao: 'NAO_VEM', confirmacaoPor: null, confirmacaoEm: null }))
        .toBe('Ausência marcada');
    });

    it('pendente não tem marcação', () => {
      expect(descreverMarcacao({ statusConfirmacao: 'PENDENTE' })).toBeNull();
      expect(descreverMarcacao({})).toBeNull();
    });
  });
});
