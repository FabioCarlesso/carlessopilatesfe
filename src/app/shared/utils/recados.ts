import { RecadoResponseDTO } from '../../core/models/recado';

/**
 * Filtro do quadro de recados por destinatário (issue #336): `'todos'`,
 * `'geral'` (só os sem destinatário) ou o id de um profissional.
 */
export type FiltroRecados = 'todos' | 'geral' | number;

/**
 * Recorte por destinatário, feito no cliente. O recado **geral** (sem
 * destinatário) aparece em todos os filtros — é o que a equipe inteira precisa
 * ler. Por isso o filtro não vai para a API: lá o `profissionalId` traz só os
 * recados daquele destinatário, sem os gerais.
 */
export function filtrarRecados(recados: readonly RecadoResponseDTO[], filtro: FiltroRecados): RecadoResponseDTO[] {
  if (filtro === 'todos') return [...recados];
  if (filtro === 'geral') return recados.filter(recado => recado.profissionalId === null);
  return recados.filter(recado => recado.profissionalId === null || recado.profissionalId === filtro);
}

/** A API recusa a exclusão de quem não é o autor nem `ADMIN` com `403`: o botão some antes. */
export function podeExcluirRecado(
  recado: Pick<RecadoResponseDTO, 'criadoPor'>,
  emailUsuario: string | null | undefined,
  admin: boolean
): boolean {
  if (admin) return true;
  if (!emailUsuario || !recado.criadoPor) return false;
  return recado.criadoPor.toLowerCase() === emailUsuario.toLowerCase();
}

/** `yyyy-MM-dd` → "09/12"; o ano só quando difere do ano de referência. */
export function formatarDiaCurto(iso: string | null | undefined, anoReferencia?: string): string {
  if (!iso) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const [, ano, mes, dia] = match;
  return anoReferencia && ano !== anoReferencia ? `${dia}/${mes}/${ano}` : `${dia}/${mes}`;
}

/** "recepcao@… em 04/12 às 14:05", para o autor e para quem resolveu. */
export function descreverAutoria(email: string | null | undefined, quando: string | null | undefined): string {
  const partes: string[] = [];
  if (email) partes.push(email);
  if (quando && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(quando)) {
    partes.push(`em ${quando.slice(8, 10)}/${quando.slice(5, 7)} às ${quando.slice(11, 16)}`);
  }
  return partes.join(' ');
}

/** Mais recentes primeiro: a aba Resolvidos é consulta, e o que importa é o que acabou de sair do quadro. */
export function ordenarResolvidos(recados: readonly RecadoResponseDTO[]): RecadoResponseDTO[] {
  return [...recados].sort((a, b) => (b.resolvidoEm ?? '').localeCompare(a.resolvidoEm ?? '') || b.id - a.id);
}

/**
 * Dia dos recados da agenda: o dia exibido na visão diária; na semana, hoje se
 * a semana o contém, senão o primeiro dia dela. O lembrete "adia" o recado até
 * a data, então olhar o último dia da semana anteciparia recados que ainda não
 * venceram.
 */
export function diaDosRecados(inicio: string, fim: string, hoje: string): string {
  return hoje >= inicio && hoje <= fim ? hoje : inicio;
}
