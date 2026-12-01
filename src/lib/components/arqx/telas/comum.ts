// ARQx — o que as quatro telas usam e que dá para testar sem navegador: qual ferramenta a URL
// abriu, os textos que mudam com a ferramenta e com a quantidade ("Sai 1 PDF com 12 páginas"),
// a ferramenta certa quando o arquivo errado entra, o aviso antes de sair da tela e o motor
// carregado sob demanda. Testado em comum.test.ts.

import { FERRAMENTAS_ARQX } from '$lib/arqx/ferramentas';
import { formatarBytes, limites, type Limites, type TipoArquivo } from '$lib/arqx/arquivos';
import type { StatusSessao } from '$lib/arqx/sessao.svelte';
import type { FerramentaId, TipoDeSaida } from '$lib/arqx/tipos';

/** Qual ferramenta está aberta, pelo caminho da URL ("/dtools/arqx/juntar" → "juntar"). */
export function ferramentaDaRota(caminho: string, base: string): FerramentaId | 'inicio' {
	const raiz = base.replace(/\/+$/, '');
	const resto = caminho.replace(/\/+$/, '');
	if (!resto.startsWith(`${raiz}/`)) return 'inicio';
	const trecho = resto.slice(raiz.length + 1).split('/')[0];
	return FERRAMENTAS_ARQX.find((f) => f.rota === trecho)?.id ?? 'inicio';
}

/** "1 página", "12 páginas", "1.200 páginas". */
export function plural(n: number, um: string, varios: string): string {
	return `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;
}

// ---- Entrada ------------------------------------------------------------------------------

export type TextosDaEntrada = {
	/** Título da área grande, para quem tem mouse. */
	titulo: string;
	/** Texto do botão da área grande. */
	botao: string;
	/** Linha pequena com o que entra e o limite. */
	dica: string;
	/** Explica a ordem da lista (só nas ferramentas em que ela vira a ordem do arquivo final). */
	ordem: string;
};

/** Os textos da área de escolher. A dica traz o limite deste aparelho (no celular é menor). */
export function textosDaEntrada(id: FerramentaId, lim: Limites = limites()): TextosDaEntrada {
	const ate = formatarBytes(lim.porArquivo);
	switch (id) {
		case 'juntar':
			return {
				titulo: 'Arraste os PDFs para cá',
				botao: 'Escolher PDFs',
				dica: `Dois ou mais PDFs, até ${ate} cada.`,
				ordem: 'O PDF final segue esta ordem. Para mudar, arraste os cartões ou use as setas.'
			};
		case 'comprimir':
			return {
				titulo: 'Arraste os PDFs para cá',
				botao: 'Escolher PDFs',
				dica: `Um ou vários PDFs, até ${ate} cada.`,
				ordem: ''
			};
		case 'pdf-para-jpg':
			return {
				titulo: 'Arraste os PDFs para cá',
				botao: 'Escolher PDFs',
				dica: `PDF até ${ate}, com até ${lim.paginasParaJpg} páginas de uma vez.`,
				ordem: ''
			};
		case 'jpg-para-pdf':
			return {
				titulo: 'Arraste as fotos para cá',
				botao: 'Escolher imagens',
				dica: `JPG ou PNG, até ${ate} cada.`,
				ordem: 'Cada imagem vira uma página, nesta ordem. Para mudar, arraste os cartões ou use as setas.'
			};
	}
}

/**
 * Arquivo do tipo errado costuma ser a ferramenta errada: foto no Juntar PDF quer virar PDF, PDF
 * no JPG para PDF quer o caminho inverso. Devolve a ferramenta para sugerir, ou null. No
 * Comprimir não há sugestão: quem solta foto ali quer a foto menor, e isso o ARQx não faz.
 */
export function ferramentaSugerida(
	id: FerramentaId,
	tiposRecusados: TipoArquivo[]
): { id: FerramentaId; pergunta: string } | null {
	const temImagem = tiposRecusados.some((t) => t === 'jpg' || t === 'png');
	if ((id === 'juntar' || id === 'pdf-para-jpg') && temImagem) {
		return { id: 'jpg-para-pdf', pergunta: 'Quer transformar fotos em PDF?' };
	}
	if (id === 'jpg-para-pdf' && tiposRecusados.includes('pdf')) {
		return { id: 'pdf-para-jpg', pergunta: 'Quer transformar o PDF em imagem?' };
	}
	return null;
}

// ---- Durante e depois ---------------------------------------------------------------------

/** O que a lista tem, para os textos de saída. */
export type Contagem = {
	/** Arquivos que vão entrar (sem os marcados em vermelho). */
	arquivos: number;
	/** Soma das páginas dos PDFs que já têm prévia. */
	paginas: number;
	/** Todos os PDFs já têm o número de páginas (sem isso, `paginas` é parcial). */
	paginasConhecidas: boolean;
};

/** Título do andamento, sem reticências (o Andamento põe). */
export function tituloDoAndamento(id: FerramentaId, arquivos: number): string {
	switch (id) {
		case 'juntar':
			return 'Juntando os PDFs';
		case 'comprimir':
			return arquivos > 1 ? 'Comprimindo os PDFs' : 'Comprimindo o PDF';
		case 'pdf-para-jpg':
			return 'Convertendo para JPG';
		case 'jpg-para-pdf':
			return 'Montando o PDF';
	}
}

/**
 * O que vai sair, em uma frase, antes do clique. Tira a surpresa do ZIP (quem espera "as fotos"
 * e recebe um .zip acha que deu errado) e confirma a quantidade de páginas.
 */
export function resumoDaSaida(id: FerramentaId, c: Contagem): string {
	if (c.arquivos === 0) return '';
	const paginas = c.paginasConhecidas && c.paginas > 0 ? c.paginas : null;
	switch (id) {
		case 'juntar':
			if (c.arquivos < 2) return '';
			return paginas
				? `Sai 1 PDF com ${plural(paginas, 'página', 'páginas')}, na ordem da lista.`
				: 'Sai 1 PDF, com os arquivos na ordem da lista.';
		case 'comprimir':
			return c.arquivos === 1 ? 'Sai 1 PDF mais leve.' : `Saem ${c.arquivos} PDFs mais leves, juntos num arquivo ZIP.`;
		case 'pdf-para-jpg':
			if (paginas === 1) return 'Sai 1 imagem JPG.';
			if (paginas) return `Saem ${plural(paginas, 'imagem', 'imagens')} JPG, uma por página, juntas num arquivo ZIP.`;
			return 'Cada página vira uma imagem JPG. Mais de uma vêm juntas num arquivo ZIP.';
		case 'jpg-para-pdf':
			return `Sai 1 PDF com ${plural(c.arquivos, 'página', 'páginas')}, uma imagem por página.`;
	}
}

/** Título e linha de apoio do resultado. */
export function textoDoResultado(
	id: FerramentaId,
	c: Contagem,
	tipo: TipoDeSaida
): { titulo: string; descricao: string } {
	const paginas = c.paginasConhecidas && c.paginas > 0 ? c.paginas : null;
	switch (id) {
		case 'juntar':
			return {
				titulo: 'Os PDFs viraram um só',
				descricao: `${plural(c.arquivos, 'PDF juntado', 'PDFs juntados')}${paginas ? `, ${plural(paginas, 'página', 'páginas')} no total` : ''}.`
			};
		case 'comprimir':
			return tipo === 'application/zip'
				? { titulo: 'Os PDFs ficaram mais leves', descricao: `${c.arquivos} PDFs comprimidos, juntos num arquivo ZIP.` }
				: { titulo: 'O PDF ficou mais leve', descricao: '' };
		case 'pdf-para-jpg':
			return tipo === 'application/zip'
				? {
						titulo: 'As páginas viraram JPG',
						descricao: paginas
							? `${plural(paginas, 'imagem', 'imagens')}, uma por página, juntas num arquivo ZIP.`
							: 'Uma imagem por página, juntas num arquivo ZIP.'
					}
				: { titulo: 'A página virou JPG', descricao: 'Uma imagem JPG, pronta para usar.' };
		case 'jpg-para-pdf':
			return {
				titulo: c.arquivos === 1 ? 'A imagem virou PDF' : 'As imagens viraram PDF',
				descricao: `${plural(c.arquivos, 'página', 'páginas')}, uma imagem por página.`
			};
	}
}

/**
 * A pergunta antes de sair da tela, quando sair perde trabalho: no meio do processamento ou com o
 * arquivo pronto e ainda não baixado. null quando pode sair sem perguntar (os arquivos da lista
 * continuam no computador da pessoa: é só escolher de novo).
 */
export function motivoParaSair(status: StatusSessao, baixado: boolean): string | null {
	if (status === 'processando') return 'O trabalho ainda não terminou. Se sair desta tela, ele é cancelado. Sair mesmo assim?';
	if (status === 'pronto' && !baixado) return 'O arquivo pronto ainda não foi baixado. Se sair desta tela, ele é apagado. Sair mesmo assim?';
	return null;
}

// ---- Motor sob demanda --------------------------------------------------------------------

/**
 * Carrega um módulo uma vez só e guarda a promessa. Se a carga falhar (internet caiu, versão nova
 * publicada no meio do uso), esquece a promessa: a próxima tentativa baixa de novo, em vez de
 * repetir o mesmo erro até recarregar a página.
 */
export function sobDemanda<T>(importar: () => Promise<T>): () => Promise<T> {
	let promessa: Promise<T> | null = null;
	return () =>
		(promessa ??= importar().catch((e: unknown) => {
			promessa = null;
			throw e;
		}));
}
