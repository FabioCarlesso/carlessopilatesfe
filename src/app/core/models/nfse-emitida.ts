export interface NotaFiscalEmitidaRequestDTO {
  pacienteId: number;
  competencia: string;
  dataEmissao: string;
  numeroNota?: string | null;
  valor?: number | null;
  observacoes?: string | null;
  linkArquivo?: string | null;
}

export interface NotaFiscalEmitidaResponseDTO {
  id: number;
  pacienteId: number;
  /** Preenchido, a nota é de um pagamento e abre em `/notas-fiscais/pagamento/:id`; nulo, é do registro manual. */
  pagamentoId?: number | null;
  nomePaciente: string;
  competencia: string;
  numeroNota: string | null;
  dataEmissao: string;
  valor: number | null;
  observacoes: string | null;
  linkArquivo: string | null;
  dataCriacao: string;
  dataAtualizacao: string | null;
}
