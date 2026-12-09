import { CurrencyPipe, DatePipe } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { DIAS_SEMANA_LABEL, FREQUENCIA_LABEL, TIPO_LABEL } from '../../../core/models/plano';
import {
  PlanoSemCobranca,
  RelatorioPlanosSemCobrancaDTO,
  SITUACAO_COBRANCA_PLANO_LABEL,
  SituacaoCobrancaPlano
} from '../../../core/models/relatorio-planos-sem-cobranca';
import { RelatorioService } from '../../../core/services/relatorio.service';
import { CarregandoComponent } from '../../../shared/components/carregando/carregando.component';
import { extrairMensagemErro, extrairMensagemErroBlob } from '../../../shared/utils/api-error';
import { somarDias } from '../../../shared/utils/calendario';
import { baixarBlob } from '../../../shared/utils/file-download';
import { focarPrimeiroCampo } from '../../../shared/utils/form-focus';
import {
  DIAS_AVISO_RENOVACAO,
  DIAS_VENCIMENTO_COBRANCA,
  PreenchimentoRenovacao
} from '../../../shared/utils/renovacao-plano';

export const MENSAGEM_SEM_PERMISSAO_PLANOS_SEM_COBRANCA =
  'Você não tem permissão para acessar o relatório de planos sem cobrança.';

/** Teto da antecedência, o mesmo da API. */
export const LIMITE_DIAS_ANTECEDENCIA = 60;

export interface LinhaPlanoSemCobranca extends PlanoSemCobranca {
  descricaoPlano: string;
  /** Query params do formulário de pagamento, como os do "Renovar" do detalhe do paciente. */
  preenchimento: PreenchimentoRenovacao;
}

/**
 * Planos ativos sem cobrança vigente (issue #355): com a renovação manual, o que
 * a equipe ainda precisa lançar. Situação, ordem e totais vêm prontos da API
 * (carlessopilatesapi#292). "Lançar cobrança" só abre o formulário preenchido:
 * nada é gravado aqui.
 */
@Component({
  selector: 'app-planos-sem-cobranca-relatorio',
  imports: [CurrencyPipe, DatePipe, ReactiveFormsModule, RouterLink, CarregandoComponent],
  templateUrl: './planos-sem-cobranca-relatorio.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './planos-sem-cobranca-relatorio.component.scss'
})
export class PlanosSemCobrancaRelatorioComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly relatorioService = inject(RelatorioService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly limiteDias = LIMITE_DIAS_ANTECEDENCIA;
  readonly situacaoLabel = SITUACAO_COBRANCA_PLANO_LABEL;
  readonly situacoes = Object.entries(SITUACAO_COBRANCA_PLANO_LABEL) as [SituacaoCobrancaPlano, string][];

  readonly form = new FormGroup({
    dias: new FormControl<number | null>(DIAS_AVISO_RENOVACAO),
    situacao: new FormControl<SituacaoCobrancaPlano | null>(null)
  });

  relatorio: RelatorioPlanosSemCobrancaDTO | null = null;
  linhas: LinhaPlanoSemCobranca[] = [];
  loading = false;
  exportando = false;
  erro: string | null = null;
  erroDias: string | null = null;
  private consulta?: Subscription;

  ngOnInit(): void {
    this.consultar();
  }

  ngAfterViewInit(): void {
    focarPrimeiroCampo(this.host);
  }

  ngOnDestroy(): void {
    this.consulta?.unsubscribe();
  }

  /** O filtro de situação é recorte no cliente: não refaz a consulta nem muda os cartões. */
  get linhasFiltradas(): LinhaPlanoSemCobranca[] {
    const situacao = this.form.value.situacao;
    return situacao ? this.linhas.filter(linha => linha.situacao === situacao) : this.linhas;
  }

  consultar(): void {
    // Uma resposta atrasada não pode aparecer sob a antecedência digitada depois.
    this.consulta?.unsubscribe();
    this.loading = false;
    this.relatorio = null;
    this.linhas = [];
    this.erro = null;

    const dias = this.form.value.dias;
    if (typeof dias !== 'number' || !Number.isInteger(dias) || dias < 0 || dias > LIMITE_DIAS_ANTECEDENCIA) {
      this.erroDias = `Informe um número inteiro de 0 a ${LIMITE_DIAS_ANTECEDENCIA}.`;
      return;
    }

    this.erroDias = null;
    this.loading = true;
    this.consulta = this.relatorioService.relatorioPlanosSemCobranca(dias).subscribe({
      next: relatorio => {
        this.relatorio = relatorio;
        this.linhas = relatorio.planos.map(item => this.linha(item));
        this.loading = false;
      },
      error: (err: unknown) => {
        this.erro = this.semPermissao(err)
          ? MENSAGEM_SEM_PERMISSAO_PLANOS_SEM_COBRANCA
          : extrairMensagemErro(err, 'Erro ao carregar o relatório de planos sem cobrança.');
        this.loading = false;
      }
    });
  }

  /** Exporta a antecedência da consulta exibida, com todas as situações. */
  exportar(): void {
    if (!this.relatorio || this.exportando) return;

    const fallback = 'Erro ao exportar o relatório em Excel.';
    this.exportando = true;
    this.erro = null;
    this.relatorioService.exportarRelatorioPlanosSemCobranca(this.relatorio.dias).subscribe({
      next: response => {
        try {
          baixarBlob(response, 'relatorio-planos-sem-cobranca.xlsx');
        } catch {
          this.erro = fallback;
        } finally {
          this.exportando = false;
        }
      },
      error: (err: unknown) => {
        if (this.semPermissao(err)) {
          this.erro = MENSAGEM_SEM_PERMISSAO_PLANOS_SEM_COBRANCA;
          this.exportando = false;
          return;
        }
        // Na exportação o corpo do erro chega como Blob.
        void extrairMensagemErroBlob(err, fallback).then(mensagem => {
          this.erro = mensagem;
          this.exportando = false;
          this.cdr.markForCheck();
        });
      }
    });
  }

  private linha(item: PlanoSemCobranca): LinhaPlanoSemCobranca {
    const { plano, periodoInicioSugerido } = item;
    const partes = [TIPO_LABEL[plano.tipo], FREQUENCIA_LABEL[plano.frequenciaSemanal]];
    if (plano.diasSemana.length > 0) {
      partes.push(plano.diasSemana.map(dia => (DIAS_SEMANA_LABEL[dia] ?? dia).slice(0, 3)).join(', '));
    }
    if (plano.horario) {
      partes.push(plano.horario.slice(0, 5));
    }
    return {
      ...item,
      descricaoPlano: partes.join(' · '),
      preenchimento: {
        planoId: plano.id,
        valor: plano.valor,
        periodoInicio: periodoInicioSugerido,
        dataVencimento: somarDias(periodoInicioSugerido, DIAS_VENCIMENTO_COBRANCA)
      }
    };
  }

  /** O `403` chega aqui (`TRATA_403_LOCALMENTE`) para a tela explicar a falta de permissão. */
  private semPermissao(err: unknown): boolean {
    return err instanceof HttpErrorResponse && err.status === 403;
  }
}
