// ARQx — abrir e desenhar PDF com o pdf.js. Só roda no navegador (usa <canvas>).
//
// Mesmo jeito do Pag's Up (src/lib/pagsup/compactarPdf.ts): o worker do pdf.js vem empacotado
// pelo Vite, de dentro do próprio dspace. Nenhum arquivo sai para CDN ou servidor.

import type { PDFDocumentProxy, PDFPageProxy, PDFWorker } from 'pdfjs-dist';
import { ErroArqx } from './tipos';

/**
 * Teto de pixels por página desenhada (~8 milhões: um A4 a uns 240 DPI). Só pega página
 * gigante (uma foto colada no tamanho original), que de outro modo pediria centenas de MB.
 */
export const MAX_PIXELS = 8_000_000;

/**
 * Teto de pixels de UMA imagem de dentro do PDF. Sem ele (o padrão do pdf.js é sem limite), um
 * PDF com uma foto declarada em 60.000 × 60.000 faz o worker reservar gigabytes ao desenhar e
 * derruba a aba. 150 milhões cobrem um A0 a 300 DPI (139 milhões); acima disso a imagem é pulada.
 */
export const MAX_PIXELS_IMAGEM = 150_000_000;
/** Na miniatura da lista basta bem menos: a prévia não precisa de foto gigante. */
export const MAX_PIXELS_IMAGEM_MINIATURA = 40_000_000;

let carregando: Promise<typeof import('pdfjs-dist')> | null = null;
/**
 * Um worker do pdf.js para todos os PDFs da aba. Sem isto, cada abertura cria um worker novo e
 * compila de novo o pdf.worker (1,3 MB): numa lista de 100 PDFs, uns 2 a 3 s só de prévia.
 * Passado no getDocument, o loadingTask.destroy() do fecharPdf não derruba o worker.
 */
let trabalhador: PDFWorker | null = null;

/** Carrega o pdf.js uma vez só, sob demanda (ele pesa; só desce quando alguém usa). */
export function carregarPdfjs(): Promise<typeof import('pdfjs-dist')> {
	carregando ??= Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(
		([pdfjs, worker]) => {
			pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
			return pdfjs;
		}
	);
	return carregando;
}

/**
 * Encerra o worker compartilhado (a tela chama ao sair: SessaoArqx.destruir). A memória que ele
 * ainda segurava de PDFs já fechados volta na hora; o próximo abrirPdf cria outro.
 */
export function encerrarPdfjs(): void {
	trabalhador?.destroy();
	trabalhador = null;
}

export type OpcoesAbrir = {
	/**
	 * Entrega os bytes ao pdf.js sem copiar. Ele transfere o buffer para o worker, e os bytes de
	 * quem chamou ficam vazios: só para quando eles não vão ser usados de novo.
	 */
	transferir?: boolean;
	/** Teto de pixels por imagem (MAX_PIXELS_IMAGEM por padrão). */
	maxPixelsImagem?: number;
};

/** Abre o PDF. Erro de senha ou de arquivo estragado vira ErroArqx com a mensagem pronta. */
export async function abrirPdf(bytes: Uint8Array, nome = 'O PDF', opcoes: OpcoesAbrir = {}): Promise<PDFDocumentProxy> {
	const pdfjs = await carregarPdfjs();
	if (!trabalhador || trabalhador.destroyed) trabalhador = new pdfjs.PDFWorker();
	const tarefa = pdfjs.getDocument({
		// slice(): o pdf.js transfere o buffer para o worker e deixa o original inutilizável.
		data: opcoes.transferir ? bytes : bytes.slice(),
		worker: trabalhador,
		maxImageSize: opcoes.maxPixelsImagem ?? MAX_PIXELS_IMAGEM
	});
	try {
		return await tarefa.promise;
	} catch (e) {
		void tarefa.destroy();
		if ((e as Error)?.name === 'PasswordException') {
			throw new ErroArqx(`"${nome}" pede senha para abrir. Tire a senha e tente de novo.`, nome);
		}
		throw new ErroArqx(`Não consegui abrir "${nome}". O arquivo pode estar corrompido.`, nome);
	}
}

/**
 * Fecha o PDF e solta o que o worker guardava dele. No pdf.js 6 quem encerra é a tarefa de carga,
 * não o documento. O worker em si continua, para o próximo PDF (ver trabalhador).
 */
export function fecharPdf(pdf: PDFDocumentProxy): void {
	void pdf.loadingTask.destroy();
}

/** Escala para desenhar a página na resolução pedida, sem passar do teto de pixels. */
export function escalaPara(pagina: PDFPageProxy, dpi: number, maxPixels = MAX_PIXELS): number {
	const base = pagina.getViewport({ scale: 1 }); // já considera a rotação da página
	return Math.min(dpi / 72, Math.sqrt(maxPixels / (base.width * base.height)));
}

/** Desenha a página num canvas com fundo branco. Quem chama libera com liberarCanvas. */
export async function desenharPagina(pagina: PDFPageProxy, escala: number): Promise<HTMLCanvasElement> {
	const vp = pagina.getViewport({ scale: escala });
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(vp.width));
	canvas.height = Math.max(1, Math.round(vp.height));
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new ErroArqx('O navegador não deixou desenhar o PDF. Tente em outro navegador.');
	// JPG não tem transparência: sem o branco, o fundo transparente do PDF sairia preto.
	ctx.fillStyle = '#ffffff';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	await pagina.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
	return canvas;
}

/** Zerar o tamanho devolve a memória na hora, sem esperar o coletor. */
export function liberarCanvas(canvas: HTMLCanvasElement): void {
	canvas.width = 0;
	canvas.height = 0;
}

export function canvasParaJpg(canvas: HTMLCanvasElement, qualidade = 0.9): Promise<Blob> {
	return new Promise((ok, falha) =>
		canvas.toBlob(
			(b) => (b ? ok(b) : falha(new ErroArqx('O navegador não conseguiu gerar a imagem. A página pode ser grande demais.'))),
			'image/jpeg',
			qualidade
		)
	);
}

/**
 * Miniatura da primeira página (para a lista de arquivos) e o número de páginas. A URL é
 * objectURL: quem recebe revoga com URL.revokeObjectURL quando o arquivo sai da tela.
 */
export async function miniaturaDoPdf(
	bytes: Uint8Array,
	largura = 240,
	nome?: string
): Promise<{ url: string; paginas: number }> {
	// transferir: a prévia lê o arquivo só para isto. Copiar deixaria o PDF duas vezes na aba
	// (200 MB por um PDF de 100 MB, no celular).
	const pdf = await abrirPdf(bytes, nome, { transferir: true, maxPixelsImagem: MAX_PIXELS_IMAGEM_MINIATURA });
	try {
		const pagina = await pdf.getPage(1);
		const base = pagina.getViewport({ scale: 1 });
		const canvas = await desenharPagina(pagina, largura / base.width);
		try {
			const blob = await canvasParaJpg(canvas, 0.8);
			return { url: URL.createObjectURL(blob), paginas: pdf.numPages };
		} finally {
			liberarCanvas(canvas);
			pagina.cleanup();
		}
	} finally {
		fecharPdf(pdf);
	}
}
