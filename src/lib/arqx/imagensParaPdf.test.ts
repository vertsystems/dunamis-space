import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	PDFRawStream,
	PDFRef,
	decodePDFRawStream,
	type PDFObject
} from 'pdf-lib';
import {
	DPI_PADRAO,
	LADO_MAX_PT,
	MARGENS_PT,
	MAX_PIXELS_PNG,
	TAMANHOS_PT,
	imagensParaPdf,
	lerExif,
	lerJpeg,
	lerPng,
	matrizDaOrientacao,
	montarPagina,
	pngSemAnimacao,
	tamanhoNatural,
	type OrientacaoExif
} from './imagensParaPdf';
import type { ArquivoEntrada, OpcoesPagina } from './tipos';

// ---- Imagens de teste ----------------------------------------------------------------------

const A4: OpcoesPagina = { tamanho: 'a4', orientacao: 'auto', margem: 'nenhuma' };
const IMAGEM: OpcoesPagina = { tamanho: 'imagem', orientacao: 'auto', margem: 'nenhuma' };

/** Imagem lisa w×h (RGB, ou RGBA se tiver alfa). */
function lisa(w: number, h: number, cor = { r: 200, g: 60, b: 20 }, alfa?: number) {
	return sharp({
		create: { width: w, height: h, channels: alfa === undefined ? 3 : 4, background: { ...cor, alpha: alfa ?? 1 } }
	});
}

/** w×h em quatro quadrantes: vermelho, verde / azul, amarelo. Serve para ver para onde cada canto foi. */
const CORES = [
	[255, 0, 0],
	[0, 255, 0],
	[0, 0, 255],
	[255, 255, 0]
];
function quadrantes(w: number, h: number) {
	const px = Buffer.alloc(w * h * 3);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const q = (y < h / 2 ? 0 : 2) + (x < w / 2 ? 0 : 1);
			px.set(CORES[q], (y * w + x) * 3);
		}
	return sharp(px, { raw: { width: w, height: h, channels: 3 } });
}

/** Padrão com todos os pixels diferentes, para conferir a decodificação do PNG pixel a pixel. */
function padrao(w: number, h: number, canais: 3 | 4 = 3) {
	const px = Buffer.alloc(w * h * canais);
	for (let i = 0; i < w * h; i++) {
		px[i * canais] = (i * 37) % 256;
		px[i * canais + 1] = (i * 91 + 13) % 256;
		px[i * canais + 2] = (i * 151 + 77) % 256;
		if (canais === 4) px[i * canais + 3] = i % 3 === 0 ? 0 : i % 3 === 1 ? 128 : 255;
	}
	return sharp(px, { raw: { width: w, height: h, channels: canais } });
}

const u8 = (b: Buffer | Uint8Array) => new Uint8Array(b);
const ent = (nome: string, b: Buffer | Uint8Array): ArquivoEntrada => ({ nome, bytes: u8(b) });

/** Bloco APP1 com EXIF big endian ("MM") só com a orientação. */
function app1ExifBigEndian(orientacao: number): Uint8Array {
	const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientacao, 0, 0, 0, 0, 0, 0];
	const dados = [...Buffer.from('Exif\0\0', 'latin1'), ...tiff];
	const tam = dados.length + 2;
	return new Uint8Array([0xff, 0xe1, tam >> 8, tam & 0xff, ...dados]);
}

/** Enfia bytes logo depois do SOI (FFD8). */
function depoisDoSoi(jpeg: Uint8Array, extra: Uint8Array): Uint8Array {
	const out = new Uint8Array(jpeg.length + extra.length);
	out.set(jpeg.subarray(0, 2));
	out.set(extra, 2);
	out.set(jpeg.subarray(2), 2 + extra.length);
	return out;
}

function posicaoDoMarcador(jpeg: Uint8Array, marcador: number): number {
	let p = 2;
	while (p < jpeg.length) {
		const m = jpeg[p + 1];
		if (m === marcador) return p;
		if (m === 0xda) break;
		p += 2 + ((jpeg[p + 2] << 8) | jpeg[p + 3]);
	}
	return -1;
}

const CRC = (() => {
	const t = new Uint32Array(256);
	for (let n = 0; n < 256; n++) {
		let c = n;
		for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		t[n] = c >>> 0;
	}
	return t;
})();
function blocoPng(tipo: string, dados: number[]): Uint8Array {
	const corpo = [...Buffer.from(tipo, 'latin1'), ...dados];
	let c = 0xffffffff;
	for (const b of corpo) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
	c = (c ^ 0xffffffff) >>> 0;
	const n = dados.length;
	return new Uint8Array([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255, ...corpo, c >>> 24, (c >> 16) & 255, (c >> 8) & 255, c & 255]);
}
const u32 = (v: number) => [v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255];

/** Enfia blocos no PNG logo depois do IHDR. */
function depoisDoIhdr(png: Uint8Array, ...blocos: Uint8Array[]): Uint8Array {
	const corte = 8 + 25;
	const extra = blocos.reduce((s, b) => s + b.length, 0);
	const out = new Uint8Array(png.length + extra);
	out.set(png.subarray(0, corte));
	let p = corte;
	for (const b of blocos) {
		out.set(b, p);
		p += b.length;
	}
	out.set(png.subarray(corte), p);
	return out;
}

// ---- Leitura do PDF gerado -----------------------------------------------------------------

type PaginaLida = {
	largura: number;
	altura: number;
	conteudo: string;
	imagem: PDFDict;
	imagemStream: PDFRawStream;
	/** Matriz [a b c d e f] do cm que desenha a imagem. */
	matriz: number[];
};

/** O objeto apontado, conferido como stream cru (o lookup tipado do pdf-lib não tem PDFRawStream). */
function streamCru(doc: PDFDocument, ref: PDFObject | undefined): PDFRawStream {
	const obj = doc.context.lookup(ref);
	if (!(obj instanceof PDFRawStream)) throw new Error(`esperava stream, veio ${obj}`);
	return obj;
}

async function lerPdf(bytes: Uint8Array): Promise<{ doc: PDFDocument; paginas: PaginaLida[] }> {
	const doc = await PDFDocument.load(bytes, { updateMetadata: false });
	const paginas = doc.getPages().map((p) => {
		const { width, height } = p.getSize();
		const contents = doc.context.lookup(p.node.get(PDFName.of('Contents')));
		const streams = contents instanceof PDFArray ? contents.asArray() : [contents];
		const conteudo = streams
			.map((s) => new TextDecoder('latin1').decode(decodePDFRawStream(streamCru(doc, s)).decode()))
			.join('\n');
		const xobjs = p.node.Resources()!.lookup(PDFName.of('XObject'), PDFDict);
		const [nome, ref] = xobjs.entries()[0];
		const imagemStream = streamCru(doc, ref);
		const num = '(-?[\\d.]+)';
		const m = conteudo.match(new RegExp(`${num} ${num} ${num} ${num} ${num} ${num} cm\\s+${nome.toString()} Do`));
		if (!m) throw new Error(`sem cm antes do Do: ${conteudo}`);
		return {
			largura: width,
			altura: height,
			conteudo,
			imagem: imagemStream.dict,
			imagemStream,
			matriz: m.slice(1, 7).map(Number)
		};
	});
	return { doc, paginas };
}

const num = (d: PDFDict, chave: string) => d.lookup(PDFName.of(chave), PDFNumber).asNumber();
const nomePdf = (d: PDFDict, chave: string) => d.get(PDFName.of(chave))?.toString();

function confereMatriz(atual: number[], esperada: number[]) {
	expect(atual).toHaveLength(6);
	atual.forEach((v, i) => expect(v).toBeCloseTo(esperada[i], 2));
}

// ---- EXIF ----------------------------------------------------------------------------------

describe('lerExif', () => {
	it('lê orientação e DPI do EXIF little endian (como o sharp e os celulares gravam)', async () => {
		const jpg = u8(await lisa(40, 20).jpeg().withMetadata({ orientation: 6, density: 300 }).toBuffer());
		const app1 = posicaoDoMarcador(jpg, 0xe1);
		const tam = (jpg[app1 + 2] << 8) | jpg[app1 + 3];
		const tiff = jpg.subarray(app1 + 4 + 6, app1 + 2 + tam);
		expect(tiff[0]).toBe(0x49); // "II"
		const r = lerExif(tiff);
		expect(r.orientacao).toBe(6);
		expect(r.dpi?.x).toBeCloseTo(300);
		expect(r.dpi?.y).toBeCloseTo(300);
	});

	it('lê orientação do EXIF big endian ("MM")', () => {
		const app1 = app1ExifBigEndian(8);
		expect(lerExif(app1.subarray(4 + 6)).orientacao).toBe(8);
	});

	it('lê todas as orientações de 1 a 8', () => {
		for (let o = 1; o <= 8; o++) expect(lerExif(app1ExifBigEndian(o).subarray(10)).orientacao).toBe(o);
	});

	it('EXIF torto, cortado ou com valor fora de 1–8 vira orientação 1, sem erro', () => {
		expect(lerExif(new Uint8Array(0)).orientacao).toBe(1);
		expect(lerExif(new Uint8Array([0x4d, 0x4d, 0, 42, 0xff, 0xff, 0xff, 0xff])).orientacao).toBe(1);
		expect(lerExif(app1ExifBigEndian(9).subarray(10)).orientacao).toBe(1);
		expect(lerExif(app1ExifBigEndian(0).subarray(10)).orientacao).toBe(1);
		expect(lerExif(app1ExifBigEndian(6).subarray(10, 20)).orientacao).toBe(1); // cortado no meio
		expect(lerExif(Buffer.from('lixo qualquer aqui')).dpi).toBeNull();
	});
});

// ---- JPEG ----------------------------------------------------------------------------------

describe('lerJpeg', () => {
	it('lê medidas como gravadas, orientação e DPI do JFIF/EXIF', async () => {
		const jpg = u8(await lisa(40, 20).jpeg().withMetadata({ orientation: 6, density: 150 }).toBuffer());
		const info = lerJpeg(jpg, 'foto.jpg');
		expect(info).toMatchObject({ largura: 40, altura: 20, componentes: 3, orientacao: 6, adobe: false });
		expect(info.dpi?.x).toBeCloseTo(150);
	});

	it('sem DPI declarado devolve null (vale o padrão de 96)', async () => {
		const info = lerJpeg(u8(await lisa(40, 20).jpeg().toBuffer()), 'a.jpg');
		expect(info.dpi).toBeNull();
		expect(info.orientacao).toBe(1);
	});

	it('JFIF com densidade só de proporção (unidade 0) não vira DPI', async () => {
		const jpg = u8(await lisa(40, 20).jpeg().toBuffer());
		const jfif = new Uint8Array([0xff, 0xe0, 0, 16, ...Buffer.from('JFIF\0', 'latin1'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
		expect(lerJpeg(depoisDoSoi(jpg, jfif), 'a.jpg').dpi).toBeNull();
		const jfif300 = new Uint8Array([0xff, 0xe0, 0, 16, ...Buffer.from('JFIF\0', 'latin1'), 1, 1, 1, 1, 44, 1, 44, 0, 0]);
		expect(lerJpeg(depoisDoSoi(jpg, jfif300), 'a.jpg').dpi).toEqual({ x: 300, y: 300 });
	});

	it('limpo: tira EXIF, perfil e lixo do fim sem mexer num pixel', async () => {
		const original = u8(
			await quadrantes(64, 32).jpeg({ quality: 90 }).withMetadata({ orientation: 6 }).withIccProfile('p3').toBuffer()
		);
		const comRabo = new Uint8Array([...original, ...Buffer.from('mapa HDR do celular grudado depois do fim')]);
		const info = lerJpeg(comRabo, 'foto.jpg');
		const texto = Buffer.from(info.limpo).toString('latin1');
		expect(texto).not.toContain('Exif');
		expect(texto).not.toContain('ICC_PROFILE');
		expect(texto).not.toContain('mapa HDR');
		expect(info.limpo[info.limpo.length - 2]).toBe(0xff);
		expect(info.limpo[info.limpo.length - 1]).toBe(0xd9);
		expect(info.limpo.length).toBeLessThan(original.length);
		// Os pixels decodificados são exatamente os mesmos (ignoreIcc: sem isso o sharp converteria
		// o original de P3 para sRGB, e a comparação seria de cor, não de bytes).
		const a = await sharp(Buffer.from(original), { ignoreIcc: true }).raw().toBuffer();
		const b = await sharp(Buffer.from(info.limpo), { ignoreIcc: true }).raw().toBuffer();
		expect(b.equals(a)).toBe(true);
		// E o perfil foi guardado para ir ao PDF.
		expect(info.icc).not.toBeNull();
	});

	it('JPEG progressivo: lê e limpa sem perder as varreduras', async () => {
		const jpg = u8(await padrao(48, 32).jpeg({ progressive: true }).withMetadata({ orientation: 3 }).toBuffer());
		const info = lerJpeg(jpg, 'prog.jpg');
		expect(info.orientacao).toBe(3);
		const a = await sharp(Buffer.from(jpg)).raw().toBuffer();
		const b = await sharp(Buffer.from(info.limpo)).raw().toBuffer();
		expect(b.equals(a)).toBe(true);
	});

	it('aceita bytes de preenchimento (0xFF a mais) antes de um marcador', async () => {
		const jpg = u8(await lisa(30, 10).jpeg().toBuffer());
		const comPreenchimento = depoisDoSoi(jpg, new Uint8Array([0xff, 0xff, 0xff]));
		expect(lerJpeg(comPreenchimento, 'a.jpg')).toMatchObject({ largura: 30, altura: 10 });
	});

	it('funciona com os bytes num pedaço de buffer maior (byteOffset ≠ 0)', async () => {
		const jpg = u8(await lisa(30, 10).jpeg().withMetadata({ orientation: 8 }).toBuffer());
		const grande = new Uint8Array(jpg.length + 100);
		grande.set(jpg, 57);
		const pedaco = grande.subarray(57, 57 + jpg.length);
		expect(lerJpeg(pedaco, 'a.jpg')).toMatchObject({ largura: 30, altura: 10, orientacao: 8 });
	});

	it('CMYK: 4 componentes e o bloco Adobe', async () => {
		const jpg = u8(await lisa(30, 10).toColourspace('cmyk').jpeg().toBuffer());
		expect(lerJpeg(jpg, 'a.jpg')).toMatchObject({ componentes: 4, adobe: true });
	});

	it('JPG sem perdas, aritmético ou de 12 bits: erro claro com o nome do arquivo', async () => {
		const jpg = u8(await lisa(30, 10).jpeg().toBuffer());
		const sof = posicaoDoMarcador(jpg, 0xc0);
		const semPerdas = jpg.slice();
		semPerdas[sof + 1] = 0xc3;
		expect(() => lerJpeg(semPerdas, 'raro.jpg')).toThrow(/"raro.jpg" usa um tipo de JPG pouco comum/);
		const doze = jpg.slice();
		doze[sof + 4] = 12;
		expect(() => lerJpeg(doze, 'raro.jpg')).toThrow(/pouco comum/);
	});

	it('arquivo cortado antes da imagem: erro de corrompido', async () => {
		const jpg = u8(await lisa(30, 10).jpeg().toBuffer());
		expect(() => lerJpeg(jpg.subarray(0, 30), 'cortado.jpg')).toThrow(/Não consegui ler "cortado.jpg"/);
	});
});

// ---- PNG -----------------------------------------------------------------------------------

describe('lerPng', () => {
	it('lê medidas e DPI do pHYs', async () => {
		const png = u8(await lisa(40, 20).png().withMetadata({ density: 300 }).toBuffer());
		const info = lerPng(png, 'a.png');
		expect(info).toMatchObject({ largura: 40, altura: 20, animado: false });
		expect(info.dpi?.x).toBeCloseTo(300, 0);
	});

	it('lê o perfil de cor (iCCP) e confere que é RGB', async () => {
		const png = u8(await lisa(40, 20).png().withIccProfile('p3').toBuffer());
		const icc = lerPng(png, 'a.png').icc!;
		expect(Buffer.from(icc.subarray(36, 40)).toString('latin1')).toBe('acsp');
		expect(Buffer.from(icc.subarray(16, 20)).toString('latin1')).toBe('RGB ');
	});

	it('PNG gigante é recusado antes de abrir, com o tamanho e a saída', () => {
		const ihdr = blocoPng('IHDR', [...u32(10_000), ...u32(10_000), 8, 2, 0, 0, 0]);
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...ihdr, ...blocoPng('IEND', [])]);
		expect(10_000 * 10_000).toBeGreaterThan(MAX_PIXELS_PNG);
		expect(() => lerPng(png, 'banner.png')).toThrow(/"banner.png" é grande demais: 10000 x 10000 pixels.*salve como JPG/);
	});

	it('PNG animado: tira os blocos da animação e fica a imagem parada', async () => {
		const png = u8(await padrao(8, 6).png().toBuffer());
		const actl = blocoPng('acTL', [...u32(2), ...u32(0)]);
		const fctl = blocoPng('fcTL', [...u32(0), ...u32(8), ...u32(6), ...u32(0), ...u32(0), 0, 1, 0, 1, 0, 0]);
		const apng = depoisDoIhdr(png, actl, fctl);
		expect(lerPng(apng, 'a.png').animado).toBe(true);
		const parado = pngSemAnimacao(apng, 'a.png');
		expect(Buffer.from(parado).equals(Buffer.from(png))).toBe(true);
	});
});

// ---- Geometria -----------------------------------------------------------------------------

describe('tamanhoNatural', () => {
	it('usa o DPI declarado: 2480 x 3508 px a 300 DPI é uma folha A4', () => {
		const t = tamanhoNatural(2480, 3508, { x: 300, y: 300 });
		expect(t.largura).toBeCloseTo(595.2, 1);
		expect(t.altura).toBeCloseTo(841.9, 1);
	});

	it(`sem DPI vale ${DPI_PADRAO}: 960 px viram 720 pt`, () => {
		expect(tamanhoNatural(960, 480, null)).toEqual({ largura: 720, altura: 360 });
	});

	it('orientação 5 a 8 troca largura e altura', () => {
		expect(tamanhoNatural(960, 480, null, 6)).toEqual({ largura: 360, altura: 720 });
		expect(tamanhoNatural(960, 480, null, 3)).toEqual({ largura: 720, altura: 360 });
	});
});

describe('montarPagina', () => {
	const [a4l, a4a] = TAMANHOS_PT.a4;

	it('A4 auto: imagem deitada → página deitada; em pé → em pé; quadrada → em pé', () => {
		expect(montarPagina(400, 200, A4)).toMatchObject({ largura: a4a, altura: a4l });
		expect(montarPagina(200, 400, A4)).toMatchObject({ largura: a4l, altura: a4a });
		expect(montarPagina(300, 300, A4)).toMatchObject({ largura: a4l, altura: a4a });
	});

	it('retrato e paisagem forçam a página, seja qual for a imagem', () => {
		expect(montarPagina(400, 200, { ...A4, orientacao: 'retrato' })).toMatchObject({ largura: a4l, altura: a4a });
		expect(montarPagina(200, 400, { ...A4, orientacao: 'paisagem' })).toMatchObject({ largura: a4a, altura: a4l });
	});

	it('Carta tem 612 x 792 pt', () => {
		expect(montarPagina(200, 400, { ...A4, tamanho: 'carta' })).toMatchObject({ largura: 612, altura: 792 });
		expect(montarPagina(400, 200, { ...A4, tamanho: 'carta' })).toMatchObject({ largura: 792, altura: 612 });
	});

	it('imagem inteira, centralizada, sem distorcer, dentro da margem', () => {
		for (const margem of ['nenhuma', 'pequena', 'grande'] as const) {
			const m = MARGENS_PT[margem];
			for (const [w, h] of [
				[400, 200],
				[200, 400],
				[1000, 1010],
				[30, 2000]
			]) {
				for (const orientacao of ['auto', 'retrato', 'paisagem'] as const) {
					const { largura, altura, caixa } = montarPagina(w, h, { tamanho: 'a4', orientacao, margem });
					expect(caixa.largura / caixa.altura).toBeCloseTo(w / h, 6); // proporção mantida
					expect(caixa.x).toBeGreaterThanOrEqual(m - 1e-9);
					expect(caixa.y).toBeGreaterThanOrEqual(m - 1e-9);
					expect(caixa.x + caixa.largura).toBeLessThanOrEqual(largura - m + 1e-9);
					expect(caixa.y + caixa.altura).toBeLessThanOrEqual(altura - m + 1e-9);
					// Centralizada e encostando na margem em pelo menos um eixo (contain).
					expect(caixa.x * 2 + caixa.largura).toBeCloseTo(largura, 6);
					expect(caixa.y * 2 + caixa.altura).toBeCloseTo(altura, 6);
					expect(Math.min(caixa.x, caixa.y)).toBeCloseTo(m, 6);
				}
			}
		}
	});

	it('margens: nenhuma 0, pequena 20, grande 40 pt', () => {
		expect(MARGENS_PT).toEqual({ nenhuma: 0, pequena: 20, grande: 40 });
		const c = montarPagina(400, 200, { tamanho: 'a4', orientacao: 'auto', margem: 'grande' }).caixa;
		expect(c.x).toBeCloseTo(40);
		expect(c.largura).toBeCloseTo(a4a - 80);
		expect(c.altura).toBeCloseTo((a4a - 80) / 2);
	});

	it('imagem sem margem: a página é exatamente a imagem, sem um filete branco', () => {
		// Medidas reais, com casas quebradas: arte A4 a 300 DPI, print de iPhone, foto de celular em pé.
		const naturais = [
			tamanhoNatural(2480, 3508, { x: 300, y: 300 }),
			tamanhoNatural(1179, 2556, null),
			tamanhoNatural(4032, 3024, { x: 72, y: 72 }, 6),
			{ largura: 595.2755905511812, altura: 841.8897637795276 },
			{ largura: 333.3333333333333, altura: 100.1 + 0.2 }
		];
		for (const { largura: w, altura: h } of naturais) {
			expect(montarPagina(w, h, IMAGEM)).toEqual({ largura: w, altura: h, caixa: { x: 0, y: 0, largura: w, altura: h } });
		}
	});

	it('imagem com margem pequena ou grande: a página é a imagem mais o branco em volta', () => {
		for (const margem of ['pequena', 'grande'] as const) {
			const m = MARGENS_PT[margem];
			for (const [w, h] of [
				[720, 360],
				[360, 720],
				[595.2755905511812, 841.8897637795276],
				[123.4, 56.7]
			]) {
				const r = montarPagina(w, h, { tamanho: 'imagem', orientacao: 'auto', margem });
				expect(r.largura).toBe(w + 2 * m);
				expect(r.altura).toBe(h + 2 * m);
				// A imagem não encolhe nem estica: fica inteira, em (m, m), com a margem igual nos quatro lados.
				expect(r.caixa).toEqual({ x: m, y: m, largura: w, altura: h });
			}
		}
		expect(montarPagina(720, 360, { tamanho: 'imagem', orientacao: 'auto', margem: 'grande' })).toEqual({
			largura: 800,
			altura: 440,
			caixa: { x: 40, y: 40, largura: 720, altura: 360 }
		});
	});

	it('imagem: a orientação não muda nada, com ou sem margem', () => {
		for (const margem of ['nenhuma', 'pequena', 'grande'] as const) {
			const auto = montarPagina(720, 360, { tamanho: 'imagem', orientacao: 'auto', margem });
			for (const orientacao of ['retrato', 'paisagem'] as const) {
				expect(montarPagina(720, 360, { tamanho: 'imagem', orientacao, margem })).toEqual(auto);
				expect(montarPagina(360, 720, { tamanho: 'imagem', orientacao, margem })).toEqual(
					montarPagina(360, 720, { tamanho: 'imagem', orientacao: 'auto', margem })
				);
			}
		}
	});

	it('imagem enorme é reduzida ao limite do Acrobat, mantendo a proporção', () => {
		const r = montarPagina(30_000, 15_000, IMAGEM);
		expect(r.largura).toBe(LADO_MAX_PT);
		expect(r.altura).toBe(LADO_MAX_PT / 2);
		expect(r.caixa).toEqual({ x: 0, y: 0, largura: LADO_MAX_PT, altura: LADO_MAX_PT / 2 });
	});

	it('imagem com margem: a página, com o branco, nunca passa do limite do Acrobat', () => {
		// A conta da redução pode errar na 12ª casa (≈ 2e-12 pt); passar disso seria erro de verdade.
		const folga = 1e-9;
		for (const margem of ['nenhuma', 'pequena', 'grande'] as const) {
			const m = MARGENS_PT[margem];
			for (const [w, h] of [
				[30_000, 15_000],
				[15_000, 30_000],
				[50_000, 50_000],
				[14_390, 100],
				[100, 14_399.5],
				[LADO_MAX_PT, 7_000]
			]) {
				const r = montarPagina(w, h, { tamanho: 'imagem', orientacao: 'auto', margem });
				expect(Math.max(r.largura, r.altura)).toBeLessThanOrEqual(LADO_MAX_PT + folga);
				if (Math.max(w, h) + 2 * m > LADO_MAX_PT) {
					// Passou do limite com a margem: encolhe até a página bater nele, nem um ponto a menos.
					expect(Math.max(r.largura, r.altura)).toBeCloseTo(LADO_MAX_PT, 6);
				} else {
					expect([r.largura, r.altura]).toEqual([w + 2 * m, h + 2 * m]);
				}
				expect(r.caixa.x).toBe(m);
				expect(r.caixa.y).toBe(m);
				expect(r.largura).toBeCloseTo(r.caixa.largura + 2 * m, 9);
				expect(r.altura).toBeCloseTo(r.caixa.altura + 2 * m, 9);
				expect(r.caixa.largura / r.caixa.altura).toBeCloseTo(w / h, 9);
			}
		}
		// Cabe certinho com a margem: não encolhe nada.
		const justa = montarPagina(LADO_MAX_PT - 80, 500, { tamanho: 'imagem', orientacao: 'auto', margem: 'grande' });
		expect(justa).toEqual({ largura: LADO_MAX_PT, altura: 580, caixa: { x: 40, y: 40, largura: LADO_MAX_PT - 80, altura: 500 } });
	});

	it('imagem minúscula ganha página de pelo menos 3 pt, com a imagem inteira no meio', () => {
		const r = montarPagina(1.5, 0.75, IMAGEM);
		expect(r.largura).toBe(3);
		expect(r.altura).toBe(3);
		expect(r.caixa).toEqual({ x: 0, y: 0.75, largura: 3, altura: 1.5 });
	});

	it('imagem minúscula com margem: a margem já passa do mínimo, e a imagem fica inteira em (m, m)', () => {
		expect(montarPagina(1.5, 0.75, { tamanho: 'imagem', orientacao: 'auto', margem: 'pequena' })).toEqual({
			largura: 41.5,
			altura: 40.75,
			caixa: { x: 20, y: 20, largura: 1.5, altura: 0.75 }
		});
		expect(montarPagina(0.5, 2, { tamanho: 'imagem', orientacao: 'paisagem', margem: 'grande' })).toEqual({
			largura: 80.5,
			altura: 82,
			caixa: { x: 40, y: 40, largura: 0.5, altura: 2 }
		});
	});
});

describe('matrizDaOrientacao', () => {
	it('orientação 1 é a matriz comum [w 0 0 h x y]', () => {
		expect(matrizDaOrientacao(1, { x: 10, y: 20, largura: 300, altura: 200 })).toEqual([300, 0, 0, 200, 10, 20]);
	});

	it('orientação 6 (celular em pé) gira 90° no sentido do relógio', () => {
		expect(matrizDaOrientacao(6, { x: 10, y: 20, largura: 200, altura: 300 })).toEqual([0, -300, 200, 0, 10, 320]);
	});

	// A prova de verdade: o sharp (libvips) aplica o EXIF sozinho; cada canto da imagem gravada
	// tem de cair, pela nossa matriz, no mesmo lugar onde o libvips o pôs.
	for (let o = 1 as OrientacaoExif; o <= 8; o++) {
		it(`orientação ${o} bate com o que o libvips mostra`, async () => {
			const W = 40;
			const H = 20;
			const jpg = await quadrantes(W, H).jpeg({ quality: 100 }).withMetadata({ orientation: o }).toBuffer();
			const { data, info } = await sharp(jpg).autoOrient().raw().toBuffer({ resolveWithObject: true });
			expect([info.width, info.height]).toEqual(o >= 5 ? [H, W] : [W, H]);
			const m = matrizDaOrientacao(o, { x: 0, y: 0, largura: info.width, altura: info.height });
			const centros = [
				[W / 4, H / 4],
				[(3 * W) / 4, H / 4],
				[W / 4, (3 * H) / 4],
				[(3 * W) / 4, (3 * H) / 4]
			];
			centros.forEach(([cx, cy], q) => {
				// Quadrado 0–1 do PDF: u da esquerda para a direita, v de baixo para cima.
				const u = cx / W;
				const v = 1 - cy / H;
				const X = m[0] * u + m[2] * v + m[4];
				const Y = m[1] * u + m[3] * v + m[5];
				const px = Math.floor(X);
				const py = Math.floor(info.height - Y); // PDF sobe, imagem desce
				const i = (py * info.width + px) * info.channels;
				const cor = [data[i], data[i + 1], data[i + 2]];
				cor.forEach((c, k) => expect(Math.abs(c - CORES[q][k])).toBeLessThan(40));
			});
		});
	}
});

// ---- O motor inteiro -----------------------------------------------------------------------

describe('imagensParaPdf', () => {
	it('uma imagem por página, na ordem recebida, e o nome vem da primeira', async () => {
		const arquivos = [
			ent('Foto da Loja.JPG', await lisa(96, 48).jpeg().toBuffer()),
			ent('b.png', await lisa(48, 96).png().withMetadata({ density: 96 }).toBuffer()),
			ent('c.jpg', await lisa(192, 96).jpeg().toBuffer())
		];
		const saida = await imagensParaPdf(arquivos, IMAGEM);
		expect(saida.nome).toBe('Foto da Loja.pdf');
		expect(saida.tipo).toBe('application/pdf');
		const { doc, paginas } = await lerPdf(saida.bytes);
		expect(doc.getProducer()).toBe('Dunamis Space');
		expect(doc.getCreator()).toBe('ARQx');
		expect(paginas.map((p) => [p.largura, p.altura])).toEqual([
			[72, 36],
			[36, 72],
			[144, 72]
		]);
	});

	it('o JPEG entra sem recodificar (DCTDecode, os mesmos bytes da imagem limpa)', async () => {
		// Sem withMetadata: ele embute um perfil sRGB, e aqui o teste é do JPEG sem perfil.
		const jpg = u8(await padrao(64, 48).jpeg({ quality: 80 }).toBuffer());
		const { paginas } = await lerPdf((await imagensParaPdf([ent('a.jpg', jpg)], A4)).bytes);
		const img = paginas[0].imagem;
		expect(nomePdf(img, 'Filter')).toBe('/DCTDecode');
		expect(nomePdf(img, 'ColorSpace')).toBe('/DeviceRGB');
		expect([num(img, 'Width'), num(img, 'Height'), num(img, 'BitsPerComponent')]).toEqual([64, 48, 8]);
		const dentro = paginas[0].imagemStream.getContents();
		expect(Buffer.from(dentro).equals(Buffer.from(lerJpeg(jpg, 'a.jpg').limpo))).toBe(true);
	});

	it('foto de celular com EXIF 6: página em pé e matriz de rotação aplicada', async () => {
		// Gravada deitada (400 x 300), para ser vista em pé (300 x 400).
		const jpg = await lisa(400, 300).jpeg().withMetadata({ orientation: 6 }).toBuffer();
		const { paginas } = await lerPdf((await imagensParaPdf([ent('celular.jpg', jpg)], A4)).bytes);
		const [l, a] = TAMANHOS_PT.a4;
		const p = paginas[0];
		expect([p.largura, p.altura]).toEqual([l, a]); // em pé
		// A imagem do arquivo continua 400 x 300; quem gira é a matriz.
		expect([num(p.imagem, 'Width'), num(p.imagem, 'Height')]).toEqual([400, 300]);
		const w = l; // cabe pela largura: 300:400 é mais "gordo" que o A4
		const h = (l * 400) / 300;
		const y = (a - h) / 2;
		confereMatriz(p.matriz, [0, -h, w, 0, 0, y + h]);
	});

	it('foto com EXIF 8 em big endian: página em pé, matriz de 90° contra o relógio', async () => {
		const jpg = depoisDoSoi(u8(await lisa(400, 300).jpeg().toBuffer()), app1ExifBigEndian(8));
		const { paginas } = await lerPdf((await imagensParaPdf([ent('mm.jpg', jpg)], IMAGEM)).bytes);
		const p = paginas[0];
		expect([p.largura, p.altura]).toEqual([225, 300]); // 300 x 400 px a 96 DPI
		confereMatriz(p.matriz, [0, 300, -225, 0, 225, 0]);
	});

	it('foto sem EXIF: matriz comum, sem rotação', async () => {
		const jpg = await lisa(400, 300).jpeg().toBuffer();
		const { paginas } = await lerPdf((await imagensParaPdf([ent('a.jpg', jpg)], IMAGEM)).bytes);
		confereMatriz(paginas[0].matriz, [300, 0, 0, 225, 0, 0]);
	});

	it('página de cada opção: Da imagem, A4 e Carta, auto, retrato e paisagem, com margem', async () => {
		// Sem DPI declarado: 96 DPI, então 400 x 200 px viram 300 x 150 pt no tamanho "imagem".
		const deitada = await lisa(400, 200).jpeg().toBuffer();
		const emPe = await lisa(200, 400).jpeg().toBuffer();
		const casos: [OpcoesPagina, Buffer, [number, number]][] = [
			[{ tamanho: 'imagem', orientacao: 'auto', margem: 'nenhuma' }, deitada, [300, 150]],
			[{ tamanho: 'imagem', orientacao: 'retrato', margem: 'pequena' }, deitada, [340, 190]],
			[{ tamanho: 'imagem', orientacao: 'paisagem', margem: 'grande' }, emPe, [230, 380]],
			[{ tamanho: 'a4', orientacao: 'auto', margem: 'nenhuma' }, deitada, [841.89, 595.28]],
			[{ tamanho: 'a4', orientacao: 'auto', margem: 'nenhuma' }, emPe, [595.28, 841.89]],
			[{ tamanho: 'a4', orientacao: 'retrato', margem: 'pequena' }, deitada, [595.28, 841.89]],
			[{ tamanho: 'a4', orientacao: 'paisagem', margem: 'grande' }, emPe, [841.89, 595.28]],
			[{ tamanho: 'carta', orientacao: 'auto', margem: 'pequena' }, deitada, [792, 612]],
			[{ tamanho: 'carta', orientacao: 'retrato', margem: 'nenhuma' }, deitada, [612, 792]]
		];
		for (const [opcoes, img, [pl, pa]] of casos) {
			const { paginas } = await lerPdf((await imagensParaPdf([ent('a.jpg', img)], opcoes)).bytes);
			const p = paginas[0];
			expect(p.largura).toBeCloseTo(pl, 2);
			expect(p.altura).toBeCloseTo(pa, 2);
			// A matriz desenha exatamente a caixa calculada (largura, altura, x, y).
			const natural = tamanhoNatural(img === deitada ? 400 : 200, img === deitada ? 200 : 400, null);
			const { caixa } = montarPagina(natural.largura, natural.altura, opcoes);
			confereMatriz(p.matriz, [caixa.largura, 0, 0, caixa.altura, caixa.x, caixa.y]);
			expect(caixa.x).toBeGreaterThanOrEqual(MARGENS_PT[opcoes.margem] - 0.01);
			if (opcoes.tamanho === 'imagem') {
				// Da imagem: a margem é a mesma nos quatro lados, e sem margem a imagem cobre a página toda.
				const m = MARGENS_PT[opcoes.margem];
				confereMatriz(p.matriz, [pl - 2 * m, 0, 0, pa - 2 * m, m, m]);
			}
		}
	});

	it('DPI do PNG (pixels por metro, inteiro) volta redondo: 72 DPI dá 1 pt por pixel', async () => {
		const png = await lisa(100, 50).png().withMetadata({ density: 72 }).toBuffer();
		const { paginas } = await lerPdf((await imagensParaPdf([ent('a.png', png)], IMAGEM)).bytes);
		expect([paginas[0].largura, paginas[0].altura]).toEqual([100, 50]);
	});

	it('tamanho imagem respeita o DPI declarado (arte A4 a 300 DPI vira página A4)', async () => {
		const jpg = await lisa(1240, 1754).jpeg().withMetadata({ density: 150 }).toBuffer(); // A4 a 150 DPI
		const png = await lisa(600, 300).png().withMetadata({ density: 300 }).toBuffer();
		const { paginas } = await lerPdf((await imagensParaPdf([ent('arte.jpg', jpg), ent('b.png', png)], IMAGEM)).bytes);
		expect(paginas[0].largura).toBeCloseTo(595.2, 0);
		expect(paginas[0].altura).toBeCloseTo(841.9, 0);
		expect(paginas[1].largura).toBeCloseTo(144, 0);
		expect(paginas[1].altura).toBeCloseTo(72, 0);
	});

	it('PNG com transparência: vira máscara e ganha fundo branco por baixo', async () => {
		const png = await lisa(60, 40, { r: 0, g: 0, b: 255 }, 0.5).png().toBuffer();
		const { doc, paginas } = await lerPdf((await imagensParaPdf([ent('logo.png', png)], A4)).bytes);
		const p = paginas[0];
		expect(p.imagem.get(PDFName.of('SMask'))).toBeInstanceOf(PDFRef);
		const mascara = streamCru(doc, p.imagem.get(PDFName.of('SMask')));
		const alfa = decodePDFRawStream(mascara).decode();
		expect(alfa[0]).toBe(128);
		// Retângulo branco (1 1 1 rg ... re f) antes de desenhar a imagem.
		const branco = p.conteudo.indexOf('1 1 1 rg');
		expect(branco).toBeGreaterThanOrEqual(0);
		expect(p.conteudo.indexOf(' re')).toBeGreaterThan(branco);
		expect(p.conteudo.indexOf(' Do')).toBeGreaterThan(p.conteudo.indexOf(' re'));
	});

	it('PNG com transparência e margem: o fundo branco fica só sob a imagem, não na página inteira', async () => {
		// 60 x 40 px sem DPI = 45 x 30 pt; com margem pequena a página tem 85 x 70.
		const png = await lisa(60, 40, { r: 0, g: 0, b: 255 }, 0.5).png().toBuffer();
		const opcoes: OpcoesPagina = { tamanho: 'imagem', orientacao: 'auto', margem: 'pequena' };
		const { paginas } = await lerPdf((await imagensParaPdf([ent('logo.png', png)], opcoes)).bytes);
		const p = paginas[0];
		expect([p.largura, p.altura]).toEqual([85, 70]);
		const n = '(-?[\\d.]+)';
		const retangulos = [...p.conteudo.matchAll(new RegExp(`${n} ${n} ${n} ${n} re`, 'g'))].map((r) => r.slice(1, 5).map(Number));
		expect(retangulos).toEqual([[20, 20, 45, 30]]);
		confereMatriz(p.matriz, [45, 0, 0, 30, 20, 20]);
	});

	it('PNG sem transparência: sem máscara e sem retângulo', async () => {
		const png = await lisa(60, 40).png().toBuffer();
		const { paginas } = await lerPdf((await imagensParaPdf([ent('a.png', png)], A4)).bytes);
		expect(paginas[0].imagem.has(PDFName.of('SMask'))).toBe(false);
		expect(paginas[0].conteudo).not.toContain(' re');
	});

	// Cada variante de PNG tem de chegar ao PDF com os mesmos pixels que o sharp lê dela.
	const variantes: [string, () => Promise<Buffer>][] = [
		['comum', () => padrao(13, 7).png().toBuffer()],
		['com paleta', () => padrao(13, 7).png({ palette: true, colours: 64 }).toBuffer()],
		['com paleta e transparência', () => padrao(13, 7, 4).png({ palette: true }).toBuffer()],
		['de 16 bits', () => padrao(13, 7).toColourspace('rgb16').png().toBuffer()],
		['entrelaçado', () => padrao(13, 7).png({ progressive: true }).toBuffer()],
		['em tons de cinza', () => padrao(13, 7).toColourspace('b-w').png().toBuffer()],
		['RGBA', () => padrao(13, 7, 4).png().toBuffer()]
	];
	for (const [nome, gerar] of variantes) {
		it(`PNG ${nome}: pixels certos no PDF`, async () => {
			const png = await gerar();
			const { doc, paginas } = await lerPdf((await imagensParaPdf([ent('v.png', png)], IMAGEM)).bytes);
			const img = paginas[0].imagem;
			expect([num(img, 'Width'), num(img, 'Height')]).toEqual([13, 7]);
			const rgbPdf = decodePDFRawStream(paginas[0].imagemStream).decode();
			const { data, info } = await sharp(png)
				.toColourspace('srgb')
				.ensureAlpha()
				.raw({ depth: 'uchar' })
				.toBuffer({ resolveWithObject: true });
			expect(info.channels).toBe(4);
			let maiorDiferenca = 0;
			for (let i = 0; i < 13 * 7; i++)
				for (let k = 0; k < 3; k++) maiorDiferenca = Math.max(maiorDiferenca, Math.abs(rgbPdf[i * 3 + k] - data[i * 4 + k]));
			expect(maiorDiferenca).toBeLessThanOrEqual(1); // 16 → 8 bits: arredondamento
			const temAlfa = [...data].some((v, i) => i % 4 === 3 && v < 255);
			expect(img.has(PDFName.of('SMask'))).toBe(temAlfa);
			if (temAlfa) {
				const alfa = decodePDFRawStream(streamCru(doc, img.get(PDFName.of('SMask')))).decode();
				for (let i = 0; i < 13 * 7; i++) expect(Math.abs(alfa[i] - data[i * 4 + 3])).toBeLessThanOrEqual(1);
			}
		});
	}

	it('PNG animado entra com a imagem parada', async () => {
		const png = u8(await padrao(8, 6).png().toBuffer());
		const actl = blocoPng('acTL', [...u32(2), ...u32(0)]);
		const fctl = blocoPng('fcTL', [...u32(0), ...u32(8), ...u32(6), ...u32(0), ...u32(0), 0, 1, 0, 1, 0, 0]);
		const { paginas } = await lerPdf((await imagensParaPdf([ent('anim.png', depoisDoIhdr(png, actl, fctl))], A4)).bytes);
		expect(num(paginas[0].imagem, 'Width')).toBe(8);
	});

	it('JPEG CMYK do Photoshop: DeviceCMYK com o Decode que desfaz a inversão', async () => {
		const jpg = await lisa(30, 20).toColourspace('cmyk').jpeg().toBuffer();
		const { paginas } = await lerPdf((await imagensParaPdf([ent('cmyk.jpg', jpg)], A4)).bytes);
		const img = paginas[0].imagem;
		expect(nomePdf(img, 'ColorSpace')).toBe('/DeviceCMYK');
		expect(img.lookup(PDFName.of('Decode'), PDFArray).asArray().map((n) => (n as PDFNumber).asNumber())).toEqual([
			1, 0, 1, 0, 1, 0, 1, 0
		]);
	});

	it('CMYK sem o bloco Adobe: sem Decode (valores já vêm direto)', async () => {
		const jpg = u8(await lisa(30, 20).toColourspace('cmyk').jpeg().toBuffer());
		const app14 = posicaoDoMarcador(jpg, 0xee);
		const tam = (jpg[app14 + 2] << 8) | jpg[app14 + 3];
		const semAdobe = new Uint8Array([...jpg.subarray(0, app14), ...jpg.subarray(app14 + 2 + tam)]);
		const { paginas } = await lerPdf((await imagensParaPdf([ent('cmyk.jpg', semAdobe)], A4)).bytes);
		expect(nomePdf(paginas[0].imagem, 'ColorSpace')).toBe('/DeviceCMYK');
		expect(paginas[0].imagem.has(PDFName.of('Decode'))).toBe(false);
	});

	it('JPEG cinza: DeviceGray', async () => {
		const jpg = await lisa(30, 20).toColourspace('b-w').jpeg().toBuffer();
		const { paginas } = await lerPdf((await imagensParaPdf([ent('pb.jpg', jpg)], A4)).bytes);
		expect(nomePdf(paginas[0].imagem, 'ColorSpace')).toBe('/DeviceGray');
	});

	it('foto com perfil Display P3 (iPhone): ICCBased, e o perfil entra uma vez só', async () => {
		const a = await lisa(30, 20).jpeg().withIccProfile('p3').toBuffer();
		const b = await lisa(20, 30, { r: 10, g: 200, b: 30 }).jpeg().withIccProfile('p3').toBuffer();
		const c = await lisa(20, 30).png().withIccProfile('p3').toBuffer();
		const { doc, paginas } = await lerPdf((await imagensParaPdf([ent('a.jpg', a), ent('b.jpg', b), ent('c.png', c)], A4)).bytes);
		const refs = paginas.map((p) => {
			const cs = p.imagem.lookup(PDFName.of('ColorSpace'), PDFArray);
			expect(cs.get(0).toString()).toBe('/ICCBased');
			const perfil = streamCru(doc, cs.get(1));
			expect(num(perfil.dict, 'N')).toBe(3);
			expect(nomePdf(perfil.dict, 'Alternate')).toBe('/DeviceRGB');
			return cs.get(1).toString();
		});
		expect(new Set(refs).size).toBe(1);
	});

	it('avisa o andamento imagem por imagem', async () => {
		const img = await lisa(10, 10).jpeg().toBuffer();
		const chamadas: [number, number, string | undefined][] = [];
		await imagensParaPdf([ent('a.jpg', img), ent('b.jpg', img), ent('c.jpg', img)], A4, {
			onProgresso: (feito, total, etapa) => chamadas.push([feito, total, etapa])
		});
		expect(chamadas).toEqual([
			[0, 3, 'Adicionando "a.jpg"'],
			[1, 3, 'Adicionando "b.jpg"'],
			[2, 3, 'Adicionando "c.jpg"'],
			[3, 3, 'Gerando o PDF final']
		]);
	});

	describe('erros com mensagem pronta e o nome do arquivo', () => {
		async function erro(arquivos: ArquivoEntrada[]) {
			try {
				await imagensParaPdf(arquivos, A4);
			} catch (e) {
				return e as Error & { arquivo?: string };
			}
			throw new Error('devia ter dado erro');
		}

		it('lista vazia', async () => {
			const e = await erro([]);
			expect(e.name).toBe('ErroArqx');
			expect(e.message).toBe('Escolha pelo menos uma imagem.');
		});

		it('tipo conferido pelos bytes, não pela extensão', async () => {
			const webp = await lisa(10, 10).webp().toBuffer();
			const e = await erro([ent('foto.jpg', webp)]);
			expect(e.name).toBe('ErroArqx');
			expect(e.message).toBe('"foto.jpg" é WEBP. Aqui entra só JPG ou PNG.');
			expect(e.arquivo).toBe('foto.jpg');
			// E um JPEG com nome .png entra normal.
			const jpg = await lisa(10, 10).jpeg().toBuffer();
			const { paginas } = await lerPdf((await imagensParaPdf([ent('na-verdade-jpg.png', jpg)], A4)).bytes);
			expect(nomePdf(paginas[0].imagem, 'Filter')).toBe('/DCTDecode');
		});

		it('HEIC do iPhone: explica como mandar em JPG', async () => {
			const heic = new Uint8Array([0, 0, 0, 24, ...Buffer.from('ftypheic', 'latin1'), 0, 0, 0, 0]);
			const e = await erro([ent('IMG_0001.HEIC', heic)]);
			expect(e.message).toMatch(/"IMG_0001.HEIC" é foto HEIC/);
			expect(e.arquivo).toBe('IMG_0001.HEIC');
		});

		it('confere todos antes de começar: o HEIC lá no fim avisa logo', async () => {
			const jpg = await lisa(10, 10).jpeg().toBuffer();
			const heic = new Uint8Array([0, 0, 0, 24, ...Buffer.from('ftypheic', 'latin1'), 0, 0, 0, 0]);
			let chamou = false;
			await expect(
				imagensParaPdf([ent('a.jpg', jpg), ent('b.heic', heic)], A4, { onProgresso: () => (chamou = true) })
			).rejects.toThrow(/b.heic/);
			expect(chamou).toBe(false);
		});

		it('arquivo vazio e arquivo que não é imagem', async () => {
			expect((await erro([ent('vazio.jpg', new Uint8Array(0))])).message).toBe('"vazio.jpg" está vazio.');
			expect((await erro([ent('nota.txt', Buffer.from('olá'))])).message).toBe('"nota.txt" não é um arquivo JPG ou PNG.');
		});

		it('JPG e PNG estragados: "não consegui ler" com o nome', async () => {
			const jpg = u8(await lisa(30, 10).jpeg().toBuffer());
			const e1 = await erro([ent('cortado.jpg', jpg.subarray(0, 30))]);
			expect(e1.message).toBe('Não consegui ler "cortado.jpg". A imagem pode estar corrompida.');
			expect(e1.arquivo).toBe('cortado.jpg');
			const png = u8(await lisa(30, 10).png().toBuffer());
			const quebrado = png.slice();
			quebrado.fill(7, 60); // dados da imagem viram lixo
			const e2 = await erro([ent('quebrado.png', quebrado)]);
			expect(e2.name).toBe('ErroArqx');
			expect(e2.message).toMatch(/"quebrado.png"/);
		});
	});
});
