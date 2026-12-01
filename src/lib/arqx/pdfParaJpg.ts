// ARQx — PDF para JPG: cada página do PDF vira uma imagem JPG (30/11/2026).
//
// Roda inteiro no navegador (ver tipos.ts): o pdf.js desenha a página num <canvas>, o canvas
// vira JPEG e, se for mais de uma página, as imagens vão num ZIP. Nada sai da aba.
//
// Uma página por vez, do começo ao fim: desenha, gera o JPEG, solta o canvas e a página, avisa
// o progresso e cede a vez ao navegador. Assim a memória fica no tamanho de UMA página
// desenhada (mais os JPEGs já prontos), seja o PDF de 2 ou de 300 páginas, e a tela não congela.
//
// As partes puras (resolução por qualidade, limite de páginas, nomes, DPI gravado no JPEG e
// montagem do ZIP) são exportadas e testadas em pdfParaJpg.test.ts. O desenho em si usa
// <canvas> e só roda no navegador; o caminho inteiro em volta dele é testado com um pdf.js de
// mentira (ver MotorPdf).

import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import {
	cederAVez,
	detectarTipo,
	ehCelular,
	limites,
	nomeBase,
	nomeDeSaida,
	nomesSemRepetir,
	problemaDoArquivo
} from './arquivos';
import {
	MAX_PIXELS,
	abrirPdf,
	canvasParaJpg,
	desenharPagina,
	escalaPara,
	fecharPdf,
	liberarCanvas,
	type OpcoesAbrir
} from './pdfjs';
import { ErroArqx, type ArquivoEntrada, type ArquivoSaida, type OpcoesPdfParaJpg, type QualidadeJpg } from './tipos';

// ---- Resolução e qualidade ------------------------------------------------------------------

/**
 * Teto de pixels por página na qualidade alta: 12 milhões.
 *
 * O teto geral do ARQx (MAX_PIXELS, 8 milhões) cortaria justo o caso para o qual a alta existe:
 * um A4 a 300 DPI tem 2480 × 3508 = 8,7 milhões de pixels, e uma Carta, 8,4. Com 12 milhões os
 * dois saem nos 300 DPI cheios. A3 (17,4 milhões a 300 DPI) e tabloide grande descem para uns
 * 250 a 270 DPI, que ainda é resolução de impressão.
 *
 * Por que não mais: cada pixel ocupa 4 bytes no canvas, então 12 milhões são 48 MB, e o
 * navegador pode guardar mais uma cópia enquanto gera o JPEG. Somando as fotos do PDF que o
 * pdf.js abre para desenhar, uma página pesada passa de 100 MB no pico. Num celular de 3 ou 4 GB
 * a aba começa a ser fechada sem aviso entre 500 MB e 1 GB. E o Safari do iPhone não desenha
 * canvas acima de 16,7 milhões de pixels (4096 × 4096): a imagem sairia em branco, sem erro
 * nenhum. 12 milhões deixa folga para as duas coisas.
 */
export const MAX_PIXELS_ALTA = 12_000_000;

/**
 * Maior lado da imagem, em pixels. Só pega página de formato extremo (um banner de 5 metros por
 * 20 cm), que o teto de pixels deixaria passar: o Chrome e o Firefox não criam canvas com lado
 * acima de 32.767 pixels, e 16.384 deixa folga.
 */
export const MAX_LADO = 16_384;

export type ConfigJpg = {
	/** Resolução pedida, em pontos por polegada. */
	dpi: number;
	/** Qualidade do JPEG, de 0 a 1 (a do canvas.toBlob). */
	qualidade: number;
	/** Teto de pixels por página (ver MAX_PIXELS_ALTA). */
	maxPixels: number;
};

/** normal: 150 DPI, bom para tela e WhatsApp. alta: 300 DPI, para imprimir. */
export const CONFIG_JPG: Record<QualidadeJpg, ConfigJpg> = {
	normal: { dpi: 150, qualidade: 0.85, maxPixels: MAX_PIXELS },
	alta: { dpi: 300, qualidade: 0.92, maxPixels: MAX_PIXELS_ALTA }
};

export function configDaQualidade(qualidade: QualidadeJpg): ConfigJpg {
	// Valor desconhecido (de URL velha, por exemplo) cai na normal em vez de quebrar.
	return CONFIG_JPG[qualidade] ?? CONFIG_JPG.normal;
}

/** Escala máxima para o maior lado da página (em pontos) não passar de MAX_LADO pixels. */
export function escalaPeloLado(larguraPt: number, alturaPt: number): number {
	return MAX_LADO / Math.max(larguraPt, alturaPt, 1);
}

/**
 * Soma dos JPEGs de uma conversão. Passou disto, para com aviso em vez de deixar a aba cair. As
 * páginas prontas ficam em Blob (fora da memória do JavaScript) e o ZIP é feito desses pedaços,
 * sem cópia, mas o navegador ainda guarda tudo até o download. Para comparar: 300 páginas A4 na
 * alta dão de 300 a 900 MB.
 */
export const LIMITE_DA_SAIDA = 1024 * 1024 * 1024;
/** No celular a aba inteira costuma ser fechada entre 500 MB e 1 GB (ver LIMITES_CELULAR). */
export const LIMITE_DA_SAIDA_CELULAR = 300 * 1024 * 1024;

/** O que dizer quando a memória não dá: na alta, a saída mais fácil é baixar a qualidade. */
function pedirMenos(qualidade: QualidadeJpg): string {
	return qualidade === 'alta'
		? 'Use a qualidade normal ou converta menos páginas de cada vez.'
		: 'Converta menos páginas de cada vez.';
}

// ---- Limite de páginas e nomes --------------------------------------------------------------

/** Um PDF já aberto e contado. */
export type PdfContado = { nome: string; paginas: number };

const milhar = (n: number) => n.toLocaleString('pt-BR');

/**
 * Soma as páginas de todos os PDFs e recusa acima do limite, com a conta na mensagem. Roda
 * antes de desenhar a primeira página: passou do limite, a pessoa fica sabendo em segundos, e
 * não depois de minutos convertendo.
 */
export function conferirPaginas(pdfs: PdfContado[], limite: number = limites().paginasParaJpg): number {
	const total = pdfs.reduce((soma, p) => soma + p.paginas, 0);
	const um = pdfs.length === 1 ? pdfs[0] : null;
	if (total === 0) {
		throw new ErroArqx(um ? `"${um.nome}" não tem nenhuma página.` : 'Os PDFs não têm nenhuma página.', um?.nome);
	}
	if (total > limite) {
		const quantas = um
			? `"${um.nome}" tem ${milhar(total)} páginas`
			: `Os ${pdfs.length} PDFs somam ${milhar(total)} páginas`;
		const saida = um ? 'Divida o PDF em partes menores.' : 'Converta em grupos menores.';
		throw new ErroArqx(`${quantas}, e o máximo é ${milhar(limite)} de cada vez. ${saida}`, um?.nome);
	}
	return total;
}

/** Zeros à esquerda conforme o total do PDF (pelo menos dois): 01…12, 001…150. Assim a pasta ordena certo. */
export function digitosDaPagina(total: number): number {
	return Math.max(2, String(total).length);
}

/** "tabloide-pagina-03.jpg" */
export function nomeDaPagina(base: string, numero: number, total: number): string {
	return `${base}-pagina-${String(numero).padStart(digitosDaPagina(total), '0')}.jpg`;
}

export type PlanoDeSaida = {
	/** jpg: uma página só no total, devolvida direto. zip: várias, num ZIP. */
	formato: 'jpg' | 'zip';
	/** Nome do arquivo que a pessoa baixa. */
	nomeFinal: string;
	/** Nome de cada página, por PDF, na mesma ordem dos arquivos. */
	nomes: string[][];
	totalPaginas: number;
};

/**
 * Decide o formato e os nomes antes de desenhar. Dois PDFs com o mesmo nome no mesmo ZIP se
 * sobrescreveriam ao extrair: o segundo vira "tabloide (2)" e as páginas dele ficam juntas,
 * "tabloide (2)-pagina-01.jpg", em vez de espalhadas entre as do primeiro.
 */
export function planejarSaida(pdfs: PdfContado[], limite?: number): PlanoDeSaida {
	const totalPaginas = conferirPaginas(pdfs, limite);

	if (totalPaginas === 1) {
		const unico = pdfs.find((p) => p.paginas > 0) as PdfContado;
		const nome = nomeDeSaida(unico.nome, '', 'jpg');
		return { formato: 'jpg', nomeFinal: nome, totalPaginas, nomes: pdfs.map((p) => (p.paginas ? [nome] : [])) };
	}

	// O ".pdf" provisório protege o ponto que fizer parte do nome ("relatorio v1.2"), que o
	// nomesSemRepetir tomaria por extensão. O NFC iguala "ç" digitado e "ç" vindo do Mac (letra +
	// acento separados): para o macOS os dois são o mesmo arquivo e um apagaria o outro.
	const bases = nomesSemRepetir(pdfs.map((p) => `${nomeBase(p.nome).normalize('NFC')}.pdf`)).map((n) =>
		n.slice(0, -'.pdf'.length)
	);
	return {
		formato: 'zip',
		nomeFinal: nomeDeSaida(pdfs[0].nome, 'jpg', 'zip'),
		totalPaginas,
		nomes: pdfs.map((p, i) => Array.from({ length: p.paginas }, (_, k) => nomeDaPagina(bases[i], k + 1, p.paginas)))
	};
}

// ---- DPI dentro do JPEG ---------------------------------------------------------------------

/**
 * Grava no JPEG a resolução em que a página foi desenhada. O canvas não grava (sai "72 DPI" ou
 * sem unidade), e quem abre no Photoshop ou manda imprimir veria um A4 de 300 DPI como um
 * cartaz de 87 × 124 cm. Com o DPI certo, a imagem abre no tamanho físico da página do PDF.
 *
 * Mexe no segmento JFIF (APP0) logo depois do início do arquivo, que é onde Chrome, Firefox e
 * Safari o põem. Se não houver JFIF, insere um. Altera os bytes no lugar quando dá.
 */
export function marcarDpi(jpg: Uint8Array, dpi: number): Uint8Array {
	if (jpg.length < 4 || jpg[0] !== 0xff || jpg[1] !== 0xd8) return jpg; // não é JPEG
	const d = Math.min(65535, Math.max(1, Math.round(dpi)));
	const temJfif =
		jpg.length >= 20 &&
		jpg[2] === 0xff &&
		jpg[3] === 0xe0 &&
		((jpg[4] << 8) | jpg[5]) >= 16 &&
		jpg[6] === 0x4a && // J
		jpg[7] === 0x46 && // F
		jpg[8] === 0x49 && // I
		jpg[9] === 0x46 && // F
		jpg[10] === 0x00;
	if (temJfif) {
		jpg[13] = 1; // unidade: pontos por polegada
		jpg[14] = d >> 8;
		jpg[15] = d & 0xff;
		jpg[16] = d >> 8;
		jpg[17] = d & 0xff;
		return jpg;
	}
	// FF E0, tamanho 16, "JFIF\0", versão 1.01, unidade DPI, densidade X e Y, sem miniatura.
	const jfif = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, d >> 8, d & 0xff, d >> 8, d & 0xff, 0, 0];
	const saida = new Uint8Array(jpg.length + jfif.length);
	saida.set(jpg.subarray(0, 2));
	saida.set(jfif, 2);
	saida.set(jpg.subarray(2), 2 + jfif.length);
	return saida;
}

// ---- ZIP ------------------------------------------------------------------------------------

/**
 * Um arquivo que vai para o ZIP. Com `bytes`, o CRC é calculado na montagem. Com `parte` (um Blob
 * já pronto), quem cria informa o tamanho e o CRC: é o jeito de a página convertida sair da
 * memória do JavaScript assim que fica pronta (ver paraOZip).
 */
export type ImagemPronta =
	| { nome: string; bytes: Uint8Array }
	| { nome: string; parte: Blob; tamanho: number; crc: number };

const TABELA_CRC = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();

/** CRC-32 do ZIP (o mesmo do PNG e do gzip). Uns 4 ms para uma página de 1,6 MB. */
export function crc32(b: Uint8Array): number {
	let c = 0xffffffff;
	for (let i = 0; i < b.length; i++) c = TABELA_CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

/**
 * Guarda os bytes como Blob, com o tamanho e o CRC que o ZIP pede. O Chrome guarda Blob fora da
 * memória do JavaScript (e passa para o disco quando é muito), então 300 páginas prontas deixam de
 * pesar na aba enquanto as próximas são desenhadas.
 */
export function paraOZip(nome: string, bytes: Uint8Array): ImagemPronta {
	return { nome, parte: new Blob([bytes as Uint8Array<ArrayBuffer>]), tamanho: bytes.length, crc: crc32(bytes) };
}

/** Data e hora no formato do ZIP (MS-DOS), para a imagem extraída não aparecer como de 1980. */
function dataDoZip(d: Date): { hora: number; data: number } {
	return {
		hora: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
		data: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
	};
}

/**
 * Monta o ZIP com as imagens, na ordem dada, como um Blob feito de pedaços: os arquivos nunca são
 * copiados para um buffer só. Antes (zipSync do fflate), 300 páginas na alta pediam três cópias de
 * tudo (as páginas, o ZIP e o Blob do download): 949 MB no pico e 1,2 s de tela parada no Chrome.
 * Assim: 183 MB e nenhuma trava (medido em 01/12/2026).
 *
 * Nível 0 (só guarda, sem comprimir): JPEG já vem comprimido, e passar de novo pelo deflate
 * gastaria segundos para ganhar menos de 1%. O tamanho e o CRC vão no cabeçalho de cada arquivo,
 * sem o "data descriptor" depois dos dados, que há leitor que recusa em arquivo sem compressão (o
 * do Java, por baixo de muito app de Android). Nome com acento vai marcado como UTF-8.
 */
export function montarZip(imagens: ImagemPronta[], agora = new Date()): Blob {
	// Defesa: nome repetido sobrescreveria uma página sem aviso.
	const nomes = nomesSemRepetir(imagens.map((i) => i.nome));
	const { hora, data } = dataDoZip(agora);
	const utf8 = new TextEncoder();
	const partes: BlobPart[] = [];
	const central: Uint8Array<ArrayBuffer>[] = [];
	let pos = 0;
	imagens.forEach((img, i) => {
		const conteudo = 'bytes' in img ? (img.bytes as Uint8Array<ArrayBuffer>) : img.parte;
		const tamanho = 'bytes' in img ? img.bytes.length : img.tamanho;
		const crc = 'bytes' in img ? crc32(img.bytes) : img.crc;
		const nome = utf8.encode(nomes[i]);

		const local = new Uint8Array(30 + nome.length);
		const l = new DataView(local.buffer);
		l.setUint32(0, 0x04034b50, true); // assinatura do cabeçalho local
		l.setUint16(4, 20, true); // versão 2.0
		l.setUint16(6, 0x0800, true); // nome em UTF-8; sem data descriptor
		l.setUint16(8, 0, true); // método 0: guardado, sem comprimir
		l.setUint16(10, hora, true);
		l.setUint16(12, data, true);
		l.setUint32(14, crc, true);
		l.setUint32(18, tamanho, true);
		l.setUint32(22, tamanho, true);
		l.setUint16(26, nome.length, true);
		local.set(nome, 30);
		partes.push(local, conteudo);

		const c = new Uint8Array(46 + nome.length);
		const v = new DataView(c.buffer);
		v.setUint32(0, 0x02014b50, true); // assinatura do diretório central
		v.setUint16(4, 20, true);
		v.setUint16(6, 20, true);
		v.setUint16(8, 0x0800, true);
		v.setUint16(10, 0, true);
		v.setUint16(12, hora, true);
		v.setUint16(14, data, true);
		v.setUint32(16, crc, true);
		v.setUint32(20, tamanho, true);
		v.setUint32(24, tamanho, true);
		v.setUint16(28, nome.length, true);
		v.setUint32(42, pos, true); // onde está o cabeçalho local deste arquivo
		c.set(nome, 46);
		central.push(c);
		pos += local.length + tamanho;
	});
	const tamanhoCentral = central.reduce((s, x) => s + x.length, 0);
	const fim = new Uint8Array(22);
	const f = new DataView(fim.buffer);
	f.setUint32(0, 0x06054b50, true);
	f.setUint16(8, imagens.length, true);
	f.setUint16(10, imagens.length, true);
	f.setUint32(12, tamanhoCentral, true);
	f.setUint32(16, pos, true);
	return new Blob([...partes, ...central, fim], { type: 'application/zip' });
}

// ---- Conversão ------------------------------------------------------------------------------

/**
 * O que a conversão usa do pdf.js e do <canvas>. Em produção, as funções de pdfjs.ts; nos testes,
 * um motor de mentira, que deixa conferir a ordem, a limpeza e os erros sem navegador.
 */
export type MotorPdf = {
	abrirPdf: (bytes: Uint8Array, nome: string, opcoes?: OpcoesAbrir) => Promise<PDFDocumentProxy>;
	fecharPdf: (pdf: PDFDocumentProxy) => void;
	desenharPagina: (pagina: PDFPageProxy, escala: number) => Promise<HTMLCanvasElement>;
	canvasParaJpg: (canvas: HTMLCanvasElement, qualidade: number) => Promise<Blob>;
	liberarCanvas: (canvas: HTMLCanvasElement) => void;
};

const MOTOR_DO_NAVEGADOR: MotorPdf = { abrirPdf, fecharPdf, desenharPagina, canvasParaJpg, liberarCanvas };

/**
 * As opções do contrato mais `sinal`, para cancelar: a conversão para entre uma página e outra,
 * fecha o que abriu e rejeita com o erro do AbortSignal (nome "AbortError"), que a tela não
 * precisa mostrar como falha.
 */
export type OpcoesConversao = OpcoesPdfParaJpg & { sinal?: AbortSignal };

/** Devolve a vez ao navegador entre uma página e outra (o mesmo dos outros motores, em arquivos.ts). */
export { cederAVez };

/**
 * Erro de uma página vira mensagem de tela. O que já vem pronto (ErroArqx, cancelamento) passa
 * como está; falta de memória (RangeError ao reservar os bytes) ganha a sugestão do que fazer.
 */
export function erroDaPagina(e: unknown, nome: string, pagina: number, qualidade: QualidadeJpg): unknown {
	const tipo = (e as Error | undefined)?.name;
	if (tipo === 'ErroArqx' || tipo === 'AbortError') return e;
	if (e instanceof RangeError) {
		return new ErroArqx(`O navegador ficou sem memória na página ${pagina} de "${nome}". ${pedirMenos(qualidade)}`, nome);
	}
	return new ErroArqx(`Não consegui converter a página ${pagina} de "${nome}". O arquivo pode estar corrompido.`, nome);
}

/** Desenha uma página e devolve o JPEG, com o DPI gravado. Solta o canvas e a página aconteça o que acontecer. */
async function paginaParaJpg(
	pdf: PDFDocumentProxy,
	numero: number,
	config: ConfigJpg,
	motor: MotorPdf
): Promise<Uint8Array> {
	let pagina: PDFPageProxy | undefined;
	let canvas: HTMLCanvasElement | undefined;
	try {
		pagina = await pdf.getPage(numero);
		const base = pagina.getViewport({ scale: 1 }); // já considera a rotação da página
		const escala = Math.min(escalaPara(pagina, config.dpi, config.maxPixels), escalaPeloLado(base.width, base.height));
		canvas = await motor.desenharPagina(pagina, escala);
		const blob = await motor.canvasParaJpg(canvas, config.qualidade);
		// O canvas é o maior pedaço de memória da página: sai antes de ler o JPEG.
		motor.liberarCanvas(canvas);
		canvas = undefined;
		// escala × 72 é a resolução real: menor que a pedida quando o teto de pixels cortou.
		return marcarDpi(new Uint8Array(await blob.arrayBuffer()), escala * 72);
	} finally {
		if (canvas) motor.liberarCanvas(canvas);
		pagina?.cleanup();
	}
}

/**
 * A conversão inteira, com o motor trocável (ver MotorPdf). A tela usa pdfParaJpg; este existe
 * para os testes e para o limite de saída ser trocado neles.
 */
export async function converterPdfs(
	arquivos: ArquivoEntrada[],
	qualidade: QualidadeJpg,
	opcoes: OpcoesConversao = {},
	motor: MotorPdf = MOTOR_DO_NAVEGADOR,
	limiteDaSaida: number = ehCelular() ? LIMITE_DA_SAIDA_CELULAR : LIMITE_DA_SAIDA
): Promise<ArquivoSaida> {
	const { onProgresso, sinal } = opcoes;
	if (arquivos.length === 0) throw new ErroArqx('Escolha pelo menos um PDF.');
	// A tela já confere, mas o motor não confia: um arquivo que não é PDF daria "corrompido".
	for (const { nome, bytes } of arquivos) {
		const problema = problemaDoArquivo(nome, bytes.length, detectarTipo(bytes), ['pdf']);
		if (problema) throw new ErroArqx(problema, nome);
	}
	const config = configDaQualidade(qualidade);
	const varios = arquivos.length > 1;

	// O primeiro PDF fica aberto da contagem até o desenho: com um PDF só, que é o caso comum, ele
	// é aberto uma vez. Os outros abrem para contar e fecham na hora, porque cada PDF aberto no
	// pdf.js tem a sua cópia do arquivo; no desenho, abrem de novo, um por vez.
	//
	// Memória: a abertura que vai até o fim (a do primeiro na contagem, e a de cada um no desenho)
	// entrega os bytes ao pdf.js sem copiar, e cada PDF terminado sai da lista de entrada (a sessão
	// lê de novo do arquivo a cada rodada). Assim o PDF não fica duas vezes na aba, e os já
	// convertidos não seguram memória até o fim.
	const aberto: { primeiro: PDFDocumentProxy | null } = { primeiro: null };
	try {
		// 1. Contar as páginas de todos (e recusar acima do limite) antes de desenhar a primeira.
		const contagem: PdfContado[] = [];
		for (let i = 0; i < arquivos.length; i++) {
			sinal?.throwIfAborted();
			onProgresso?.(i, arquivos.length, varios ? 'Abrindo os PDFs…' : 'Abrindo o PDF…');
			const pdf = await motor.abrirPdf(arquivos[i].bytes, arquivos[i].nome, { transferir: i === 0 });
			contagem.push({ nome: arquivos[i].nome, paginas: pdf.numPages });
			if (i === 0) aberto.primeiro = pdf;
			else motor.fecharPdf(pdf);
		}
		const plano = planejarSaida(contagem);

		// 2. Desenhar, uma página por vez.
		const imagens: ImagemPronta[] = [];
		let unica: Uint8Array | null = null;
		let feitas = 0;
		let soma = 0;
		onProgresso?.(0, plano.totalPaginas, 'Convertendo as páginas…');
		for (let i = 0; i < arquivos.length; i++) {
			const nomes = plano.nomes[i];
			const { nome, bytes } = arquivos[i];
			arquivos[i] = { nome, bytes: new Uint8Array(0) };
			if (nomes.length === 0) continue; // PDF sem página (o primeiro, se for, fecha no finally)
			sinal?.throwIfAborted();
			let pdf: PDFDocumentProxy;
			if (i === 0 && aberto.primeiro) {
				pdf = aberto.primeiro;
				aberto.primeiro = null;
			} else {
				pdf = await motor.abrirPdf(bytes, nome, { transferir: true });
			}
			try {
				const etapa = varios ? `Convertendo ${nome}…` : 'Convertendo as páginas…';
				for (let n = 1; n <= nomes.length; n++) {
					sinal?.throwIfAborted();
					let jpg: Uint8Array;
					try {
						jpg = await paginaParaJpg(pdf, n, config, motor);
					} catch (e) {
						throw erroDaPagina(e, nome, n, qualidade);
					}
					soma += jpg.length;
					if (soma > limiteDaSaida) {
						throw new ErroArqx(
							`As imagens passaram de ${limiteEmTexto(limiteDaSaida)} e o navegador pode travar. ${pedirMenos(qualidade)}`
						);
					}
					if (plano.formato === 'jpg') unica = jpg;
					else imagens.push(paraOZip(nomes[n - 1], jpg));
					feitas++;
					onProgresso?.(feitas, plano.totalPaginas, etapa);
					await cederAVez();
				}
			} finally {
				motor.fecharPdf(pdf);
			}
		}

		if (plano.formato === 'jpg' && unica) return { nome: plano.nomeFinal, bytes: unica, tipo: 'image/jpeg' };

		// 3. O ZIP, feito dos pedaços já guardados (sem copiar os JPEGs). Vai em `blob`, e não em
		// `bytes`: juntar tudo num Uint8Array é justamente a cópia que se quer evitar.
		sinal?.throwIfAborted();
		onProgresso?.(plano.totalPaginas, plano.totalPaginas, 'Preparando o download…');
		await cederAVez();
		try {
			return { nome: plano.nomeFinal, bytes: new Uint8Array(0), blob: montarZip(imagens), tipo: 'application/zip' };
		} catch (e) {
			if (e instanceof RangeError) {
				throw new ErroArqx(`O navegador ficou sem memória para montar o ZIP. ${pedirMenos(qualidade)}`);
			}
			throw e;
		}
	} finally {
		if (aberto.primeiro) motor.fecharPdf(aberto.primeiro);
	}
}

/** "1 GB", "300 MB": só para a mensagem do limite de saída. */
function limiteEmTexto(bytes: number): string {
	const gb = bytes / (1024 * 1024 * 1024);
	if (gb >= 1) return `${milhar(Math.round(gb * 10) / 10)} GB`;
	return `${milhar(Math.max(1, Math.round(bytes / (1024 * 1024))))} MB`;
}

/**
 * Converte um ou vários PDFs em JPG. Uma página no total: devolve o .jpg. Mais de uma: um .zip
 * com todas, "<nome>-pagina-01.jpg" em diante, na ordem dos arquivos.
 */
export async function pdfParaJpg(
	arquivos: ArquivoEntrada[],
	qualidade: QualidadeJpg,
	opcoes?: OpcoesConversao
): Promise<ArquivoSaida> {
	return converterPdfs(arquivos, qualidade, opcoes);
}
