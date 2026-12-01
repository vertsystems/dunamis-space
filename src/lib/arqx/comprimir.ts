// ARQx — Comprimir PDF, inteiro no navegador (30/11/2026).
//
// O PDF é aberto na memória da aba (pdf-lib), mexido ali e salvo de novo. Nada sobe para o
// servidor. Os três níveis (NivelCompressao, em tipos.ts):
//
// LEVE: regrava sem tocar em nada que apareça na tela ou na impressão. Saem só coisas que nenhum
// leitor usa: objetos órfãos (sobras de edições antigas que continuam no arquivo), as miniaturas
// de página guardadas (/Thumb; o leitor gera as dele) e a falta de compressão de streams gravados
// crus. Os objetos vão para "object streams" comprimidos. Marcadores, links, formulários e
// metadados continuam. (O otimizarVetor do Pag's Up faz parecido, mas copia só as páginas para um
// documento novo e perde marcadores e formulários; aqui isso não pode.)
//
// RECOMENDADA (a padrão): tudo do leve e mais:
//  - as fotos de dentro do PDF descem para 200 DPI no tamanho em que aparecem na página (a conta
//    lê o conteúdo das páginas; ver "Tamanho em que cada imagem aparece") e para no máximo
//    2400 px no lado maior, e são regravadas em JPEG 0,72. Num tabloide, a foto de 3000 px que
//    aparece com 5 cm vira uma de uns 400 px: é daí que vem quase todo o ganho;
//  - sai o pacote de edição do Illustrator e do Photoshop (/PieceInfo), que o "Preservar recursos
//    de edição" grava dentro do PDF e que pode dobrar o tamanho dele. Na tela e na impressão o PDF
//    fica igual; só não reabre no Illustrator com as camadas.
// O texto continua texto (dá para selecionar e buscar) e o vetor continua vetor.
//
// EXTREMA: cada página vira uma foto JPEG (110 DPI, qualidade 0,6) num PDF novo, com as páginas
// no tamanho original. É o menor arquivo, mas o texto deixa de ser selecionável. Quando a foto não
// derruba o tamanho de vez, roda também a recomendada e fica com a menor das duas: num PDF quase
// só de texto, a página em foto pesa mais que o próprio texto (ver comprimirExtrema).
//
// Em qualquer nível, se o resultado não ficar ao menos 1% menor, volta o original (semGanho).
//
// A cor nunca é convertida: a foto nova guarda os mesmos valores de pixel (só menos pixels e JPEG
// no lugar), com o mesmo /ColorSpace (inclusive o perfil ICC) e o mesmo /Decode. Por isso ela sai
// igual em qualquer leitor. Isso importa no CMYK, o padrão dos tabloides feitos para gráfica:
// converter para RGB deixava o vermelho da marca alaranjado no Acrobat e no Preview (medido num
// tabloide de verdade da agência em 30/11/2026). O RGB é refeito pelo canvas do navegador; cinza e CMYK,
// que o canvas não grava, por um codificador de JPEG em JavaScript (codificarJpeg).
//
// Imagem só é trocada quando dá para refazer com segurança e fica ao menos 10% menor. Fica como
// está: máscara (ImageMask e a /SMask ou /Mask de outra imagem; a máscara continua valendo para a
// foto nova, mesmo com outro tamanho), cor indexada, Lab, Separation, DeviceN, 16 bits, JBIG2,
// JPEG 2000, CCITT e qualquer caso que não feche certinho.
//
// Recodificar RGB e desenhar página usam canvas, que só existe no navegador: os dois entram por
// opção (OpcoesComprimirInternas) para o teste usar versões feitas com sharp. Todo o resto (ler e
// regravar o PDF, medir o tamanho das fotos, decodificar Flate e JPEG, refazer cinza e CMYK, montar
// o PDF da extrema) é o mesmo código no teste e na tela (comprimir.test.ts).

import {
	PDFArray,
	PDFBool,
	PDFDict,
	PDFDocument,
	PDFHeader,
	PDFName,
	PDFNumber,
	PDFRawStream,
	PDFRef,
	PDFStream,
	decodePDFRawStream,
	type PDFContext,
	type PDFObject
} from 'pdf-lib';
import { Inflate, Unzlib, zlibSync } from 'fflate';
import { cederAVez, detectarTipo, nomeDeSaida } from './arquivos';
import { codificarJpeg, reduzirPixels, refazerFoto, type ModuloDecodificadores, type PedidoFoto } from './jpegCru';
import { abrirPdf, canvasParaJpg, desenharPagina, escalaPara, fecharPdf, liberarCanvas } from './pdfjs';

// O codificador e a redução moram em jpegCru.ts (rodam no worker); os testes os pegam daqui.
export { codificarJpeg, reduzirPixels };
import {
	ErroArqx,
	type ArquivoEntrada,
	type NivelCompressao,
	type OpcoesComprimir,
	type Progresso,
	type ResultadoCompressao
} from './tipos';

// ---- Ajustes ------------------------------------------------------------------------------------

export const RECOMENDADA = {
	/** Resolução que basta para a foto no tamanho em que aparece: nítida até no zoom do celular. */
	dpi: 200,
	/** Só reduz a foto que passa do alvo com folga (acima de 250 DPI). Perto disso não compensa. */
	folga: 1.25,
	/** Teto do lado maior, em pixels, para toda foto (e a única regra quando não dá para medir). */
	ladoMaximo: 2400,
	/** Piso da conta do DPI: por causa dela, nenhuma foto desce de 300 px no lado maior. */
	ladoMinimo: 300,
	/** Qualidade do JPEG regravado. */
	qualidade: 0.72,
	/** A imagem nova só entra no lugar da antiga se for ao menos 10% menor. */
	ganhoMinimo: 0.1
} as const;

export const EXTREMA = {
	dpi: 110,
	qualidade: 0.6,
	/**
	 * Se a versão em foto já ficou com até 20% do original, nem tenta a recomendada para comparar:
	 * é o caso do escaneado e do tabloide cheio de foto, em que ela perde e só custaria tempo.
	 */
	dispensaComparacao: 0.2
} as const;

/** O arquivo final precisa ficar ao menos 1% menor; abaixo disso devolve o original. */
const GANHO_MINIMO_ARQUIVO = 0.01;
/** Imagem que já ocupa menos que isto não vale o trabalho de abrir e regravar. */
const MIN_BYTES_IMAGEM = 8 * 1024;
/** Acima disto (40 megapixels) abrir a foto pediria centenas de MB. Fica como está. */
const MAX_PIXELS_IMAGEM = 40_000_000;
/** Formulário dentro de formulário: daqui para baixo é PDF quebrado (ou feito para travar). */
const MAX_ANINHAMENTO = 24;
/**
 * Quanto conteúdo de página a medição lê no total, antes de desistir e usar só o teto de pixels.
 * 100 MB levam uns 1,4 s, picados (ver medirAosPoucos); é mais do que um tabloide costuma ter.
 */
const MAX_BYTES_MEDICAO = 100 * 1024 * 1024;

const AVISO_ASSINATURA =
	'Este PDF tem assinatura digital, que não vale na versão comprimida. Guarde também o original.';

// ---- O que entra por opção (navegador de verdade ou teste) --------------------------------------

/** Uma foto RGB de dentro do PDF, pronta para o recodificador abrir. */
export type ImagemDecodificavel =
	/** JPEG RGB que qualquer decodificador lê certo (sem EXIF nem perfil de cor). */
	| { tipo: 'jpeg'; bytes: Uint8Array; largura: number; altura: number; canais: 3 }
	/** Pixels crus, linha a linha, 3 bytes (R, G, B) por pixel. */
	| { tipo: 'pixels'; pixels: Uint8Array; largura: number; altura: number; canais: 3 };

/**
 * Reduz a foto RGB para largura × altura e devolve o JPEG RGB, ou null se não conseguir. Sem
 * converter cor nenhuma: os valores dos pixels são os de antes. O padrão é recodificarNoNavegador.
 */
export type Recodificador = (
	imagem: ImagemDecodificavel,
	alvo: { largura: number; altura: number; qualidade: number }
) => Promise<Uint8Array | null>;

/** Uma página da extrema: o tamanho dela em pontos (1/72") e a foto. */
export type PaginaEmJpeg = { larguraPt: number; alturaPt: number; jpeg: Uint8Array };

/** Desenha cada página do PDF em JPEG. O padrão usa o pdf.js (rasterizarNoNavegador). */
export type Rasterizador = (
	bytes: Uint8Array,
	nome: string,
	ajuste: { dpi: number; qualidade: number },
	aoTerminarPagina: (feitas: number, total: number) => void
) => Promise<PaginaEmJpeg[]>;

/** As opções do contrato (tipos.ts) mais as peças trocáveis, usadas pelo teste. */
export type OpcoesComprimirInternas = OpcoesComprimir & {
	recodificador?: Recodificador;
	rasterizador?: Rasterizador;
};

/** O ResultadoCompressao de tipos.ts, mais um aviso opcional para a tela. */
export type ResultadoComprimir = ResultadoCompressao & {
	/** Ex.: o PDF tinha assinatura digital, que deixa de valer na cópia comprimida. */
	aviso?: string;
};

// ---- Entrada ------------------------------------------------------------------------------------

/** Comprime o PDF no nível pedido. Ver o topo do arquivo. */
export async function comprimirPdf(
	arquivo: ArquivoEntrada,
	nivel: NivelCompressao,
	opcoes: OpcoesComprimirInternas = {}
): Promise<ResultadoComprimir> {
	const { nome, bytes } = arquivo;
	if (detectarTipo(bytes) !== 'pdf') throw new ErroArqx(`"${nome}" não é um PDF.`, nome);
	const progresso: Progresso = opcoes.onProgresso ?? (() => {});
	const recodificar = opcoes.recodificador ?? recodificarNoNavegador;

	if (nivel === 'extrema') {
		return comprimirExtrema(arquivo, progresso, recodificar, opcoes.rasterizador ?? rasterizarNoNavegador);
	}
	progresso(0, 1, 'Lendo o PDF');
	const doc = await abrirComPdfLib(bytes, nome);
	const { bytes: novo, aviso } = await otimizar(doc, nome, nivel, recodificar, progresso);
	return resultado(arquivo, novo, true, aviso);
}

function resultado(
	arquivo: ArquivoEntrada,
	novo: Uint8Array | null,
	textoPreservado: boolean,
	aviso?: string
): ResultadoComprimir {
	const original = arquivo.bytes.length;
	const ganhou = novo !== null && novo.length < original * (1 - GANHO_MINIMO_ARQUIVO);
	const bytes = novo !== null && ganhou ? novo : arquivo.bytes;
	return {
		// Sem ganho, o que volta é o próprio original: chamar de "-comprimido" enganaria quem baixa
		// (e quem recebe), que acharia que o arquivo passou pela compressão.
		nome: nomeDeSaida(arquivo.nome, ganhou ? 'comprimido' : '', 'pdf'),
		bytes,
		tipo: 'application/pdf',
		original,
		final: bytes.length,
		semGanho: !ganhou,
		// Quando volta o original, o texto está lá como sempre esteve.
		textoPreservado: ganhou ? textoPreservado : true,
		...(ganhou && aviso ? { aviso } : {})
	};
}

/** O Cancelar da tela vem como erro de dentro do onProgresso: nunca engolir. */
function cancelado(e: unknown): boolean {
	return (e as Error | undefined)?.name === 'CanceladoArqx';
}

/**
 * Deixa a tela respirar entre uma imagem e outra (barra de progresso, botão Cancelar), sem
 * setTimeout: ver cederAVez em arquivos.ts, o mesmo dos outros motores.
 */
const ceder = cederAVez;

/**
 * Ler e salvar com o pdf-lib de uma vez, sem as pausas dele: elas são setTimeout (o freio da aba
 * em segundo plano, ver ceder) e as duas etapas são rápidas (meio segundo num catálogo de 28 MB).
 */
const SEM_PAUSAS = Infinity;

async function abrirComPdfLib(bytes: Uint8Array, nome: string): Promise<PDFDocument> {
	let doc: PDFDocument;
	try {
		doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, parseSpeed: SEM_PAUSAS });
	} catch {
		throw new ErroArqx(`Não consegui abrir "${nome}". O arquivo pode estar corrompido.`, nome);
	}
	// O pdf-lib não decifra: regravar um PDF protegido estragaria todas as imagens e textos dele.
	if (doc.isEncrypted) {
		throw new ErroArqx(
			`"${nome}" tem proteção (senha ou bloqueio de edição). Tire a proteção e tente de novo, ou use a compressão extrema.`,
			nome
		);
	}
	return doc;
}

// ---- Leve e recomendada -------------------------------------------------------------------------

async function otimizar(
	doc: PDFDocument,
	nome: string,
	nivel: 'leve' | 'recomendada',
	recodificar: Recodificador,
	progresso: Progresso
): Promise<{ bytes: Uint8Array; aviso?: string }> {
	const ctx = doc.context;
	const paginas = listarPaginas(ctx);
	if (!paginas.length) {
		throw new ErroArqx(`Não consegui abrir "${nome}". O arquivo pode estar corrompido.`, nome);
	}
	const aviso = temAssinatura(ctx) ? AVISO_ASSINATURA : undefined;

	for (const p of paginas) p.dict.delete(THUMB);
	if (nivel === 'recomendada') tirarDadosDeEdicao(ctx, paginas);
	// Antes de listar as imagens: miniatura e dado de edição viram órfãos e nem entram na lista.
	recolherOrfaos(ctx);

	if (nivel === 'recomendada') {
		const candidatas = listarImagens(ctx);
		if (candidatas.length) {
			const usos = await medirAosPoucos(ctx, paginas, progresso);
			const cmyk = refazedorNoWorker();
			try {
				for (const [i, c] of candidatas.entries()) {
					progresso(i, candidatas.length, 'Reduzindo as imagens');
					await ceder();
					try {
						await recomprimirImagem(ctx, c, usos, recodificar, cmyk.refazer);
					} catch {
						// Foto que não abriu (formato estranho, memória): fica a original, segue a próxima.
					}
				}
			} finally {
				cmyk.encerrar();
			}
			progresso(candidatas.length, candidatas.length, 'Reduzindo as imagens');
		}
	}

	progresso(0, 1, 'Salvando');
	await comprimirStreamsCrus(ctx);
	recolherOrfaos(ctx);
	exigirVersao15(ctx);
	await ceder();
	const bytes = await doc.save({
		useObjectStreams: true,
		addDefaultPage: false,
		updateFieldAppearances: false,
		objectsPerTick: SEM_PAUSAS
	});
	progresso(1, 1, 'Salvando');
	return { bytes, aviso };
}

// ---- Estrutura do PDF ---------------------------------------------------------------------------

const nomePdf = (s: string) => PDFName.of(s);
const TYPE = nomePdf('Type');
const SUBTYPE = nomePdf('Subtype');
const PAGES = nomePdf('Pages');
const PAGE = nomePdf('Page');
const KIDS = nomePdf('Kids');
const RESOURCES = nomePdf('Resources');
const CONTENTS = nomePdf('Contents');
const XOBJECT = nomePdf('XObject');
const PATTERN = nomePdf('Pattern');
const PATTERN_TYPE = nomePdf('PatternType');
const IMAGE = nomePdf('Image');
const FORM = nomePdf('Form');
const MATRIX = nomePdf('Matrix');
const BBOX = nomePdf('BBox');
const ANNOTS = nomePdf('Annots');
const AP = nomePdf('AP');
const RECT = nomePdf('Rect');
const THUMB = nomePdf('Thumb');
const PIECE_INFO = nomePdf('PieceInfo');
const USER_UNIT = nomePdf('UserUnit');
const LENGTH = nomePdf('Length');
const FILTER = nomePdf('Filter');
const DECODE_PARMS = nomePdf('DecodeParms');
const DECODE = nomePdf('Decode');
const WIDTH = nomePdf('Width');
const HEIGHT = nomePdf('Height');
const BITS = nomePdf('BitsPerComponent');
const COLOR_SPACE = nomePdf('ColorSpace');
const IMAGE_MASK = nomePdf('ImageMask');
const SMASK = nomePdf('SMask');
const MASK = nomePdf('Mask');
const MATTE = nomePdf('Matte');
const G = nomePdf('G');
const N = nomePdf('N');
const PREDICTOR = nomePdf('Predictor');
const COLORS = nomePdf('Colors');
const COLUMNS = nomePdf('Columns');
const COLOR_TRANSFORM = nomePdf('ColorTransform');
const BYTE_RANGE = nomePdf('ByteRange');
const METADATA = nomePdf('Metadata');
const TYPE3 = nomePdf('Type3');
const PARENT = nomePdf('Parent');
const P = nomePdf('P');
const DCT = nomePdf('DCTDecode');
const FLATE = nomePdf('FlateDecode');
const DEVICE_GRAY = nomePdf('DeviceGray');
const DEVICE_RGB = nomePdf('DeviceRGB');
const DEVICE_CMYK = nomePdf('DeviceCMYK');
const ICC_BASED = nomePdf('ICCBased');

function dicionario(ctx: PDFContext, obj: PDFObject | undefined): PDFDict | undefined {
	const o = ctx.lookup(obj);
	return o instanceof PDFDict ? o : undefined;
}

function numero(ctx: PDFContext, obj: PDFObject | undefined): number | undefined {
	const o = ctx.lookup(obj);
	return o instanceof PDFNumber ? o.asNumber() : undefined;
}

function numeros(ctx: PDFContext, obj: PDFObject | undefined): number[] | undefined {
	const o = ctx.lookup(obj);
	if (!(o instanceof PDFArray)) return undefined;
	const v = o.asArray().map((x) => numero(ctx, x));
	return v.every((n): n is number => n !== undefined && Number.isFinite(n)) ? (v as number[]) : undefined;
}

type Pagina = { dict: PDFDict; recursos?: PDFDict; unidade: number };

/**
 * As páginas, pela árvore do catálogo, com os recursos herdados dos nós de cima. Feito à mão (e
 * não pelo getPages do pdf-lib) para aguentar árvore malformada sem derrubar tudo.
 */
function listarPaginas(ctx: PDFContext): Pagina[] {
	const raiz = dicionario(ctx, ctx.trailerInfo.Root);
	const arvore = raiz && dicionario(ctx, raiz.get(PAGES));
	if (!arvore) return [];
	const paginas: Pagina[] = [];
	const vistos = new Set<PDFDict>();
	const pilha: { no: PDFDict; recursos?: PDFDict }[] = [{ no: arvore }];
	while (pilha.length) {
		const { no, recursos: herdados } = pilha.pop()!;
		if (vistos.has(no)) continue;
		vistos.add(no);
		const recursos = dicionario(ctx, no.get(RESOURCES)) ?? herdados;
		const tipo = ctx.lookup(no.get(TYPE));
		const filhos = ctx.lookup(no.get(KIDS));
		if (tipo !== PAGE && filhos instanceof PDFArray) {
			// De trás para a frente: a pilha devolve na ordem certa.
			for (const f of filhos.asArray().slice().reverse()) {
				const d = dicionario(ctx, f);
				if (d) pilha.push({ no: d, recursos });
			}
		} else if (tipo === PAGE || tipo !== PAGES) {
			const unidade = numero(ctx, no.get(USER_UNIT));
			paginas.push({ dict: no, recursos, unidade: unidade && unidade > 0 ? unidade : 1 });
		}
	}
	return paginas;
}

/** Tem assinatura digital? Regravar o arquivo invalida a assinatura (ela confere os bytes). */
function temAssinatura(ctx: PDFContext): boolean {
	for (const [, o] of ctx.enumerateIndirectObjects()) {
		if (o instanceof PDFDict && ctx.lookup(o.get(BYTE_RANGE)) instanceof PDFArray && o.has(CONTENTS)) return true;
	}
	return false;
}

/**
 * Tira o pacote de edição do Illustrator/Photoshop (/PieceInfo): é onde o "Preservar recursos de
 * edição" guarda o arquivo .ai inteiro, com as fotos no tamanho original. Ele não aparece na tela
 * nem na impressão, e sem tirá-lo a recomendada mal mexeria num PDF salvo pelo Illustrator.
 */
function tirarDadosDeEdicao(ctx: PDFContext, paginas: Pagina[]): void {
	for (const p of paginas) p.dict.delete(PIECE_INFO);
	dicionario(ctx, ctx.trailerInfo.Root)?.delete(PIECE_INFO);
	for (const [, o] of ctx.enumerateIndirectObjects()) {
		if (o instanceof PDFStream && ctx.lookup(o.dict.get(SUBTYPE)) === FORM) o.dict.delete(PIECE_INFO);
	}
}

/**
 * Apaga os objetos que ninguém alcança a partir do catálogo e das informações do documento: as
 * sobras de cada "salvar" incremental, o que perdeu a referência acima e as versões antigas das
 * imagens trocadas. É o mesmo que o leitor enxerga, então nada visível sai.
 */
function recolherOrfaos(ctx: PDFContext): void {
	const vivos = new Set<PDFRef>();
	const { Root, Info, Encrypt, ID } = ctx.trailerInfo;
	const pilha: (PDFObject | undefined)[] = [Root, Info, Encrypt, ID];
	while (pilha.length) {
		const o = pilha.pop();
		if (o instanceof PDFRef) {
			if (vivos.has(o)) continue;
			vivos.add(o);
			pilha.push(ctx.lookup(o));
		} else if (o instanceof PDFDict) {
			for (const v of o.values()) pilha.push(v);
		} else if (o instanceof PDFArray) {
			for (const v of o.asArray()) pilha.push(v);
		} else if (o instanceof PDFStream) {
			// O /Length vira número direto quando o pdf-lib salva: o objeto à parte dele sobraria.
			for (const [k, v] of o.dict.entries()) if (k !== LENGTH) pilha.push(v);
		}
	}
	for (const [ref] of ctx.enumerateIndirectObjects()) if (!vivos.has(ref)) ctx.delete(ref);
}

/**
 * Stream gravado sem compressão nenhuma (acontece com conteúdo de página, fonte e imagem de alguns
 * programas) ganha Flate, que não perde nada. O XMP (/Metadata) fica cru, como pede a norma, para
 * programas de fora do PDF conseguirem ler.
 */
async function comprimirStreamsCrus(ctx: PDFContext): Promise<void> {
	for (const [ref, o] of ctx.enumerateIndirectObjects()) {
		if (!(o instanceof PDFRawStream)) continue;
		const d = o.dict;
		if (d.has(FILTER) || d.has(DECODE_PARMS) || ctx.lookup(d.get(TYPE)) === METADATA) continue;
		const crus = o.contents;
		if (crus.length < 256) continue;
		if (crus.length > 4 * 1024 * 1024) await ceder();
		const comprimido = zlibSync(crus, { level: 9 });
		if (comprimido.length + 24 >= crus.length) continue;
		d.set(FILTER, FLATE);
		d.set(LENGTH, PDFNumber.of(comprimido.length));
		ctx.assign(ref, PDFRawStream.of(d, comprimido));
	}
}

/** Object streams são do PDF 1.5. Leitor nenhum liga para o cabeçalho, mas fica correto. */
function exigirVersao15(ctx: PDFContext): void {
	const m = /%PDF-(\d+)\.(\d+)/.exec(ctx.header.toString());
	if (m && Number(m[1]) === 1 && Number(m[2]) < 5) ctx.header = PDFHeader.forVersion(1, 5);
}

// ---- Imagens: quais dá para refazer -------------------------------------------------------------

type Candidata = {
	ref: PDFRef;
	stream: PDFRawStream;
	largura: number;
	altura: number;
	/** jpeg: DCTDecode; flate: FlateDecode; cru: sem filtro. */
	origem: 'jpeg' | 'flate' | 'cru';
	/** 1 = cinza, 3 = RGB, 4 = CMYK. */
	canais: 1 | 3 | 4;
	/** Preditor do Flate (1 = nenhum). */
	preditor: number;
	/** /ColorTransform do PDF, quando vale (JPEG sem marcador Adobe). */
	transformacao?: number;
};

function listarImagens(ctx: PDFContext): Candidata[] {
	const objetos = ctx.enumerateIndirectObjects();
	// A máscara de uma imagem também é imagem, mas em JPEG ganharia borda borrada e manchas.
	const mascaras = new Set<PDFRef>();
	for (const [, o] of objetos) {
		if (!(o instanceof PDFStream) || ctx.lookup(o.dict.get(SUBTYPE)) !== IMAGE) continue;
		for (const k of [SMASK, MASK]) {
			const v = o.dict.get(k);
			if (v instanceof PDFRef) mascaras.add(v);
		}
	}
	const lista: Candidata[] = [];
	for (const [ref, o] of objetos) {
		if (!(o instanceof PDFRawStream) || mascaras.has(ref)) continue;
		const c = classificar(ctx, ref, o);
		if (c) lista.push(c);
	}
	return lista;
}

/**
 * Quantos canais tem o espaço de cor, se for um que dá para refazer. O perfil ICC continua valendo
 * para a foto nova, porque os valores dos pixels não mudam de sentido.
 */
function canaisDoEspaco(ctx: PDFContext, obj: PDFObject | undefined): 1 | 3 | 4 | null {
	const cs = ctx.lookup(obj);
	if (cs === DEVICE_GRAY) return 1;
	if (cs === DEVICE_RGB) return 3;
	if (cs === DEVICE_CMYK) return 4;
	if (cs instanceof PDFArray && cs.size() === 2 && ctx.lookup(cs.get(0)) === ICC_BASED) {
		const perfil = ctx.lookup(cs.get(1));
		const n = perfil instanceof PDFStream ? numero(ctx, perfil.dict.get(N)) : undefined;
		if (n === 1 || n === 3 || n === 4) return n;
	}
	return null;
}

/** O filtro único da imagem; null = sem filtro; false = encadeado ou desconhecido. */
function filtroUnico(ctx: PDFContext, d: PDFDict): PDFName | null | false {
	const f = ctx.lookup(d.get(FILTER));
	if (f === undefined) return null;
	if (f instanceof PDFName) return f;
	if (f instanceof PDFArray) {
		if (f.size() === 0) return null;
		const g = ctx.lookup(f.get(0));
		if (f.size() === 1 && g instanceof PDFName) return g;
	}
	return false;
}

function parametrosDoFiltro(ctx: PDFContext, d: PDFDict): PDFDict | undefined {
	const p = ctx.lookup(d.get(DECODE_PARMS));
	if (p instanceof PDFArray) return p.size() ? dicionario(ctx, p.get(0)) : undefined;
	return p instanceof PDFDict ? p : undefined;
}

function classificar(ctx: PDFContext, ref: PDFRef, stream: PDFRawStream): Candidata | null {
	const d = stream.dict;
	if (ctx.lookup(d.get(SUBTYPE)) !== IMAGE) return null;
	const mascara = ctx.lookup(d.get(IMAGE_MASK));
	if (mascara instanceof PDFBool && mascara.asBoolean()) return null;
	if (numero(ctx, d.get(BITS)) !== 8) return null;
	const largura = numero(ctx, d.get(WIDTH)) ?? 0;
	const altura = numero(ctx, d.get(HEIGHT)) ?? 0;
	if (!Number.isInteger(largura) || !Number.isInteger(altura) || largura < 1 || altura < 1) return null;
	if (largura * altura > MAX_PIXELS_IMAGEM || stream.contents.length < MIN_BYTES_IMAGEM) return null;
	// /Mask em lista é "esta cor vira transparente": com o JPEG a cor muda um pouco e o furo some.
	if (ctx.lookup(d.get(MASK)) instanceof PDFArray) return null;
	// Com /Matte a máscara precisa ter o tamanho exato da foto (a cor vem pré-misturada com ela).
	const smask = ctx.lookup(d.get(SMASK));
	if (smask instanceof PDFStream && smask.dict.has(MATTE)) return null;
	const canais = canaisDoEspaco(ctx, d.get(COLOR_SPACE));
	if (!canais) return null;
	// O /Decode continua valendo (os valores não mudam), mas precisa ser um que se entenda.
	if (d.has(DECODE) && numeros(ctx, d.get(DECODE))?.length !== canais * 2) return null;

	const filtro = filtroUnico(ctx, d);
	const parms = parametrosDoFiltro(ctx, d);
	const base = { ref, stream, largura, altura, canais, preditor: 1 };

	if (filtro === DCT) {
		const info = lerJpeg(stream.contents);
		if (!info || info.precisao !== 8 || ![0xc0, 0xc1, 0xc2].includes(info.sof)) return null;
		if (info.largura !== largura || info.altura !== altura || info.componentes !== canais) return null;
		// /ColorTransform do PDF (o Photoshop grava): pela norma, o marcador Adobe do JPEG manda e
		// ele é ignorado. Sem o marcador, cinza e CMYK levam o valor para o decodificador do pdf.js;
		// RGB fica como está, porque o do navegador não tem como receber a instrução.
		const transformacao = parms && numero(ctx, parms.get(COLOR_TRANSFORM));
		if (transformacao !== undefined && !info.adobe && canais === 3) return null;
		return { ...base, origem: 'jpeg', transformacao: info.adobe ? undefined : transformacao };
	}
	if (filtro === FLATE) {
		const preditor = parms ? (numero(ctx, parms.get(PREDICTOR)) ?? 1) : 1;
		if (preditor !== 1) {
			if (preditor !== 2 && (preditor < 10 || preditor > 15)) return null;
			// O preditor confere linha a linha: precisa bater com a própria imagem.
			if ((numero(ctx, parms!.get(COLORS)) ?? 1) !== canais) return null;
			if ((numero(ctx, parms!.get(BITS)) ?? 8) !== 8) return null;
			if ((numero(ctx, parms!.get(COLUMNS)) ?? 1) !== largura) return null;
		}
		return { ...base, origem: 'flate', preditor };
	}
	if (filtro === null && !parms) return { ...base, origem: 'cru' };
	return null;
}

// ---- Imagens: refazer ---------------------------------------------------------------------------

/**
 * Tamanho da foto nova: no máximo RECOMENDADA.ladoMaximo no lado maior e, quando se sabe em que
 * tamanho ela aparece (uso), o bastante para RECOMENDADA.dpi ali. Nunca aumenta.
 */
export function tamanhoAlvo(largura: number, altura: number, uso?: Uso): { largura: number; altura: number } {
	const lado = Math.max(largura, altura);
	let escala = Math.min(1, RECOMENDADA.ladoMaximo / lado);
	if (uso) {
		const precisa = Math.max(
			(uso.x * RECOMENDADA.dpi) / 72 / largura,
			(uso.y * RECOMENDADA.dpi) / 72 / altura
		);
		if (precisa * RECOMENDADA.folga < 1) {
			escala = Math.min(escala, Math.max(precisa, RECOMENDADA.ladoMinimo / lado));
		}
	}
	return {
		largura: Math.max(1, Math.round(largura * escala)),
		altura: Math.max(1, Math.round(altura * escala))
	};
}

async function recomprimirImagem(
	ctx: PDFContext,
	c: Candidata,
	usos: UsoDasImagens,
	recodificar: Recodificador,
	refazerCmyk: RefazedorCmyk
): Promise<boolean> {
	const { largura, altura, stream, canais } = c;
	const alvo = tamanhoAlvo(largura, altura, usos.incertas.has(c.ref) ? undefined : usos.tamanhos.get(c.ref));

	let novo: Uint8Array | null;
	if (canais === 3) {
		// RGB: o canvas do navegador (rápido, nativo). O JPEG vai direto, sem decodificar aqui.
		let imagem: ImagemDecodificavel;
		if (c.origem === 'jpeg') {
			imagem = { tipo: 'jpeg', bytes: jpegSemExtras(stream.contents), largura, altura, canais };
		} else {
			const pixels = pixelsDe(c);
			if (!pixels) return false;
			imagem = { tipo: 'pixels', pixels, largura, altura, canais };
		}
		novo = await recodificar(imagem, { ...alvo, qualidade: RECOMENDADA.qualidade });
	} else {
		// Cinza e CMYK: em JavaScript, guardando os valores como estão, no worker (ver
		// refazedorNoWorker). Os bytes vão sem cópia, então nunca os do próprio PDF: uma cópia.
		novo = await refazerCmyk(() => {
			let dados: Uint8Array | null;
			if (c.origem === 'jpeg') dados = stream.contents.slice();
			else {
				dados = pixelsDe(c);
				if (dados === stream.contents) dados = dados.slice();
			}
			if (!dados) return null;
			return {
				origem: c.origem === 'jpeg' ? 'jpeg' : 'pixels',
				dados,
				largura,
				altura,
				canais: canais as 1 | 4,
				transformacao: c.transformacao,
				alvo,
				qualidade: RECOMENDADA.qualidade
			};
		});
	}

	if (!novo || novo.length > stream.contents.length * (1 - RECOMENDADA.ganhoMinimo)) return false;
	const info = lerJpeg(novo);
	// Mesmo número de canais: o /ColorSpace e o /Decode de antes continuam valendo.
	if (!info || info.precisao !== 8 || info.componentes !== canais || info.largura < 1 || info.altura < 1) return false;

	const d = stream.dict.clone(ctx);
	d.set(WIDTH, PDFNumber.of(info.largura));
	d.set(HEIGHT, PDFNumber.of(info.altura));
	d.set(BITS, PDFNumber.of(8));
	d.set(FILTER, DCT);
	d.set(LENGTH, PDFNumber.of(novo.length));
	d.delete(DECODE_PARMS);
	// Todo o resto fica: /ColorSpace, /Decode, /SMask, /Mask, /Intent, /OC (camada), /StructParent…
	ctx.assign(c.ref, PDFRawStream.of(d, novo));
	return true;
}

/** Os pixels de uma imagem Flate ou sem filtro, se fecharem exatamente com largura × altura × canais. */
function pixelsDe(c: Candidata): Uint8Array | null {
	let pixels: Uint8Array | null = c.stream.contents;
	if (c.origem === 'flate') {
		// O tamanho certo já se sabe (mais um byte por linha no preditor do PNG): o que passar
		// disso não é esta imagem, e a foto fica como está.
		const esperado = c.largura * c.altura * c.canais + (c.preditor >= 10 ? c.altura : 0);
		let inflado: Uint8Array | null;
		try {
			inflado = inflar(c.stream.contents, esperado);
		} catch {
			return null;
		}
		pixels = inflado && desfazerPreditor(inflado, c.preditor, c.canais, c.largura);
	}
	return pixels && pixels.length === c.largura * c.altura * c.canais ? pixels : null;
}

/** Cabeçalho de um JPEG: o necessário para conferir que ele é o que o PDF diz que é. */
export type InfoJpeg = {
	largura: number;
	altura: number;
	componentes: number;
	precisao: number;
	sof: number;
	/** Tem o marcador Adobe (APP14) antes do quadro: é ele que diz se há conversão de cor. */
	adobe: boolean;
};

export function lerJpeg(b: Uint8Array): InfoJpeg | null {
	if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
	let i = 2;
	let adobe = false;
	while (i + 4 <= b.length) {
		if (b[i] !== 0xff) return null;
		const m = b[i + 1];
		if (m === 0xff) {
			i++; // byte de preenchimento antes do marcador
			continue;
		}
		if (m === 0x01 || m === 0xd8 || (m >= 0xd0 && m <= 0xd7)) {
			i += 2;
			continue;
		}
		if (m === 0xd9 || m === 0xda) return null; // chegou nos dados sem achar o SOF
		const tamanho = (b[i + 2] << 8) | b[i + 3];
		if (tamanho < 2) return null;
		const s = i + 4;
		if (m === 0xee && tamanho >= 7 && texto(b, s, s + 5) === 'Adobe') adobe = true;
		// SOF0 a SOF15, menos DHT (C4), JPG (C8) e DAC (CC), que dividem a faixa.
		if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
			if (s + 6 > b.length) return null;
			return {
				sof: m,
				precisao: b[s],
				altura: (b[s + 1] << 8) | b[s + 2],
				largura: (b[s + 3] << 8) | b[s + 4],
				componentes: b[s + 5],
				adobe
			};
		}
		i += 2 + tamanho;
	}
	return null;
}

/**
 * O JPEG sem EXIF, perfil de cor, comentário e afins. O leitor de PDF ignora tudo isso (a cor vem
 * do /ColorSpace do PDF), mas o navegador não: giraria a foto pela orientação do EXIF e mudaria a
 * cor pelo perfil. Ficam o JFIF (APP0) e o Adobe (APP14), que dizem como ler as cores.
 */
export function jpegSemExtras(b: Uint8Array): Uint8Array {
	const partes: Uint8Array[] = [b.subarray(0, 2)];
	let i = 2;
	while (i + 4 <= b.length && b[i] === 0xff) {
		const m = b[i + 1];
		if (m === 0xff) {
			i++;
			continue;
		}
		if (m === 0xda) break; // daqui em diante (os dados) vai inteiro
		if (m === 0x01 || m === 0xd8 || (m >= 0xd0 && m <= 0xd7)) {
			partes.push(b.subarray(i, i + 2));
			i += 2;
			continue;
		}
		const fim = i + 2 + ((b[i + 2] << 8) | b[i + 3]);
		const extra = (m >= 0xe1 && m <= 0xed) || m === 0xef || m === 0xfe;
		if (!extra) partes.push(b.subarray(i, fim));
		i = fim;
	}
	partes.push(b.subarray(i));
	return juntarBytes(partes);
}

function juntarBytes(partes: Uint8Array[], separador?: number): Uint8Array {
	const extra = separador === undefined ? 0 : partes.length;
	const saida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0) + extra);
	let i = 0;
	for (const p of partes) {
		saida.set(p, i);
		i += p.length;
		if (separador !== undefined) saida[i++] = separador;
	}
	return saida;
}

/** O que o inflar lança quando o conteúdo aberto passa do teto. */
const PASSOU_DO_TETO = 'Conteúdo aberto maior que o teto';
/**
 * Pedaço comprimido entregue de cada vez ao fflate. O Flate chega a 1:1032, então 16 KB abrem no
 * máximo uns 16 MB antes de o teto ser conferido de novo.
 */
const PEDACO_DO_INFLAR = 16 * 1024;

function inflarAosPedacos(dados: Uint8Array, teto: number, cru: boolean): Uint8Array | null {
	const partes: Uint8Array[] = [];
	let total = 0;
	const receber = (parte: Uint8Array) => {
		total += parte.length;
		if (total > teto) throw new Error(PASSOU_DO_TETO);
		partes.push(parte);
	};
	const d = cru ? new Inflate(receber) : new Unzlib(receber);
	try {
		if (!dados.length) d.push(dados, true);
		for (let i = 0; i < dados.length; i += PEDACO_DO_INFLAR) {
			d.push(dados.subarray(i, i + PEDACO_DO_INFLAR), i + PEDACO_DO_INFLAR >= dados.length);
		}
	} catch (e) {
		if ((e as Error)?.message === PASSOU_DO_TETO) throw e;
		// Stream com o fim estragado (comum em PDF regravado por programa ruim): vale o que abriu,
		// como fazem os leitores. Se nada abriu, não é Flate deste jeito.
		if (!total) return null;
	}
	return juntarBytes(partes);
}

/**
 * Abre o Flate aos pedaços, parando no teto. Sem teto, um PDF de 200 KB com uma "bomba" de Flate
 * (zeros comprimidos) pede 200 MB à aba, e um de 2 MB derruba o celular (medido em 01/12/2026).
 * Tenta com o cabeçalho zlib (o normal) e sem ele (há PDF assim). Passou do teto: lança erro, e
 * quem chama deixa a imagem como está ou desiste de medir aquela página.
 */
function inflar(dados: Uint8Array, teto: number): Uint8Array | null {
	return inflarAosPedacos(dados, teto, false) ?? inflarAosPedacos(dados, teto, true);
}

/** O inflar, exportado para o teste. */
export const inflarComTeto = inflar;

/**
 * Desfaz o preditor do Flate (8 bits por componente): 2 é o do TIFF; 10 a 15 são os do PNG, com
 * um byte no começo de cada linha dizendo qual dos cinco filtros ela usou. Devolve null se
 * aparecer filtro desconhecido.
 */
export function desfazerPreditor(dados: Uint8Array, preditor: number, cores: number, colunas: number): Uint8Array | null {
	if (preditor === 1) return dados;
	const bpp = cores;
	const linha = colunas * cores;
	if (preditor === 2) {
		const saida = dados.slice();
		for (let ini = 0; ini + linha <= saida.length; ini += linha) {
			for (let x = bpp; x < linha; x++) saida[ini + x] = (saida[ini + x] + saida[ini + x - bpp]) & 0xff;
		}
		return saida;
	}
	if (preditor < 10 || preditor > 15) return null;
	const linhas = Math.floor(dados.length / (linha + 1));
	const saida = new Uint8Array(linhas * linha);
	for (let y = 0; y < linhas; y++) {
		const filtro = dados[y * (linha + 1)];
		const de = y * (linha + 1) + 1;
		const para = y * linha;
		const acima = para - linha;
		switch (filtro) {
			case 0:
				saida.set(dados.subarray(de, de + linha), para);
				break;
			case 1:
				for (let x = 0; x < linha; x++) saida[para + x] = dados[de + x] + (x >= bpp ? saida[para + x - bpp] : 0);
				break;
			case 2:
				for (let x = 0; x < linha; x++) saida[para + x] = dados[de + x] + (y ? saida[acima + x] : 0);
				break;
			case 3:
				for (let x = 0; x < linha; x++) {
					const a = x >= bpp ? saida[para + x - bpp] : 0;
					const b = y ? saida[acima + x] : 0;
					saida[para + x] = dados[de + x] + ((a + b) >> 1);
				}
				break;
			case 4:
				for (let x = 0; x < linha; x++) {
					const a = x >= bpp ? saida[para + x - bpp] : 0;
					const b = y ? saida[acima + x] : 0;
					const c = y && x >= bpp ? saida[acima + x - bpp] : 0;
					const p = a + b - c;
					const pa = Math.abs(p - a);
					const pb = Math.abs(p - b);
					const pc = Math.abs(p - c);
					saida[para + x] = dados[de + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
				}
				break;
			default:
				return null;
		}
	}
	return saida;
}

// JPEG cinza e CMYK são abertos pelo decodificador de JPEG do próprio pdf.js, que é JavaScript puro
// (roda igual no navegador e no teste) e devolve os valores como estão gravados, do jeito que o
// leitor de PDF os lê. O do navegador não serve para CMYK: ele "desinverte" sempre, como se toda foto
// CMYK fosse do Photoshop, mas no PDF quem diz isso é o /Decode.

let decodificadores: Promise<ModuloDecodificadores> | null = null;

function carregarDecodificadores(): Promise<ModuloDecodificadores> {
	decodificadores ??= (
		// @ts-ignore -- o pdf.js não publica tipos para os decodificadores de imagem
		import('pdfjs-dist/image_decoders/pdf.image_decoders.min.mjs') as Promise<ModuloDecodificadores>
	).then((m) => {
		m.setVerbosityLevel?.(0); // sem o aviso de "ICC indisponível" no console a cada foto
		return m;
	});
	return decodificadores;
}

/** Refaz a foto cinza ou CMYK aqui mesmo, na aba (sem worker: teste, navegador antigo). */
async function refazerNaAba(pedido: PedidoFoto): Promise<Uint8Array | null> {
	const { JpegImage } = await carregarDecodificadores();
	return refazerFoto(pedido, JpegImage);
}

/** Refaz uma foto cinza ou CMYK. `montar` pode ser chamada de novo (se o worker cair no meio). */
export type RefazedorCmyk = (montar: () => PedidoFoto | null) => Promise<Uint8Array | null>;

/** O worker caiu ou não abriu: a foto é refeita na aba, e as próximas também. */
class WorkerIndisponivel extends Error {}

/**
 * Refaz as fotos cinza e CMYK num worker (fotoCmyk.worker.ts), uma de cada vez, para a tela não
 * parar enquanto o JavaScript abre e grava cada uma. Sem Worker (teste no node) ou se ele falhar ao
 * abrir, faz na aba, como antes. `encerrar` derruba o worker no fim da compressão: a memória dele
 * volta na hora, e um Cancelar no meio de uma foto grande não fica rodando à toa.
 */
function refazedorNoWorker(): { refazer: RefazedorCmyk; encerrar: () => void } {
	let worker: Worker | null = null;
	let indisponivel = typeof Worker !== 'function';
	let seq = 0;
	const pendentes = new Map<number, { ok: (r: Uint8Array | null) => void; falha: (e: Error) => void }>();

	const derrubar = (motivo: Error) => {
		worker?.terminate();
		worker = null;
		for (const p of pendentes.values()) p.falha(motivo);
		pendentes.clear();
	};

	async function abrir(): Promise<Worker | null> {
		if (indisponivel) return null;
		if (worker) return worker;
		try {
			const { default: FotoWorker } = await import('./fotoCmyk.worker?worker');
			const w = new FotoWorker();
			w.onmessage = (e: MessageEvent<{ id: number; jpeg?: Uint8Array | null; erro?: string }>) => {
				const p = pendentes.get(e.data.id);
				pendentes.delete(e.data.id);
				if (!p) return;
				if (e.data.erro !== undefined) p.falha(new Error(e.data.erro));
				else p.ok(e.data.jpeg ?? null);
			};
			w.onerror = () => {
				indisponivel = true;
				derrubar(new WorkerIndisponivel('O worker das fotos caiu'));
			};
			worker = w;
			return w;
		} catch {
			indisponivel = true;
			return null;
		}
	}

	const refazer: RefazedorCmyk = async (montar) => {
		const w = await abrir();
		const pedido = montar();
		if (!pedido) return null;
		if (!w) return refazerNaAba(pedido);
		try {
			return await new Promise<Uint8Array | null>((ok, falha) => {
				const id = ++seq;
				pendentes.set(id, { ok, falha });
				// Os bytes vão sem cópia (transfer): por isso o pedido é montado de novo se o worker cair.
				w.postMessage({ id, pedido }, [pedido.dados.buffer]);
			});
		} catch (e) {
			if (!(e instanceof WorkerIndisponivel)) throw e; // a foto não abriu: fica a original
			const deNovo = montar();
			return deNovo ? refazerNaAba(deNovo) : null;
		}
	};

	return { refazer, encerrar: () => derrubar(new WorkerIndisponivel('Compressão encerrada')) };
}

// Reduzir e gravar JPEG em JavaScript (cinza e CMYK): em jpegCru.ts, que também roda no worker.

// ---- Tamanho em que cada imagem aparece ---------------------------------------------------------
//
// A foto de 3000 px que aparece com 5 cm na página tem 1500 DPI ali: dá para reduzir a uns 400 px
// sem diferença nenhuma, nem com zoom. Para saber o tamanho, lê-se o conteúdo de cada página como o
// leitor lê: a matriz de transformação (cm, q, Q) até o "Do" que desenha a imagem, entrando nos
// formulários (com a /Matrix deles), nos padrões de ladrilho e nas aparências de anotação. A mesma
// imagem usada em vários lugares fica com o maior tamanho.
//
// Na dúvida a imagem fica "incerta" e só vale o teto de pixels: conteúdo que não abriu, formulário
// em ciclo, fonte Type3 e máscara suave (que desenham num tamanho que esta leitura não acompanha).

/** Maior tamanho, em pontos (1/72"), em que a imagem aparece: ao longo da largura e da altura dela. */
export type Uso = { x: number; y: number };
export type UsoDasImagens = { tamanhos: Map<PDFRef, Uso>; incertas: Set<PDFRef> };

type Matriz = [number, number, number, number, number, number];
const IDENTIDADE: Matriz = [1, 0, 0, 1, 0, 0];

/** m depois de n (convenção do PDF: vetor linha, [x y 1] × m × n). */
function vezes(m: Matriz, n: Matriz): Matriz {
	return [
		m[0] * n[0] + m[1] * n[2],
		m[0] * n[1] + m[1] * n[3],
		m[2] * n[0] + m[3] * n[2],
		m[2] * n[1] + m[3] * n[3],
		m[4] * n[0] + m[5] * n[2] + n[4],
		m[4] * n[1] + m[5] * n[3] + n[5]
	];
}

/**
 * Quanto a matriz estica no máximo (maior valor singular). Serve para levar o tamanho medido
 * dentro de um formulário para fora dele: com escala e rotação é exato; com distorção, fica
 * para cima, que é o lado seguro (a foto reduz menos).
 */
function maiorEscala(m: Matriz): number {
	const [a, b, c, d] = m;
	const s = a * a + b * b + c * c + d * d;
	const det = a * d - b * c;
	return Math.sqrt((s + Math.sqrt(Math.max(0, s * s - 4 * det * det))) / 2);
}

function lerMatriz(ctx: PDFContext, obj: PDFObject | undefined): Matriz | null {
	const v = numeros(ctx, obj);
	return v && v.length === 6 ? (v as Matriz) : null;
}

function guardar(mapa: Map<PDFRef, Uso>, ref: PDFRef, uso: Uso): void {
	const atual = mapa.get(ref);
	if (!atual) mapa.set(ref, { x: uso.x, y: uso.y });
	else {
		atual.x = Math.max(atual.x, uso.x);
		atual.y = Math.max(atual.y, uso.y);
	}
}

/**
 * Conteúdo de um stream, já sem o filtro, sem passar de `teto` bytes (Flate pelo fflate, aos
 * pedaços; o resto pelo pdf-lib). O decodificador do pdf-lib não tem teto: só entra para os filtros
 * raros (LZW, ASCII85…) e para o Flate com preditor, que conteúdo de página quase nunca usa. Risco
 * aceito: a bomba de descompressão nesse caminho derruba a aba, sem vazar nada.
 */
function decodificar(s: PDFStream, teto = Infinity): Uint8Array {
	if (!(s instanceof PDFRawStream)) {
		// Stream criado na memória pelo pdf-lib (não veio do arquivo): o getContents dele já
		// sai comprimido; o texto dos operadores está no getUnencodedContents.
		const criado = s as PDFStream & { getUnencodedContents?: () => Uint8Array };
		return criado.getUnencodedContents ? criado.getUnencodedContents() : s.getContents();
	}
	const ctx = s.dict.context;
	const filtro = filtroUnico(ctx, s.dict);
	if (filtro === null) return s.contents;
	if (filtro === FLATE && !s.dict.has(DECODE_PARMS)) {
		const r = inflar(s.contents, teto);
		if (r) return r;
	}
	return decodePDFRawStream(s).decode();
}

class MedicaoDeUso {
	readonly tamanhos = new Map<PDFRef, Uso>();
	readonly incertas = new Set<PDFRef>();
	private readonly ctx: PDFContext;
	/** Formulários já lidos (com recursos próprios). null = sendo lido agora. */
	private readonly lidos = new Map<PDFRef, Map<PDFRef, Uso> | null>();
	private readonly lendo = new Set<PDFRef>();
	private orcamento = MAX_BYTES_MEDICAO;

	constructor(ctx: PDFContext) {
		this.ctx = ctx;
	}

	/** Quanto conteúdo já foi lido (para a medição ceder a vez de tempos em tempos). */
	get lido(): number {
		return MAX_BYTES_MEDICAO - this.orcamento;
	}

	pagina(p: Pagina): void {
		const ctx = this.ctx;
		const base: Matriz = [p.unidade, 0, 0, p.unidade, 0, 0];
		try {
			const usos = this.conteudo(this.conteudoDaPagina(p.dict), p.recursos, base, 0);
			for (const [ref, u] of usos) guardar(this.tamanhos, ref, u);
		} catch {
			this.marcarIncertas(p.recursos);
		}
		const anotacoes = ctx.lookup(p.dict.get(ANNOTS));
		if (anotacoes instanceof PDFArray) {
			for (const a of anotacoes.asArray()) this.anotacao(dicionario(ctx, a), p.unidade);
		}
	}

	/** Fonte Type3 e máscara suave desenham num tamanho que esta leitura não acompanha. */
	lugaresNaoLidos(): void {
		const ctx = this.ctx;
		for (const [, o] of ctx.enumerateIndirectObjects()) {
			const pilha: PDFObject[] = [o];
			while (pilha.length) {
				const x = pilha.pop()!;
				const d = x instanceof PDFStream ? x.dict : x;
				if (d instanceof PDFDict) {
					if (ctx.lookup(d.get(SUBTYPE)) === TYPE3) this.marcarIncertas(d.get(RESOURCES));
					const sm = ctx.lookup(d.get(SMASK));
					if (sm instanceof PDFDict) this.marcarIncertas(sm.get(G)); // a do ExtGState (a da imagem é stream)
					for (const v of d.values()) if (v instanceof PDFDict || v instanceof PDFArray) pilha.push(v);
				} else if (x instanceof PDFArray) {
					for (const v of x.asArray()) if (v instanceof PDFDict || v instanceof PDFArray) pilha.push(v);
				}
			}
		}
	}

	private conteudoDaPagina(pagina: PDFDict): Uint8Array {
		const ctx = this.ctx;
		const c = ctx.lookup(pagina.get(CONTENTS));
		if (c === undefined) return new Uint8Array(0);
		const partes = c instanceof PDFArray ? c.asArray().map((x) => ctx.lookup(x)) : [c];
		let resta = this.orcamento;
		const blocos = partes.map((s) => {
			if (!(s instanceof PDFStream)) throw new Error('Conteúdo de página que não é stream');
			// O orçamento vale já na hora de abrir: a página com uma bomba de Flate para no teto.
			const b = decodificar(s, Math.max(0, resta));
			resta -= b.length;
			return b;
		});
		// Uma quebra entre os pedaços: um operador pode terminar colado no fim do pedaço anterior.
		return juntarBytes(blocos, 0x0a);
	}

	private conteudo(bytes: Uint8Array, recursos: PDFDict | undefined, inicial: Matriz, nivel: number): Map<PDFRef, Uso> {
		if (nivel > MAX_ANINHAMENTO) throw new Error('Formulários aninhados demais');
		this.orcamento -= bytes.length;
		if (this.orcamento < 0) throw new Error('Conteúdo demais para medir');
		const ctx = this.ctx;
		const usos = new Map<PDFRef, Uso>();
		const xobjetos = dicionario(ctx, recursos?.get(XOBJECT));
		const pilha: Matriz[] = [];
		let ctm = inicial;
		lerOperacoes(bytes, (op, args) => {
			if (op === 'q') pilha.push(ctm);
			else if (op === 'Q') ctm = pilha.pop() ?? ctm;
			else if (op === 'cm') {
				const m = args.slice(-6);
				if (m.length === 6 && m.every((v) => typeof v === 'number')) ctm = vezes(m as Matriz, ctm);
			} else if (op === 'Do' && xobjetos) {
				const nomeX = args[args.length - 1];
				if (typeof nomeX !== 'string') return;
				const ref = xobjetos.get(PDFName.of(nomeX));
				if (!(ref instanceof PDFRef)) return;
				const alvo = ctx.lookup(ref);
				if (!(alvo instanceof PDFStream)) return;
				const tipo = ctx.lookup(alvo.dict.get(SUBTYPE));
				// A imagem ocupa o quadrado 1×1 do espaço dela: a matriz diz em quanto ele vira.
				if (tipo === IMAGE) guardar(usos, ref, { x: Math.hypot(ctm[0], ctm[1]), y: Math.hypot(ctm[2], ctm[3]) });
				else if (tipo === FORM) this.somarFormulario(usos, ref, alvo, recursos, ctm, nivel);
			}
		});
		// Padrões de ladrilho: desenham com a matriz deles a partir do espaço deste conteúdo. Conta
		// todos os dos recursos, usados ou não (de novo, o lado seguro).
		const padroes = dicionario(ctx, recursos?.get(PATTERN));
		if (padroes) {
			for (const v of padroes.values()) {
				const p = ctx.lookup(v);
				if (v instanceof PDFRef && p instanceof PDFStream && numero(ctx, p.dict.get(PATTERN_TYPE)) === 1) {
					this.somarFormulario(usos, v, p, recursos, inicial, nivel);
				}
			}
		}
		return usos;
	}

	/** Lê o formulário (ou padrão) e soma as imagens dele no tamanho em que aparecem aqui. */
	private somarFormulario(
		usos: Map<PDFRef, Uso>,
		ref: PDFRef,
		stream: PDFStream,
		recursosDeFora: PDFDict | undefined,
		ctm: Matriz,
		nivel: number
	): void {
		let dentro: Map<PDFRef, Uso>;
		try {
			dentro = this.formulario(ref, stream, recursosDeFora, nivel + 1);
		} catch {
			this.marcarIncertas(stream);
			return;
		}
		const s = maiorEscala(ctm);
		for (const [img, u] of dentro) guardar(usos, img, { x: u.x * s, y: u.y * s });
	}

	/** As imagens do formulário, medidas no espaço de quem o chama (a /Matrix dele já entra). */
	private formulario(ref: PDFRef, stream: PDFStream, recursosDeFora: PDFDict | undefined, nivel: number): Map<PDFRef, Uso> {
		if (this.lendo.has(ref)) throw new Error('Formulário que desenha a si mesmo');
		const proprios = dicionario(this.ctx, stream.dict.get(RESOURCES));
		// Formulário sem recursos usa os de quem chama (PDF antigo): o resultado muda com quem
		// chama, então não dá para guardar.
		const pronto = proprios ? this.lidos.get(ref) : undefined;
		if (pronto) return pronto;
		if (pronto === null) throw new Error('Formulário que não abriu');
		this.lendo.add(ref);
		if (proprios) this.lidos.set(ref, null);
		try {
			const matriz = lerMatriz(this.ctx, stream.dict.get(MATRIX)) ?? IDENTIDADE;
			const usos = this.conteudo(decodificar(stream, Math.max(0, this.orcamento)), proprios ?? recursosDeFora, matriz, nivel);
			if (proprios) this.lidos.set(ref, usos);
			return usos;
		} finally {
			this.lendo.delete(ref);
		}
	}

	/**
	 * Aparência de anotação (carimbo, assinatura, campo de formulário): o leitor encaixa a /BBox
	 * dela (depois da /Matrix) no /Rect da anotação. A escala desse encaixe é a do desenho.
	 */
	private anotacao(anotacao: PDFDict | undefined, unidade: number): void {
		const ctx = this.ctx;
		const ap = anotacao && dicionario(ctx, anotacao.get(AP));
		if (!ap) return;
		const rect = numeros(ctx, anotacao.get(RECT));
		for (const v of ap.values()) {
			const alvo = ctx.lookup(v);
			// /N, /R e /D: uma aparência só, ou uma por estado (ligado, desligado…).
			const aparencias = alvo instanceof PDFDict ? alvo.values() : [v];
			for (const a of aparencias) {
				const s = ctx.lookup(a);
				if (!(a instanceof PDFRef) || !(s instanceof PDFStream)) continue;
				const escala = rect ? escalaDaAparencia(ctx, s, rect) : null;
				if (escala === null) {
					this.marcarIncertas(s);
					continue;
				}
				const m: Matriz = [escala * unidade, 0, 0, escala * unidade, 0, 0];
				this.somarFormulario(this.tamanhos, a, s, undefined, m, 0);
			}
		}
	}

	/** Toda imagem alcançável daqui fica incerta (só o teto de pixels vale para ela). */
	private marcarIncertas(inicio: PDFObject | undefined): void {
		const ctx = this.ctx;
		const vistos = new Set<PDFObject>();
		const pilha: (PDFObject | undefined)[] = [inicio];
		while (pilha.length && vistos.size < 200_000) {
			const o = pilha.pop();
			if (!o || vistos.has(o)) continue;
			vistos.add(o);
			if (o instanceof PDFRef) {
				const alvo = ctx.lookup(o);
				if (alvo instanceof PDFStream && ctx.lookup(alvo.dict.get(SUBTYPE)) === IMAGE) this.incertas.add(o);
				pilha.push(alvo);
			} else if (o instanceof PDFDict) {
				// Não sobe para a página nem para a árvore (anotação aponta para as duas).
				for (const [k, v] of o.entries()) if (k !== PARENT && k !== P) pilha.push(v);
			} else if (o instanceof PDFArray) {
				pilha.push(...o.asArray());
			} else if (o instanceof PDFStream) {
				pilha.push(o.dict);
			}
		}
	}
}

/** Escala que leva a /BBox da aparência (depois da /Matrix) para o /Rect da anotação. */
function escalaDaAparencia(ctx: PDFContext, s: PDFStream, rect: number[]): number | null {
	const bbox = numeros(ctx, s.dict.get(BBOX));
	if (!bbox || bbox.length !== 4 || rect.length !== 4) return null;
	const m = lerMatriz(ctx, s.dict.get(MATRIX)) ?? IDENTIDADE;
	const xs: number[] = [];
	const ys: number[] = [];
	for (const [x, y] of [[bbox[0], bbox[1]], [bbox[2], bbox[1]], [bbox[0], bbox[3]], [bbox[2], bbox[3]]]) {
		xs.push(x * m[0] + y * m[2] + m[4]);
		ys.push(x * m[1] + y * m[3] + m[5]);
	}
	const largura = Math.max(...xs) - Math.min(...xs);
	const altura = Math.max(...ys) - Math.min(...ys);
	if (!(largura > 0) || !(altura > 0)) return null;
	return Math.max(Math.abs(rect[2] - rect[0]) / largura, Math.abs(rect[3] - rect[1]) / altura);
}

/** Mede o tamanho em que cada imagem aparece nas páginas do documento. */
export function medirUsoDasImagens(doc: PDFDocument): UsoDasImagens {
	return medirComSeguranca(doc.context, listarPaginas(doc.context));
}

function medirComSeguranca(ctx: PDFContext, paginas: Pagina[]): UsoDasImagens {
	try {
		const m = new MedicaoDeUso(ctx);
		for (const p of paginas) m.pagina(p);
		m.lugaresNaoLidos();
		return { tamanhos: m.tamanhos, incertas: m.incertas };
	} catch {
		// Algo muito fora do comum: sem medida nenhuma, vale só o teto de pixels para todas.
		return { tamanhos: new Map(), incertas: new Set() };
	}
}

/** De quanto em quanto conteúdo lido a medição devolve a vez ao navegador. */
const PAUSA_DA_MEDICAO = 8 * 1024 * 1024;

/**
 * A mesma medição, cedendo a vez ao navegador de tempos em tempos. Um tabloide vetorial do
 * Illustrator tem dezenas de MB de conteúdo de página, e ler tudo de uma vez deixava a tela parada
 * por segundos, sem barra e sem Cancelar (73 MB/s medidos no Chrome em 01/12/2026).
 */
async function medirAosPoucos(ctx: PDFContext, paginas: Pagina[], progresso: Progresso): Promise<UsoDasImagens> {
	try {
		const m = new MedicaoDeUso(ctx);
		let ultimaPausa = 0;
		for (const [i, p] of paginas.entries()) {
			m.pagina(p);
			if (m.lido - ultimaPausa >= PAUSA_DA_MEDICAO) {
				ultimaPausa = m.lido;
				progresso(i + 1, paginas.length, 'Medindo as imagens');
				await ceder();
			}
		}
		m.lugaresNaoLidos();
		return { tamanhos: m.tamanhos, incertas: m.incertas };
	} catch (e) {
		if (cancelado(e)) throw e;
		return { tamanhos: new Map(), incertas: new Set() };
	}
}

// Leitura dos operadores do conteúdo da página. Só interessa a matriz (q, Q, cm) e o Do; o resto
// é pulado com cuidado: texto entre parênteses (com escape e parêntese dentro), hexadecimal,
// listas, dicionários, comentários e a imagem embutida (BI … ID dados EI), que é binária.

/** Operando: número, nome (sem a barra) ou null para o resto (texto, lista, dicionário…). */
type Operando = number | string | null;

const ESPACO = new Uint8Array(256);
for (const c of [0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]) ESPACO[c] = 1;
const DELIMITADOR = new Uint8Array(256);
for (const c of '()<>[]{}/%') DELIMITADOR[c.charCodeAt(0)] = 1;
const COMECA_NUMERO = new Uint8Array(256);
for (const c of '0123456789+-.') COMECA_NUMERO[c.charCodeAt(0)] = 1;

function texto(b: Uint8Array, ini: number, fim: number): string {
	let s = '';
	for (let i = ini; i < fim; i++) s += String.fromCharCode(b[i]);
	return s;
}

/** Fim de um texto entre parênteses (com parênteses equilibrados e escape por barra invertida). */
function fimDoTexto(b: Uint8Array, i: number): number {
	let nivel = 0;
	for (; i < b.length; i++) {
		const c = b[i];
		if (c === 0x5c) i++;
		else if (c === 0x28) nivel++;
		else if (c === 0x29 && --nivel === 0) return i + 1;
	}
	return b.length;
}

/** Depois do EI, o que vem tem cara de conteúdo de página (texto), e não de dado binário? */
function pareceConteudo(b: Uint8Array, i: number): boolean {
	const fim = Math.min(b.length, i + 16);
	for (let k = i; k < fim; k++) {
		const c = b[k];
		if (!ESPACO[c] && (c < 0x20 || c > 0x7e)) return false;
	}
	return true;
}

/** Pula uma imagem embutida (depois do BI) e devolve onde o conteúdo continua. */
function depoisDaImagemEmbutida(b: Uint8Array, i: number): number {
	const n = b.length;
	// Até o ID são só pares nome/valor.
	while (i < n) {
		const c = b[i];
		if (ESPACO[c]) i++;
		else if (c === 0x28) i = fimDoTexto(b, i);
		else if (DELIMITADOR[c]) i++;
		else {
			let j = i;
			while (j < n && !ESPACO[b[j]] && !DELIMITADOR[b[j]]) j++;
			const ehId = j - i === 2 && b[i] === 0x49 && b[i + 1] === 0x44;
			i = j;
			if (ehId) {
				i++; // um espaço entre o ID e os dados
				break;
			}
		}
	}
	// Os dados são binários: o fim é o primeiro "EI" solto seguido de algo com cara de conteúdo.
	for (let k = i; k + 1 < n; k++) {
		if (b[k] !== 0x45 || b[k + 1] !== 0x49) continue;
		if (k > i && !ESPACO[b[k - 1]]) continue;
		if (k + 2 < n && !ESPACO[b[k + 2]] && !DELIMITADOR[b[k + 2]]) continue;
		if (pareceConteudo(b, k + 2)) return k + 2;
	}
	return n;
}

/** Percorre o conteúdo e chama aoOperar(operador, operandos) para cada operador. */
export function lerOperacoes(b: Uint8Array, aoOperar: (op: string, args: Operando[]) => void): void {
	const n = b.length;
	const args: Operando[] = [];
	let dentro = 0; // dentro de [ ] ou << >>: só pula até fechar
	let i = 0;
	while (i < n) {
		const c = b[i];
		if (ESPACO[c]) {
			i++;
		} else if (c === 0x25) {
			while (i < n && b[i] !== 0x0a && b[i] !== 0x0d) i++;
		} else if (c === 0x28) {
			i = fimDoTexto(b, i);
			if (!dentro) args.push(null);
		} else if (c === 0x3c) {
			if (b[i + 1] === 0x3c) {
				dentro++;
				i += 2;
			} else {
				while (i < n && b[i] !== 0x3e) i++;
				i++;
				if (!dentro) args.push(null);
			}
		} else if (c === 0x5d || (c === 0x3e && b[i + 1] === 0x3e)) {
			i += c === 0x5d ? 1 : 2;
			if (dentro && --dentro === 0) args.push(null);
		} else if (c === 0x5b) {
			dentro++;
			i++;
		} else if (c === 0x2f) {
			let j = i + 1;
			while (j < n && !ESPACO[b[j]] && !DELIMITADOR[b[j]]) j++;
			if (!dentro) args.push(texto(b, i + 1, j));
			i = j;
		} else if (DELIMITADOR[c]) {
			i++; // ), { ou } soltos: conteúdo malformado, segue em frente
		} else {
			let j = i;
			while (j < n && !ESPACO[b[j]] && !DELIMITADOR[b[j]]) j++;
			const palavra = texto(b, i, j);
			i = j;
			if (dentro) continue;
			if (COMECA_NUMERO[c]) {
				const v = Number(palavra);
				args.push(Number.isFinite(v) ? v : null);
			} else if (palavra === 'true' || palavra === 'false' || palavra === 'null') {
				args.push(null);
			} else if (palavra === 'BI') {
				i = depoisDaImagemEmbutida(b, i);
				args.length = 0;
			} else {
				aoOperar(palavra, args);
				args.length = 0;
			}
		}
	}
}

// ---- Extrema ------------------------------------------------------------------------------------

async function comprimirExtrema(
	arquivo: ArquivoEntrada,
	progresso: Progresso,
	recodificar: Recodificador,
	rasterizar: Rasterizador
): Promise<ResultadoComprimir> {
	const { nome, bytes } = arquivo;
	progresso(0, 1, 'Lendo o PDF');

	let emFoto: Uint8Array | null = null;
	let erro: unknown = null;
	try {
		const ajuste = { dpi: EXTREMA.dpi, qualidade: EXTREMA.qualidade };
		const paginas = await rasterizar(bytes, nome, ajuste, (feitas, total) =>
			progresso(feitas, total, 'Transformando as páginas em imagem')
		);
		emFoto = await montarPdfDeJpegs(paginas);
	} catch (e) {
		if (cancelado(e)) throw e;
		erro = e;
	}

	// A recomendada para comparar: mantém o texto e, num PDF quase só de texto, fica menor. Só
	// quando a versão em foto não derrubou o tamanho de vez (ver EXTREMA.dispensaComparacao), ou
	// quando ela nem saiu.
	let comTexto: { bytes: Uint8Array; aviso?: string } | null = null;
	if (!emFoto || emFoto.length > bytes.length * EXTREMA.dispensaComparacao) {
		try {
			const doc = await abrirComPdfLib(bytes, nome);
			comTexto = await otimizar(doc, nome, 'recomendada', recodificar, (f, t) =>
				progresso(f, t, 'Conferindo se dá para manter o texto')
			);
		} catch (e) {
			if (cancelado(e)) throw e;
		}
	}

	if (emFoto && (!comTexto || emFoto.length <= comTexto.bytes.length)) {
		const aviso = comTexto ? comTexto.aviso : mencionaAssinatura(bytes) ? AVISO_ASSINATURA : undefined;
		return resultado(arquivo, emFoto, false, aviso);
	}
	if (comTexto) return resultado(arquivo, comTexto.bytes, true, comTexto.aviso);
	throw erro;
}

/**
 * Assinatura digital sem abrir o PDF de novo: o /ByteRange dela fica sempre em texto aberto no
 * arquivo (nunca dentro de object stream, porque marca posições do próprio arquivo).
 */
function mencionaAssinatura(bytes: Uint8Array): boolean {
	const alvo = [...'/ByteRange'].map((c) => c.charCodeAt(0));
	const fim = bytes.length - alvo.length;
	busca: for (let i = 0; i <= fim; i++) {
		if (bytes[i] !== 0x2f) continue;
		for (let k = 1; k < alvo.length; k++) if (bytes[i + k] !== alvo[k]) continue busca;
		return true;
	}
	return false;
}

/** Um PDF com uma foto por página, cada página no tamanho dado (em pontos). */
export async function montarPdfDeJpegs(paginas: PaginaEmJpeg[]): Promise<Uint8Array> {
	const doc = await PDFDocument.create({ updateMetadata: false });
	for (const p of paginas) {
		const foto = await doc.embedJpg(p.jpeg);
		const pagina = doc.addPage([p.larguraPt, p.alturaPt]);
		pagina.drawImage(foto, { x: 0, y: 0, width: p.larguraPt, height: p.alturaPt });
	}
	return doc.save({ useObjectStreams: true, addDefaultPage: false, objectsPerTick: SEM_PAUSAS });
}

/** Desenha cada página com o pdf.js, uma por vez (a memória fica no tamanho de uma página). */
export const rasterizarNoNavegador: Rasterizador = async (bytes, nome, { dpi, qualidade }, aoTerminarPagina) => {
	const pdf = await abrirPdf(bytes, nome);
	try {
		const paginas: PaginaEmJpeg[] = [];
		for (let i = 1; i <= pdf.numPages; i++) {
			aoTerminarPagina(i - 1, pdf.numPages);
			await ceder();
			const pagina = await pdf.getPage(i);
			try {
				// getViewport já considera a rotação: a página nova nasce em pé, do jeito que se vê.
				const { width, height } = pagina.getViewport({ scale: 1 });
				const canvas = await desenharPagina(pagina, escalaPara(pagina, dpi));
				try {
					const blob = await canvasParaJpg(canvas, qualidade);
					paginas.push({ larguraPt: width, alturaPt: height, jpeg: new Uint8Array(await blob.arrayBuffer()) });
				} finally {
					liberarCanvas(canvas);
				}
			} finally {
				pagina.cleanup();
			}
		}
		aoTerminarPagina(pdf.numPages, pdf.numPages);
		return paginas;
	} finally {
		fecharPdf(pdf);
	}
};

// ---- Recodificador do navegador -----------------------------------------------------------------

/**
 * Abre a foto RGB (createImageBitmap, sem conversão de cor), reduz em passos de metade até o
 * tamanho pedido e grava em JPEG pelo canvas. Os passos de metade são o que mantém a foto nítida e
 * sem serrilhado: reduzindo de uma vez, alguns navegadores pulam pixels.
 */
export const recodificarNoNavegador: Recodificador = async (imagem, alvo) => {
	const opcoes: ImageBitmapOptions = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
	let bitmap: ImageBitmap;
	if (imagem.tipo === 'jpeg') {
		const blob = new Blob([imagem.bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' });
		bitmap = await createImageBitmap(blob, opcoes);
	} else {
		const { largura: w, altura: h, pixels } = imagem;
		const rgba = new Uint8ClampedArray(w * h * 4);
		for (let i = 0, j = 0, k = 0; i < w * h; i++, j += 4) {
			rgba[j] = pixels[k++];
			rgba[j + 1] = pixels[k++];
			rgba[j + 2] = pixels[k++];
			rgba[j + 3] = 255;
		}
		bitmap = await createImageBitmap(new ImageData(rgba, w, h), opcoes);
	}

	const telas: Tela[] = [];
	try {
		if (bitmap.width !== imagem.largura || bitmap.height !== imagem.altura) return null;
		let fonte: CanvasImageSource = bitmap;
		let w = bitmap.width;
		let h = bitmap.height;
		for (;;) {
			const fim = w / 2 <= alvo.largura || h / 2 <= alvo.altura;
			const nw = fim ? alvo.largura : Math.round(w / 2);
			const nh = fim ? alvo.altura : Math.round(h / 2);
			const tela = novaTela(nw, nh);
			telas.push(tela);
			tela.ctx.imageSmoothingEnabled = true;
			tela.ctx.imageSmoothingQuality = 'high';
			tela.ctx.drawImage(fonte, 0, 0, nw, nh);
			// A tela de dois passos atrás já não serve: devolve a memória agora.
			if (telas.length > 2) telas.shift()!.liberar();
			if (fim) {
				const jpeg = await tela.jpeg(alvo.qualidade);
				return jpeg ? new Uint8Array(await jpeg.arrayBuffer()) : null;
			}
			fonte = tela.canvas;
			w = nw;
			h = nh;
		}
	} finally {
		bitmap.close();
		for (const t of telas) t.liberar();
	}
};

type Tela = {
	canvas: HTMLCanvasElement | OffscreenCanvas;
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	jpeg: (qualidade: number) => Promise<Blob | null>;
	/** Zerar o tamanho devolve a memória na hora, sem esperar o coletor. */
	liberar: () => void;
};

/** Canvas da página; dentro de um Web Worker (sem document), o OffscreenCanvas. */
function novaTela(w: number, h: number): Tela {
	if (typeof document === 'undefined') {
		const canvas = new OffscreenCanvas(w, h);
		const ctx = canvas.getContext('2d');
		if (!ctx) throw new Error('Sem canvas 2D');
		return {
			canvas,
			ctx,
			jpeg: (qualidade) => canvas.convertToBlob({ type: 'image/jpeg', quality: qualidade }),
			liberar: () => ((canvas.width = 0), (canvas.height = 0))
		};
	}
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Sem canvas 2D');
	return {
		canvas,
		ctx,
		jpeg: (qualidade) => new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', qualidade)),
		liberar: () => ((canvas.width = 0), (canvas.height = 0))
	};
}
