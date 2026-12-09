// ARQx — juntar, comprimir e converter PDF e imagem no próprio navegador (30/11/2026).
//
// Nada sobe para o servidor e nada vai para o banco: o arquivo é lido na memória da aba, o
// trabalho é feito ali e o resultado volta como download. Ao clicar em "Finalizado", tudo some
// da memória (ver sessao.svelte.ts).
//
// Este arquivo é o contrato entre os motores (juntar.ts, comprimir.ts, pdfParaJpg.ts,
// imagensParaPdf.ts) e as telas. Os motores recebem e devolvem bytes, sem tocar em tela.

export type FerramentaId = 'juntar' | 'comprimir' | 'pdf-para-jpg' | 'jpg-para-pdf';

/**
 * Um arquivo que entrou: o nome como veio do computador e o conteúdo. O motor pode trocar
 * `arquivos[i]` por uma entrada vazia depois de usar (solta a memória no meio do trabalho): a
 * sessão lê de novo do arquivo a cada rodada e não usa a lista depois.
 */
export type ArquivoEntrada = { nome: string; bytes: Uint8Array };

export type TipoDeSaida = 'application/pdf' | 'image/jpeg' | 'application/zip';

/**
 * O arquivo pronto para baixar. Quem monta o arquivo em pedaços (o ZIP do PDF para JPG e do
 * Comprimir com vários) entrega em `blob`, com `bytes` vazio: juntar os pedaços num Uint8Array só
 * para virar Blob de novo na tela seria uma cópia inteira a mais na memória (acréscimo de 01/12/2026).
 */
export type ArquivoSaida = { nome: string; bytes: Uint8Array; tipo: TipoDeSaida; blob?: Blob };

/** O conteúdo da saída como Blob, venha ele em `blob` ou em `bytes`. */
export function blobDaSaida(saida: ArquivoSaida): Blob {
	// Uint8Array<ArrayBufferLike> → BlobPart: os motores nunca devolvem SharedArrayBuffer.
	return saida.blob ?? new Blob([saida.bytes as Uint8Array<ArrayBuffer>], { type: saida.tipo });
}

/** Avisa o andamento: `feito` de `total` (páginas ou arquivos) e, se quiser, o que está fazendo. */
export type Progresso = (feito: number, total: number, etapa?: string) => void;

/**
 * Erro com mensagem pronta para mostrar na tela, em português. Reconhecido pelo nome
 * (`e.name === 'ErroArqx'`), não por instanceof: os motores são importados sob demanda.
 */
export class ErroArqx extends Error {
	/** Nome do arquivo que causou o erro, quando é de um arquivo só. */
	arquivo?: string;
	constructor(mensagem: string, arquivo?: string) {
		super(mensagem);
		this.name = 'ErroArqx';
		this.arquivo = arquivo;
	}
}

// ---- Juntar PDF (juntar.ts) ---------------------------------------------------------------

export type OpcoesJuntar = { onProgresso?: Progresso };
// juntarPdfs(arquivos: ArquivoEntrada[], opcoes?: OpcoesJuntar): Promise<ArquivoSaida>

// ---- Comprimir PDF (comprimir.ts) ---------------------------------------------------------

/**
 * leve: regrava sem perder nada (texto e imagens intactos), ganho pequeno.
 * recomendada: reduz as fotos de dentro do PDF e mantém o texto selecionável.
 * extrema: cada página vira imagem; o menor arquivo, mas o texto deixa de ser selecionável.
 */
export type NivelCompressao = 'leve' | 'recomendada' | 'extrema';

export type ResultadoCompressao = ArquivoSaida & {
	/** Tamanho do arquivo como chegou, em bytes. */
	original: number;
	/** Tamanho do arquivo devolvido, em bytes. */
	final: number;
	/** true quando não deu para diminuir e o devolvido é o próprio original. */
	semGanho: boolean;
	/** false no nível extrema (as páginas viraram imagem). */
	textoPreservado: boolean;
};

export type OpcoesComprimir = { onProgresso?: Progresso };
// comprimirPdf(arquivo: ArquivoEntrada, nivel: NivelCompressao, opcoes?: OpcoesComprimir): Promise<ResultadoCompressao>

// ---- PDF para JPG (pdfParaJpg.ts) ---------------------------------------------------------

/** normal: 150 DPI, bom para tela e WhatsApp. alta: 300 DPI, para imprimir. */
export type QualidadeJpg = 'normal' | 'alta';

export type OpcoesPdfParaJpg = { onProgresso?: Progresso };
// pdfParaJpg(arquivos: ArquivoEntrada[], qualidade: QualidadeJpg, opcoes?: OpcoesPdfParaJpg): Promise<ArquivoSaida>
// Uma página só: devolve o .jpg. Mais de uma: devolve um .zip com todas.

// ---- JPG/PNG para PDF (imagensParaPdf.ts) -------------------------------------------------

export type TamanhoPagina = 'a4' | 'carta' | 'imagem';
export type OrientacaoPagina = 'auto' | 'retrato' | 'paisagem';
export type MargemPagina = 'nenhuma' | 'pequena' | 'grande';

export type OpcoesPagina = {
	/**
	 * imagem (o padrão da tela): a página fica do tamanho da própria imagem; com margem, o branco
	 * entra em volta. a4/carta: a imagem entra inteira e centralizada na folha, e sobra branco
	 * quando o formato dela é diferente do da folha.
	 */
	tamanho: TamanhoPagina;
	/** auto: cada página segue o formato da sua imagem (foto deitada, página deitada). */
	orientacao: OrientacaoPagina;
	margem: MargemPagina;
};

export type OpcoesImagensParaPdf = { onProgresso?: Progresso };
// imagensParaPdf(arquivos: ArquivoEntrada[], pagina: OpcoesPagina, opcoes?: OpcoesImagensParaPdf): Promise<ArquivoSaida>
