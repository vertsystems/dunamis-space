// ARQx — JPG/PNG para PDF (30/11/2026). Uma imagem por página, na ordem recebida.
//
// O que pesou nas decisões:
//
// - JPEG entra no PDF como está (filtro DCTDecode): sem recodificar, sem perder qualidade e sem
//   crescer. Só saem os blocos de metadado (EXIF, XMP, miniaturas, perfil de cor, comentário) e o
//   que vem grudado depois do fim da imagem (o "mapa HDR" de celular novo). Tirar esses blocos
//   não mexe num pixel; corta peso, tira do PDF a localização GPS da foto e impede que algum
//   leitor de PDF gire a foto uma segunda vez por conta própria.
// - Foto de celular: o sensor grava a foto sempre deitada e anota no EXIF como ela deve ser
//   vista (orientação 1 a 8). O navegador obedece essa anotação na miniatura; leitor de PDF não.
//   Por isso a imagem é desenhada já girada/espelhada, com uma matriz de transformação. A página
//   "auto" e o tamanho "imagem" usam as medidas já corrigidas.
// - Cor: iPhone grava foto e print de tela em Display P3, com perfil ICC dentro do arquivo. Sem
//   o perfil, o PDF lê os números como sRGB e a cor sai lavada (o vermelho da marca fica
//   alaranjado). O perfil vai junto para o PDF (ICCBased), uma vez só mesmo que dez fotos usem.
// - PNG: o pdf-lib decodifica e regrava comprimido sem perda. Transparência vira máscara (SMask)
//   e ganha um retângulo branco por baixo, do tamanho da imagem (nunca da página inteira), para
//   o fundo sair branco em qualquer leitor ou programa que importe o PDF.
// - Tamanho "imagem" (o padrão da tela desde 09/12/2026, com margem "nenhuma"): a página é a
//   própria imagem, sem branco em volta e sem cortar nada; margem pequena ou grande acrescenta o
//   branco em volta. A medida é a que a imagem declara (DPI do JFIF, do EXIF ou do pHYs do PNG).
//   Assim uma arte exportada em A4 a 300 DPI vira página A4 de verdade, e não um cartaz de 80 cm.
//   Sem DPI declarado (ou com valor absurdo), vale 96 DPI, o "pixel de tela" do CSS: 1.080 px
//   viram 28,6 cm, tamanho razoável para ver e imprimir.
// - A4 e Carta: a imagem entra inteira e centralizada, sem cortar e sem distorcer. Quando o
//   formato dela é diferente do da folha, sobra branco nas bordas, mesmo com margem "nenhuma".

import {
	PDFDocument,
	PDFName,
	PngEmbedder,
	concatTransformationMatrix,
	drawObject,
	fill,
	popGraphicsState,
	pushGraphicsState,
	rectangle,
	setFillingRgbColor,
	type PDFObject,
	type PDFRef
} from 'pdf-lib';
import { unzlibSync, zlibSync } from 'fflate';
import {
	MAX_PIXELS_PNG,
	cederAVez,
	detectarTipo,
	nomeDeSaida,
	problemaDoArquivo,
	problemaDoPngGrande
} from './arquivos';
import { ferramenta } from './ferramentas';
import {
	ErroArqx,
	type ArquivoEntrada,
	type ArquivoSaida,
	type MargemPagina,
	type OpcoesImagensParaPdf,
	type OpcoesPagina
} from './tipos';

// ---- Medidas -------------------------------------------------------------------------------

/** Tamanho das folhas em pontos (1 pt = 1/72 de polegada), em pé. */
export const TAMANHOS_PT = {
	a4: [595.28, 841.89],
	carta: [612, 792]
} as const;

/** Margem branca em volta da imagem, em pontos: pequena ≈ 7 mm, grande ≈ 14 mm. */
export const MARGENS_PT: Record<MargemPagina, number> = { nenhuma: 0, pequena: 20, grande: 40 };

/** DPI usado quando a imagem não declara o dela (ver o topo do arquivo). */
export const DPI_PADRAO = 96;

/** DPI declarado fora disto é lixo de metadado (já vi "1 DPI") e é ignorado. */
const DPI_MIN = 50;
const DPI_MAX = 2400;

/**
 * Maior lado de página que o Acrobat abre (200 polegadas, ~5 m). Uma foto de 200 megapixels
 * no tamanho "imagem" passaria disso; a página é reduzida, mantendo a proporção.
 */
export const LADO_MAX_PT = 14_400;
/** Menor lado de página que o Acrobat aceita. */
const LADO_MIN_PT = 3;

/** Teto de pixels de um PNG (mora em arquivos.ts: a lista da tela também confere, antes da prévia). */
export { MAX_PIXELS_PNG };

// ---- Tipos internos ------------------------------------------------------------------------

/** DPI horizontal e vertical declarados no arquivo; null quando não há (ou não presta). */
export type Dpi = { x: number; y: number } | null;

/** Orientação EXIF: 1 normal, 2 espelhada, 3 de ponta-cabeça, 4 espelhada vertical, 5 a 8 giradas 90°. */
export type OrientacaoExif = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type InfoJpeg = {
	/** Medidas como gravadas no arquivo, antes de aplicar a orientação. */
	largura: number;
	altura: number;
	/** 1 = tons de cinza, 3 = RGB (YCbCr), 4 = CMYK. */
	componentes: 1 | 3 | 4;
	orientacao: OrientacaoExif;
	/** Tem o bloco "Adobe" (APP14): no CMYK, indica que os valores vêm invertidos. */
	adobe: boolean;
	dpi: Dpi;
	/** Perfil de cor embutido, já conferido; null quando não tem ou não presta. */
	icc: Uint8Array | null;
	/** O JPEG sem os blocos de metadado: é isto que entra no PDF. */
	limpo: Uint8Array;
};

export type InfoPng = {
	largura: number;
	altura: number;
	/** PNG animado (APNG). Entra só a imagem parada, a mesma que um visualizador comum mostra. */
	animado: boolean;
	dpi: Dpi;
	icc: Uint8Array | null;
};

/** Onde a imagem fica na página, em pontos, com a origem no canto de baixo à esquerda. */
export type Caixa = { x: number; y: number; largura: number; altura: number };

export type LayoutPagina = { largura: number; altura: number; caixa: Caixa };

/** Matriz [a b c d e f] do operador cm do PDF. */
export type Matriz = [number, number, number, number, number, number];

// ---- Leitura dos bytes ---------------------------------------------------------------------

function ascii(bytes: Uint8Array, ini: number, fim: number): string {
	let s = '';
	for (let i = ini; i < Math.min(fim, bytes.length); i++) s += String.fromCharCode(bytes[i]);
	return s;
}

function u16be(bytes: Uint8Array, p: number): number {
	return (bytes[p] << 8) | bytes[p + 1];
}

function u32be(bytes: Uint8Array, p: number): number {
	return ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
}

function corrompido(nome: string): ErroArqx {
	return new ErroArqx(`Não consegui ler "${nome}". A imagem pode estar corrompida.`, nome);
}

function dpiValido(x: number, y: number): Dpi {
	const ok = (v: number) => Number.isFinite(v) && v >= DPI_MIN && v <= DPI_MAX;
	// O PNG guarda pixels por metro em número inteiro: 300 DPI vira 11.811 e volta 299,9994;
	// 72 vira 72,009. Arredonda o que está a um fio do inteiro, para a página sair redonda.
	const redondo = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? Math.round(v) : v);
	return ok(x) && ok(y) ? { x: redondo(x), y: redondo(y) } : null;
}

/**
 * Lê o bloco TIFF de dentro do EXIF (o que vem depois de "Exif\0\0"): a orientação (tag 0x0112)
 * e a resolução (0x011A, 0x011B, 0x0128). Aceita as duas ordens de byte ("II" little endian,
 * "MM" big endian). EXIF estragado não derruba a imagem: volta orientação 1 e sem DPI, que é o
 * que o navegador também faz.
 */
export function lerExif(tiff: Uint8Array): { orientacao: OrientacaoExif; dpi: Dpi } {
	const padrao = { orientacao: 1 as OrientacaoExif, dpi: null };
	try {
		if (tiff.length < 8) return padrao;
		const little = tiff[0] === 0x49 && tiff[1] === 0x49;
		const big = tiff[0] === 0x4d && tiff[1] === 0x4d;
		if (!little && !big) return padrao;
		// byteOffset: o bloco é um pedaço do arquivo, não começa no byte 0 do buffer.
		const dv = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
		const u16 = (p: number) => dv.getUint16(p, little);
		const u32 = (p: number) => dv.getUint32(p, little);
		if (u16(2) !== 42) return padrao;
		const ifd = u32(4);
		if (ifd + 2 > tiff.length) return padrao;

		let orientacao: OrientacaoExif = 1;
		let resX = 0;
		let resY = 0;
		let unidade = 2; // padrão do EXIF: polegada
		const racional = (p: number) => {
			const off = u32(p);
			if (off + 8 > tiff.length) return 0;
			const den = u32(off + 4);
			return den ? u32(off) / den : 0;
		};
		const qtd = u16(ifd);
		for (let i = 0; i < qtd; i++) {
			const e = ifd + 2 + i * 12;
			if (e + 12 > tiff.length) break;
			const tag = u16(e);
			const tipo = u16(e + 2); // 3 = SHORT, 4 = LONG, 5 = RATIONAL
			if (tag === 0x0112) {
				const v = tipo === 3 ? u16(e + 8) : tipo === 4 ? u32(e + 8) : 0;
				if (v >= 1 && v <= 8) orientacao = v as OrientacaoExif;
			} else if (tag === 0x011a && tipo === 5) resX = racional(e + 8);
			else if (tag === 0x011b && tipo === 5) resY = racional(e + 8);
			else if (tag === 0x0128 && tipo === 3) unidade = u16(e + 8);
		}
		// 2 = polegada, 3 = centímetro; 1 = "sem unidade" (só proporção), não serve.
		const fator = unidade === 2 ? 1 : unidade === 3 ? 2.54 : 0;
		return { orientacao, dpi: fator ? dpiValido(resX * fator, resY * fator) : null };
	} catch {
		return padrao;
	}
}

/**
 * Confere o perfil ICC antes de mandar para o PDF: perfil torto faz o Acrobat recusar a página
 * inteira. Precisa ser de dispositivo comum (monitor, scanner, impressora ou espaço de cor), da
 * versão 4 para baixo (a que o PDF 1.7 conhece) e do mesmo espaço da imagem (RGB com RGB...).
 */
export function perfilIccValido(perfil: Uint8Array, componentes: number): Uint8Array | null {
	if (perfil.length < 132) return null;
	const tamanho = u32be(perfil, 0);
	if (tamanho < 132 || tamanho > perfil.length) return null;
	if (ascii(perfil, 36, 40) !== 'acsp') return null;
	if (perfil[8] > 4) return null;
	if (!['mntr', 'scnr', 'prtr', 'spac'].includes(ascii(perfil, 12, 16))) return null;
	const esperado = componentes === 1 ? 'GRAY' : componentes === 3 ? 'RGB ' : componentes === 4 ? 'CMYK' : '';
	if (ascii(perfil, 16, 20) !== esperado) return null;
	return perfil.subarray(0, tamanho);
}

/** Marcadores SOF (início de quadro). Fora da lista: C4 (Huffman), C8 (reservado), CC (aritmético). */
function ehSof(m: number): boolean {
	return m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc;
}

/**
 * Lê o JPEG bloco a bloco: medidas, cores, orientação, DPI, perfil de cor e onde termina a
 * imagem. Ao mesmo tempo monta a versão limpa (sem metadado) que vai para o PDF.
 *
 * Fica só o que o decodificador usa: tabelas, quadro, varreduras, o APP0 (JFIF) e o APP14
 * (Adobe, que diz se as cores vêm em YCbCr/YCCK). Saem APP1 a APP13, APP15 e comentários.
 */
export function lerJpeg(bytes: Uint8Array, nome: string): InfoJpeg {
	const n = bytes.length;
	if (n < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw corrompido(nome);

	let sof: { marcador: number; bits: number; altura: number; largura: number; componentes: number } | null = null;
	let orientacao: OrientacaoExif = 1;
	let adobe = false;
	let dpiJfif: Dpi = null;
	let dpiExif: Dpi = null;
	let exifLido = false;
	const pedacosIcc: { seq: number; total: number; dados: Uint8Array }[] = [];
	const descartes: [number, number][] = [];
	let fim = n; // sem o marcador de fim (arquivo cortado), vai até o último byte, como no navegador

	let pos = 2;
	while (pos < n) {
		// Lixo entre blocos: o libjpeg pula até o próximo 0xFF e segue; aqui também.
		if (bytes[pos] !== 0xff) {
			pos = bytes.indexOf(0xff, pos);
			if (pos < 0) break;
		}
		const inicio = pos;
		while (pos < n && bytes[pos] === 0xff) pos++; // bytes de preenchimento
		if (pos >= n) break;
		const m = bytes[pos++];
		if (m === 0xd9) {
			fim = pos;
			break;
		}
		if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) continue; // marcadores sem tamanho
		if (pos + 2 > n) throw corrompido(nome);
		const tamanho = u16be(bytes, pos);
		const fimBloco = pos + tamanho;
		if (tamanho < 2 || fimBloco > n) throw corrompido(nome);
		const seg = bytes.subarray(pos + 2, fimBloco);

		if (ehSof(m)) {
			if (seg.length < 6) throw corrompido(nome);
			sof = { marcador: m, bits: seg[0], altura: u16be(seg, 1), largura: u16be(seg, 3), componentes: seg[5] };
		} else if (m === 0xe0) {
			// JFIF: unidade 1 = pontos por polegada, 2 = por centímetro, 0 = só proporção.
			if (ascii(seg, 0, 5) === 'JFIF\0' && seg.length >= 12) {
				const fator = seg[7] === 1 ? 1 : seg[7] === 2 ? 2.54 : 0;
				if (fator) dpiJfif = dpiValido(u16be(seg, 8) * fator, u16be(seg, 10) * fator);
			}
		} else if (m === 0xee) {
			if (ascii(seg, 0, 5) === 'Adobe') adobe = true;
		} else if ((m >= 0xe1 && m <= 0xef) || m === 0xfe) {
			if (m === 0xe1 && !exifLido && ascii(seg, 0, 6) === 'Exif\0\0') {
				exifLido = true; // vale o primeiro, como no navegador
				({ orientacao, dpi: dpiExif } = lerExif(seg.subarray(6)));
			} else if (m === 0xe2 && ascii(seg, 0, 12) === 'ICC_PROFILE\0' && seg.length > 14) {
				// Perfil grande vem picado em vários APP2, numerados de 1 até o total (byte 13).
				pedacosIcc.push({ seq: seg[12], total: seg[13], dados: seg.subarray(14) });
			}
			descartes.push([inicio, fimBloco]);
		}
		pos = fimBloco;

		if (m === 0xda) {
			// Depois do cabeçalho da varredura vêm os dados comprimidos, até o próximo marcador de
			// verdade. Dentro deles, 0xFF00 é um 0xFF escapado e 0xFFD0–D7 marcam reinício.
			while (pos < n) {
				pos = bytes.indexOf(0xff, pos);
				if (pos < 0 || pos + 1 >= n) {
					pos = n;
					break;
				}
				const b = bytes[pos + 1];
				if (b === 0x00 || (b >= 0xd0 && b <= 0xd7)) pos += 2;
				else if (b === 0xff) pos += 1;
				else break;
			}
		}
	}

	if (!sof || !sof.largura || !sof.altura) throw corrompido(nome);
	// O PDF só garante JPEG comum (C0), estendido (C1) e progressivo (C2), de 8 bits. Sem perdas,
	// aritmético e 12 bits existem, mas quase nada gera e muito leitor de PDF não abre.
	if (![0xc0, 0xc1, 0xc2].includes(sof.marcador) || sof.bits !== 8 || ![1, 3, 4].includes(sof.componentes)) {
		throw new ErroArqx(
			`"${nome}" usa um tipo de JPG pouco comum que o PDF não aceita. Abra a imagem, salve de novo como JPG e tente outra vez.`,
			nome
		);
	}
	const componentes = sof.componentes as 1 | 3 | 4;

	let icc: Uint8Array | null = null;
	pedacosIcc.sort((a, b) => a.seq - b.seq);
	// Faltou ou repetiu pedaço: o perfil montado sairia torto. Segue sem ele.
	if (pedacosIcc.length && pedacosIcc.every((p, i) => p.seq === i + 1 && p.total === pedacosIcc.length)) {
		icc = perfilIccValido(juntar(pedacosIcc.map((p) => p.dados)), componentes);
	}

	return {
		largura: sof.largura,
		altura: sof.altura,
		componentes,
		orientacao,
		adobe,
		dpi: dpiJfif ?? dpiExif,
		icc,
		limpo: semTrechos(bytes, descartes, fim)
	};
}

function juntar(partes: Uint8Array[]): Uint8Array {
	if (partes.length === 1) return partes[0];
	const total = partes.reduce((s, p) => s + p.length, 0);
	const out = new Uint8Array(total);
	let o = 0;
	for (const p of partes) {
		out.set(p, o);
		o += p.length;
	}
	return out;
}

/** Os bytes de 0 a `fim`, tirando os trechos [ini, fim) listados (em ordem). */
function semTrechos(bytes: Uint8Array, trechos: [number, number][], fim: number): Uint8Array {
	const partes: Uint8Array[] = [];
	let p = 0;
	for (const [ini, f] of trechos) {
		if (ini > p) partes.push(bytes.subarray(p, ini));
		p = f;
	}
	if (fim > p) partes.push(bytes.subarray(p, fim));
	return partes.length ? juntar(partes) : new Uint8Array(0);
}

/** Percorre os blocos do PNG: [tipo, início dos dados, fim dos dados]. Para no IEND. */
function* blocosPng(bytes: Uint8Array, nome: string): Generator<[string, number, number]> {
	let pos = 8;
	while (pos + 12 <= bytes.length) {
		const tamanho = u32be(bytes, pos);
		const tipo = ascii(bytes, pos + 4, pos + 8);
		const ini = pos + 8;
		const fim = ini + tamanho;
		if (fim + 4 > bytes.length) throw corrompido(nome);
		yield [tipo, ini, fim];
		if (tipo === 'IEND') return;
		pos = fim + 4; // + CRC
	}
}

/** Lê o cabeçalho do PNG e o que vem antes da imagem: DPI (pHYs), perfil (iCCP) e animação (acTL). */
export function lerPng(bytes: Uint8Array, nome: string): InfoPng {
	let largura = 0;
	let altura = 0;
	let animado = false;
	let dpi: Dpi = null;
	let icc: Uint8Array | null = null;
	for (const [tipo, ini, fim] of blocosPng(bytes, nome)) {
		if (tipo === 'IHDR' && fim - ini >= 13) {
			largura = u32be(bytes, ini);
			altura = u32be(bytes, ini + 4);
		} else if (tipo === 'pHYs' && fim - ini >= 9 && bytes[ini + 8] === 1) {
			// Pixels por metro; 1 polegada = 0,0254 m.
			dpi = dpiValido(u32be(bytes, ini) * 0.0254, u32be(bytes, ini + 4) * 0.0254);
		} else if (tipo === 'iCCP') {
			// Nome do perfil (até 79 letras), um zero, o método (0 = zlib) e o perfil comprimido.
			const zero = bytes.subarray(ini, Math.min(fim, ini + 81)).indexOf(0);
			if (zero > 0 && bytes[ini + zero + 1] === 0) {
				try {
					// O pdf-lib entrega o PNG sempre em RGB (cinza vira RGB), então o perfil tem de ser RGB.
					icc = perfilIccValido(unzlibSync(bytes.subarray(ini + zero + 2, fim)), 3);
				} catch {
					icc = null; // perfil estragado: segue sem ele, como o navegador
				}
			}
		} else if (tipo === 'acTL') animado = true;
		else if (tipo === 'IDAT') break; // tudo que interessa vem antes da imagem
	}
	if (!largura || !altura) throw corrompido(nome);
	const grande = problemaDoPngGrande(nome, largura, altura);
	if (grande) {
		throw new ErroArqx(grande, nome);
	}
	return { largura, altura, animado, dpi, icc };
}

/**
 * PNG animado sem os blocos da animação (acTL, fcTL, fdAT): fica a imagem parada (IDAT), a
 * mesma que um visualizador sem animação mostra. O pdf-lib recusa PNG com mais de um quadro.
 */
export function pngSemAnimacao(bytes: Uint8Array, nome: string): Uint8Array {
	const fora: [number, number][] = [];
	let fim = bytes.length;
	for (const [tipo, ini, f] of blocosPng(bytes, nome)) {
		if (tipo === 'acTL' || tipo === 'fcTL' || tipo === 'fdAT') fora.push([ini - 8, f + 4]);
		if (tipo === 'IEND') fim = f + 4;
	}
	return semTrechos(bytes, fora, fim);
}

// ---- Geometria da página -------------------------------------------------------------------

/** Orientações 5 a 8 giram 90°: a largura vira altura. */
export function giraNoventa(orientacao: OrientacaoExif): boolean {
	return orientacao >= 5;
}

/**
 * Tamanho da imagem em pontos, como ela aparece (já girada), pelo DPI declarado ou o padrão.
 * O DPI se aplica aos eixos do arquivo; só depois a largura e a altura trocam de lugar.
 */
export function tamanhoNatural(
	larguraPx: number,
	alturaPx: number,
	dpi: Dpi,
	orientacao: OrientacaoExif = 1
): { largura: number; altura: number } {
	const largura = (larguraPx * 72) / (dpi?.x ?? DPI_PADRAO);
	const altura = (alturaPx * 72) / (dpi?.y ?? DPI_PADRAO);
	return giraNoventa(orientacao) ? { largura: altura, altura: largura } : { largura, altura };
}

/** Maior retângulo com a proporção da imagem que cabe na área, centralizado (sem cortar). */
function caber(largura: number, altura: number, x0: number, y0: number, areaL: number, areaA: number): Caixa {
	const escala = Math.min(areaL / largura, areaA / altura);
	const l = largura * escala;
	const a = altura * escala;
	return { x: x0 + (areaL - l) / 2, y: y0 + (areaA - a) / 2, largura: l, altura: a };
}

/**
 * Tamanho da página e onde a imagem fica nela. `largura` e `altura` são as da imagem como ela
 * aparece, em pontos (ver tamanhoNatural); em A4 e Carta só a proporção importa.
 */
export function montarPagina(largura: number, altura: number, pagina: OpcoesPagina): LayoutPagina {
	if (pagina.tamanho === 'imagem') {
		// A página é a imagem, e a margem pedida entra em volta dela (com "nenhuma", página e
		// imagem têm exatamente a mesma medida: nem um filete branco). A orientação não vale aqui.
		// Limites do Acrobat: a imagem encolhe para a página, já com a margem dos dois lados, caber
		// no lado máximo; imagem minúscula ganha a página mínima e fica no meio dela.
		const m = MARGENS_PT[pagina.margem];
		const reduz = Math.min(1, (LADO_MAX_PT - 2 * m) / Math.max(largura, altura));
		const l = largura * reduz;
		const a = altura * reduz;
		// Área da imagem: ela mesma, sem conta que arredonde. A página é essa área mais a margem.
		const areaL = Math.max(l, LADO_MIN_PT - 2 * m);
		const areaA = Math.max(a, LADO_MIN_PT - 2 * m);
		return { largura: areaL + 2 * m, altura: areaA + 2 * m, caixa: caber(l, a, m, m, areaL, areaA) };
	}
	const [menor, maior] = TAMANHOS_PT[pagina.tamanho];
	const deitada = pagina.orientacao === 'paisagem' || (pagina.orientacao === 'auto' && largura > altura);
	const pl = deitada ? maior : menor;
	const pa = deitada ? menor : maior;
	const m = MARGENS_PT[pagina.margem];
	return { largura: pl, altura: pa, caixa: caber(largura, altura, m, m, pl - 2 * m, pa - 2 * m) };
}

/**
 * Matriz que desenha a imagem do arquivo (o quadrado 0–1 do PDF, com a primeira linha de pixels
 * em cima) dentro da caixa, já na orientação EXIF. A conta: a orientação diz onde a primeira
 * linha e a primeira coluna do arquivo devem aparecer (ex.: 6 = primeira linha à direita,
 * primeira coluna em cima, ou seja, girar 90° no sentido do relógio).
 */
export function matrizDaOrientacao(orientacao: OrientacaoExif, caixa: Caixa): Matriz {
	const { x, y, largura: w, altura: h } = caixa;
	switch (orientacao) {
		case 2: // espelhada na horizontal
			return [-w, 0, 0, h, x + w, y];
		case 3: // de ponta-cabeça
			return [-w, 0, 0, -h, x + w, y + h];
		case 4: // espelhada na vertical
			return [w, 0, 0, -h, x, y + h];
		case 5: // espelhada na diagonal principal
			return [0, -h, -w, 0, x + w, y + h];
		case 6: // girar 90° no sentido do relógio (celular em pé)
			return [0, -h, w, 0, x, y + h];
		case 7: // espelhada na outra diagonal
			return [0, h, w, 0, x, y];
		case 8: // girar 90° contra o relógio
			return [0, h, -w, 0, x + w, y];
		default:
			return [w, 0, 0, h, x, y];
	}
}

// ---- Montagem do PDF -----------------------------------------------------------------------

/** Falta de memória não é arquivo estragado: passa como veio, e a tela diz para usar menos arquivos. */
const faltouMemoria = (e: unknown) => e instanceof RangeError;

/** O que o PngEmbedder do pdf-lib guarda depois de abrir o PNG (UPNG): os pixels já separados. */
type PngAberto = { rgbChannel: Uint8Array; alphaChannel?: Uint8Array; width: number; height: number; bitsPerComponent: number };

const ESPACO_DE_COR = { 1: 'DeviceGray', 3: 'DeviceRGB', 4: 'DeviceCMYK' } as const;

function mesmosBytes(a: Uint8Array, b: Uint8Array): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
	return true;
}

type ImagemNoPdf = {
	ref: PDFRef;
	/** Medidas da imagem como gravada no arquivo. */
	largura: number;
	altura: number;
	orientacao: OrientacaoExif;
	dpi: Dpi;
	/** Tem transparência de verdade: ganha fundo branco. */
	transparente: boolean;
};

class Montador {
	private doc: PDFDocument;
	private perfis: { perfil: Uint8Array; ref: PDFRef }[] = [];

	constructor(doc: PDFDocument) {
		this.doc = doc;
	}

	/** [/ICCBased perfil]: o perfil entra uma vez só, mesmo que várias fotos usem o mesmo. */
	private espacoIcc(perfil: Uint8Array, componentes: 1 | 3 | 4): PDFObject {
		let achado = this.perfis.find((p) => mesmosBytes(p.perfil, perfil));
		if (!achado) {
			const stream = this.doc.context.flateStream(perfil, { N: componentes, Alternate: ESPACO_DE_COR[componentes] });
			achado = { perfil, ref: this.doc.context.register(stream) };
			this.perfis.push(achado);
		}
		return this.doc.context.obj([PDFName.of('ICCBased'), achado.ref]);
	}

	/**
	 * JPEG direto como objeto de imagem, sem o doc.embedJpg: aquele lê o cabeçalho com um
	 * DataView sobre o buffer inteiro (erra quando os bytes são um pedaço de buffer maior), não
	 * pula bytes de preenchimento e inverte todo CMYK. Aqui o cabeçalho já foi lido em lerJpeg.
	 */
	jpeg(bytes: Uint8Array, nome: string): ImagemNoPdf {
		const info = lerJpeg(bytes, nome);
		// CMYK do Photoshop (com o bloco Adobe) vem com os valores invertidos; o Decode desfaz.
		// Sem o bloco Adobe, o CMYK vem direto. Mesma regra do img2pdf.
		const invertido = info.componentes === 4 && info.adobe;
		const stream = this.doc.context.stream(info.limpo, {
			Type: 'XObject',
			Subtype: 'Image',
			Width: info.largura,
			Height: info.altura,
			BitsPerComponent: 8,
			ColorSpace: info.icc ? this.espacoIcc(info.icc, info.componentes) : ESPACO_DE_COR[info.componentes],
			Filter: 'DCTDecode',
			...(invertido ? { Decode: [1, 0, 1, 0, 1, 0, 1, 0] } : {})
		});
		return {
			ref: this.doc.context.register(stream),
			largura: info.largura,
			altura: info.altura,
			orientacao: info.orientacao,
			dpi: info.dpi,
			transparente: false
		};
	}

	/**
	 * PNG: o pdf-lib abre (PngEmbedder, que separa cor e transparência), mas quem comprime é o
	 * fflate. O compressor do pdf-lib (pako) levava 3,5 s num PNG de 12 MP, com a tela parada; o
	 * fflate faz o mesmo Flate em 1,2 s. Grava já, comprimido: guardar os pixels abertos de todas
	 * as imagens até o save() passaria de 1 GB com 30 PNGs grandes.
	 */
	async png(bytes: Uint8Array, nome: string): Promise<ImagemNoPdf> {
		const info = lerPng(bytes, nome);
		const entrada = info.animado ? pngSemAnimacao(bytes, nome) : bytes;
		const ctx = this.doc.context;
		let ref: PDFRef;
		let transparente: boolean;
		try {
			const png = (await PngEmbedder.for(entrada)) as unknown as { image: PngAberto };
			const { rgbChannel, alphaChannel, width, height, bitsPerComponent } = png.image;
			const comum = { Type: 'XObject', Subtype: 'Image', Width: width, Height: height, BitsPerComponent: bitsPerComponent };
			const mascara = alphaChannel
				? ctx.register(
						ctx.stream(zlibSync(alphaChannel, { level: 6 }), {
							...comum,
							ColorSpace: 'DeviceGray',
							Decode: [0, 1],
							Filter: 'FlateDecode'
						})
					)
				: undefined;
			ref = ctx.register(
				ctx.stream(zlibSync(rgbChannel, { level: 6 }), {
					...comum,
					ColorSpace: info.icc ? this.espacoIcc(info.icc, 3) : 'DeviceRGB',
					Filter: 'FlateDecode',
					...(mascara ? { SMask: mascara } : {})
				})
			);
			transparente = !!mascara;
		} catch (e) {
			if (faltouMemoria(e)) throw e;
			throw corrompido(nome);
		}
		return {
			ref,
			largura: info.largura,
			altura: info.altura,
			orientacao: 1, // PNG não tem a orientação do EXIF do JPEG; o pixel já vem em pé
			dpi: info.dpi,
			transparente
		};
	}

	pagina(imagem: ImagemNoPdf, opcoes: OpcoesPagina): void {
		const natural = tamanhoNatural(imagem.largura, imagem.altura, imagem.dpi, imagem.orientacao);
		const { largura, altura, caixa } = montarPagina(natural.largura, natural.altura, opcoes);
		const pagina = this.doc.addPage([largura, altura]);
		if (imagem.transparente) {
			pagina.pushOperators(
				pushGraphicsState(),
				setFillingRgbColor(1, 1, 1),
				rectangle(caixa.x, caixa.y, caixa.largura, caixa.altura),
				fill(),
				popGraphicsState()
			);
		}
		const nomeNaPagina = pagina.node.newXObject('Image', imagem.ref);
		pagina.pushOperators(
			pushGraphicsState(),
			concatTransformationMatrix(...matrizDaOrientacao(imagem.orientacao, caixa)),
			drawObject(nomeNaPagina),
			popGraphicsState()
		);
	}
}

/**
 * Junta as imagens num PDF, uma por página, na ordem recebida. Aceita JPG e PNG, conferidos
 * pelos bytes. Erro com mensagem pronta (e o nome do arquivo) sai como ErroArqx.
 */
export async function imagensParaPdf(
	arquivos: ArquivoEntrada[],
	pagina: OpcoesPagina,
	opcoes: OpcoesImagensParaPdf = {}
): Promise<ArquivoSaida> {
	if (!arquivos.length) throw new ErroArqx('Escolha pelo menos uma imagem.');
	const aceitos = ferramenta('jpg-para-pdf').aceita;
	// Confere tudo antes de começar: melhor avisar do HEIC na hora do que na imagem 40.
	const tipos = arquivos.map((a) => {
		const tipo = detectarTipo(a.bytes);
		const problema = problemaDoArquivo(a.nome, a.bytes.length, tipo, aceitos);
		if (problema) throw new ErroArqx(problema, a.nome);
		return tipo;
	});

	// updateMetadata: false, senão o pdf-lib carimba "pdf-lib" como Producer e Creator (igual ao
	// juntar.ts).
	const doc = await PDFDocument.create({ updateMetadata: false });
	const agora = new Date();
	doc.setProducer('Dunamis Space');
	doc.setCreator('ARQx');
	doc.setCreationDate(agora);
	doc.setModificationDate(agora);
	const montador = new Montador(doc);
	const total = arquivos.length;

	const nomeFinal = nomeDeSaida(arquivos[0].nome, '', 'pdf');
	for (let i = 0; i < total; i++) {
		const { nome, bytes } = arquivos[i];
		opcoes.onProgresso?.(i, total, `Adicionando "${nome}"`);
		try {
			const imagem = tipos[i] === 'jpg' ? montador.jpeg(bytes, nome) : await montador.png(bytes, nome);
			montador.pagina(imagem, pagina);
		} catch (e) {
			if ((e as Error)?.name === 'ErroArqx' || faltouMemoria(e)) throw e;
			throw corrompido(nome);
		}
		// A imagem já está dentro do PDF (com bytes próprios): a original sai da memória agora,
		// e não só no fim. Com 30 fotos de celular são uns 100 MB a menos no pico.
		arquivos[i] = { nome, bytes: new Uint8Array(0) };
		await cederAVez();
	}

	opcoes.onProgresso?.(total, total, 'Gerando o PDF final');
	await cederAVez();
	// Sem as pausas do pdf-lib (setTimeout, que a aba em segundo plano segura por 1 s cada): gravar
	// 80 MB de fotos de uma vez leva uns 75 ms.
	const saida = await doc.save({ objectsPerTick: Infinity });
	return { nome: nomeFinal, bytes: saida, tipo: 'application/pdf' };
}
