import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { unzlibSync, zlibSync } from 'fflate';
import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	PDFRawStream,
	PDFRef,
	StandardFonts,
	concatTransformationMatrix,
	decodePDFRawStream,
	drawObject,
	popGraphicsState,
	pushGraphicsState,
	type PDFFont,
	type PDFPage
} from 'pdf-lib';
import {
	EXTREMA,
	RECOMENDADA,
	codificarJpeg,
	comprimirPdf,
	desfazerPreditor,
	inflarComTeto,
	reduzirPixels,
	jpegSemExtras,
	lerJpeg,
	lerOperacoes,
	medirUsoDasImagens,
	montarPdfDeJpegs,
	tamanhoAlvo,
	type ImagemDecodificavel,
	type PaginaEmJpeg,
	type Rasterizador,
	type Recodificador
} from './comprimir';
import type { Progresso } from './tipos';

const PESADO = { timeout: 120_000 };
const nome = (s: string) => PDFName.of(s);

// ---- Peças de teste -----------------------------------------------------------------------------

/** O recodificador do navegador (canvas), feito com sharp: reduz a foto RGB e grava JPEG. */
const recodificadorSharp: Recodificador = async (img, alvo) => {
	const entrada =
		img.tipo === 'jpeg'
			? sharp(img.bytes)
			: sharp(img.pixels, { raw: { width: img.largura, height: img.altura, channels: img.canais } });
	const s = entrada.resize(alvo.largura, alvo.altura, { fit: 'fill' });
	return new Uint8Array(await s.jpeg({ quality: Math.round(alvo.qualidade * 100) }).toBuffer());
};

type JpegDoPdfjs = {
	width: number;
	height: number;
	numComponents: number;
	parse(d: Uint8Array): void;
	getData(o: object): Uint8Array;
};

/** Os valores gravados no JPEG, lidos como o leitor de PDF lê (pdf.js, sem aplicar o /Decode). */
async function valoresDoJpeg(jpeg: Uint8Array): Promise<{ w: number; h: number; canais: number; px: Uint8Array }> {
	// @ts-ignore -- o pdf.js não publica tipos para os decodificadores de imagem
	const { JpegImage } = (await import('pdfjs-dist/image_decoders/pdf.image_decoders.mjs')) as { JpegImage: new () => JpegDoPdfjs };
	const j = new JpegImage();
	j.parse(jpeg);
	const px = j.getData({ width: j.width, height: j.height, forceRGB: false, isSourcePDF: true });
	return { w: j.width, h: j.height, canais: j.numComponents, px: Uint8Array.from(px) };
}

/** Média de cada canal. */
function medias(px: Uint8Array, canais: number): number[] {
	const soma = new Array(canais).fill(0);
	for (let i = 0; i < px.length; i++) soma[i % canais] += px[i];
	return soma.map((s) => s / (px.length / canais));
}

/** Relação sinal/ruído de pico, em dB: acima de 30 a diferença não se vê. */
function psnr(a: Uint8Array, b: Uint8Array): number {
	let s = 0;
	for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2;
	return 10 * Math.log10((255 * 255) / (s / a.length));
}

/** Guarda o que o recodificador recebeu (para conferir o que foi e o que não foi mexido). */
function espiao(base: Recodificador = recodificadorSharp) {
	const chamadas: { imagem: ImagemDecodificavel; alvo: { largura: number; altura: number; qualidade: number } }[] = [];
	const recodificar: Recodificador = (imagem, alvo) => {
		chamadas.push({ imagem, alvo });
		return base(imagem, alvo);
	};
	return { chamadas, recodificar };
}

/** Sorteio repetível (o teste dá o mesmo resultado sempre). */
function sorteio(semente = 7) {
	return () => (semente = (semente * 16807) % 2147483647) / 2147483647;
}

/** Foto "de verdade": ruído suavizado, que comprime como foto e não como cor chapada. */
async function foto(w: number, h: number, { qualidade = 95, cinza = false } = {}): Promise<Uint8Array> {
	let s = sharp({
		create: { width: w, height: h, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 40 } }
	}).blur(1.2);
	if (cinza) s = s.toColourspace('b-w');
	return new Uint8Array(await s.jpeg({ quality: qualidade }).toBuffer());
}

/** Pixels crus (cinza, RGB ou CMYK), com textura de foto: degradê mais ruído. */
function pixels(w: number, h: number, canais: number, cor?: number[], ruido = 60): Uint8Array {
	const r = sorteio(w + h);
	const px = new Uint8Array(w * h * canais);
	for (let i = 0; i < w * h; i++) {
		for (let c = 0; c < canais; c++) {
			const base = cor ? cor[c] : (((i % w) + c * 40) * 255) / (w + 120);
			px[i * canais + c] = Math.max(0, Math.min(255, base + (r() - 0.5) * ruido));
		}
	}
	return px;
}

/** JPEG CMYK como o Photoshop grava (invertido, com marcador Adobe): sai assim do sharp. */
async function jpegCmyk(w: number, h: number, cor: [number, number, number]): Promise<Uint8Array> {
	const s = sharp(pixels(w, h, 3, cor), { raw: { width: w, height: h, channels: 3 } }).toColourspace('cmyk');
	return new Uint8Array(await s.jpeg({ quality: 95 }).toBuffer());
}

async function novoDoc(): Promise<{ doc: PDFDocument; fonte: PDFFont }> {
	const doc = await PDFDocument.create();
	return { doc, fonte: await doc.embedFont(StandardFonts.Helvetica) };
}

/** Imagem com o dicionário montado à mão (para escolher filtro, cor, Decode, máscara…). */
function imagem(doc: PDFDocument, conteudo: Uint8Array, dict: Record<string, unknown>): PDFRef {
	return doc.context.register(
		doc.context.stream(conteudo, { Type: 'XObject', Subtype: 'Image', ...(dict as Record<string, never>) })
	);
}

/** Desenha a imagem (ou formulário) no retângulo dado, em pontos. */
function desenhar(pagina: PDFPage, ref: PDFRef, x: number, y: number, w: number, h: number) {
	const n = pagina.node.newXObject('Im', ref);
	pagina.pushOperators(pushGraphicsState(), concatTransformationMatrix(w, 0, 0, h, x, y), drawObject(n), popGraphicsState());
}

/** O texto de todas as páginas, extraído pelo pdf.js (como o leitor faz ao selecionar). */
async function textoDoPdf(bytes: Uint8Array): Promise<string> {
	const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
	const tarefa = pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 });
	const pdf = await tarefa.promise;
	try {
		let texto = '';
		for (let i = 1; i <= pdf.numPages; i++) {
			const conteudo = await (await pdf.getPage(i)).getTextContent();
			texto += conteudo.items.map((it) => ('str' in it ? it.str : '')).join('') + '\n';
		}
		return texto;
	} finally {
		await tarefa.destroy();
	}
}

type ImagemNoPdf = { ref: PDFRef; dict: PDFDict; largura: number; altura: number; filtro: string; cor: string; bytes: Uint8Array };

async function imagensDe(bytes: Uint8Array): Promise<ImagemNoPdf[]> {
	const doc = await PDFDocument.load(bytes);
	const lista: ImagemNoPdf[] = [];
	for (const [ref, o] of doc.context.enumerateIndirectObjects()) {
		if (!(o instanceof PDFRawStream) || o.dict.get(nome('Subtype')) !== nome('Image')) continue;
		const n = (k: string) => (o.dict.lookup(nome(k)) as PDFNumber).asNumber();
		lista.push({
			ref,
			dict: o.dict,
			largura: n('Width'),
			altura: n('Height'),
			filtro: String(o.dict.get(nome('Filter'))),
			cor: String(o.dict.lookup(nome('ColorSpace'))),
			bytes: o.contents
		});
	}
	return lista;
}

async function tamanhosDasPaginas(bytes: Uint8Array) {
	return (await PDFDocument.load(bytes)).getPages().map((p) => p.getSize());
}

// ---- Peças puras --------------------------------------------------------------------------------

describe('lerJpeg', () => {
	it('lê tamanho, canais e precisão do cabeçalho', async () => {
		expect(lerJpeg(await foto(120, 80))).toMatchObject({ largura: 120, altura: 80, componentes: 3, precisao: 8, sof: 0xc0 });
		expect(lerJpeg(await foto(50, 60, { cinza: true }))).toMatchObject({ largura: 50, altura: 60, componentes: 1 });
		expect(lerJpeg(await jpegCmyk(40, 30, [200, 30, 30]))).toMatchObject({ largura: 40, altura: 30, componentes: 4, adobe: true });
		expect(lerJpeg(await foto(40, 30))?.adobe).toBe(false);
		const progressivo = new Uint8Array(await sharp(await foto(64, 64)).jpeg({ progressive: true }).toBuffer());
		expect(lerJpeg(progressivo)?.sof).toBe(0xc2);
	});

	it('não é JPEG: null', () => {
		expect(lerJpeg(new TextEncoder().encode('%PDF-1.7'))).toBeNull();
		expect(lerJpeg(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
	});
});

describe('jpegSemExtras', () => {
	it('tira o EXIF (a orientação giraria a foto no navegador) e continua abrindo igual', async () => {
		const original = new Uint8Array(
			await sharp(await foto(80, 40)).withMetadata({ orientation: 6 }).jpeg().toBuffer()
		);
		expect((await sharp(original).metadata()).orientation).toBe(6);
		const limpo = jpegSemExtras(original);
		const meta = await sharp(limpo).metadata();
		expect(meta.orientation).toBeUndefined();
		expect([meta.width, meta.height]).toEqual([80, 40]);
		expect(limpo.length).toBeLessThan(original.length);
	});
});

describe('desfazerPreditor', () => {
	it('PNG (10 a 15): devolve os pixels exatos, com os cinco filtros de linha', async () => {
		const w = 97, h = 61;
		const crus = pixels(w, h, 3);
		const png = new Uint8Array(
			await sharp(crus, { raw: { width: w, height: h, channels: 3 } }).png({ adaptiveFiltering: true }).toBuffer()
		);
		const dados = unzlibSync(idat(png));
		const tipos = new Set(Array.from({ length: h }, (_, y) => dados[y * (w * 3 + 1)]));
		expect(tipos.size).toBeGreaterThan(1); // o sharp variou o filtro entre as linhas
		expect(desfazerPreditor(dados, 15, 3, w)).toEqual(crus);
	});

	it('TIFF (2): cada amostra soma a do pixel anterior', () => {
		const codificado = Uint8Array.from([10, 20, 30, 5, 5, 5, 250, 10, 0]);
		expect(desfazerPreditor(codificado, 2, 3, 3)).toEqual(Uint8Array.from([10, 20, 30, 15, 25, 35, 9, 35, 35]));
	});

	it('filtro de linha desconhecido: null', () => {
		expect(desfazerPreditor(Uint8Array.from([7, 1, 2, 3]), 15, 3, 1)).toBeNull();
	});
});

/** Os dados comprimidos de um PNG (os IDAT juntos). */
function idat(png: Uint8Array): Uint8Array {
	const partes: Uint8Array[] = [];
	for (let i = 8; i < png.length; ) {
		const tamanho = ((png[i] << 24) | (png[i + 1] << 16) | (png[i + 2] << 8) | png[i + 3]) >>> 0;
		if (String.fromCharCode(...png.subarray(i + 4, i + 8)) === 'IDAT') partes.push(png.subarray(i + 8, i + 8 + tamanho));
		i += 12 + tamanho;
	}
	const saida = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
	let k = 0;
	for (const p of partes) saida.set(p, (k += p.length) - p.length);
	return saida;
}

describe('reduzirPixels', () => {
	it('cada pixel novo é a média exata da área que ele cobre', () => {
		// 4 × 2 → 2 × 1: média de blocos 2 × 2.
		expect([...reduzirPixels(Uint8Array.from([10, 20, 30, 40, 50, 60, 70, 80]), 4, 2, 1, 2, 1)]).toEqual([35, 55]);
		// 3 → 2 (passo 1,5): o pixel do meio vale metade para cada lado.
		expect([...reduzirPixels(Uint8Array.from([0, 90, 180]), 3, 1, 1, 2, 1)]).toEqual([30, 150]);
	});

	it('canais separados (CMYK), cor chapada continua igual, e sem mudar de tamanho devolve o mesmo', () => {
		const w = 37, h = 23;
		const px = new Uint8Array(w * h * 4);
		for (let i = 0; i < px.length; i += 4) px.set([10, 200, 0, 255], i);
		const r = reduzirPixels(px, w, h, 4, 10, 7);
		expect(r.length).toBe(10 * 7 * 4);
		for (let i = 0; i < r.length; i += 4) expect([...r.subarray(i, i + 4)]).toEqual([10, 200, 0, 255]);
		expect(reduzirPixels(px, w, h, 4, w, h)).toBe(px);
	});

	it('a média da imagem toda se mantém', () => {
		const w = 301, h = 199;
		const px = pixels(w, h, 3);
		const r = reduzirPixels(px, w, h, 3, 97, 64);
		medias(r, 3).forEach((m, c) => expect(m).toBeCloseTo(medias(px, 3)[c], 0));
	});
});

describe('codificarJpeg', () => {
	it('cinza: JPEG padrão que o libjpeg (sharp) e o pdf.js abrem, fiel ao original', async () => {
		const w = 157, h = 93; // fora do múltiplo de 8: testa a borda
		const px = pixels(w, h, 1, undefined, 16);
		const jpeg = codificarJpeg(px, w, h, 1, 0.9);
		expect(lerJpeg(jpeg)).toMatchObject({ largura: w, altura: h, componentes: 1, precisao: 8, sof: 0xc0 });
		const { data, info } = await sharp(jpeg).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
		expect([info.width, info.height, info.channels]).toEqual([w, h, 1]);
		expect(psnr(new Uint8Array(data), px)).toBeGreaterThan(35);
		expect(psnr((await valoresDoJpeg(jpeg)).px, px)).toBeGreaterThan(35);
	});

	it('CMYK: 4 canais com o marcador Adobe, os valores voltam como entraram', async () => {
		const w = 120, h = 75;
		const px = pixels(w, h, 4, undefined, 16);
		const jpeg = codificarJpeg(px, w, h, 4, 0.9);
		expect(lerJpeg(jpeg)?.componentes).toBe(4);
		expect(new TextDecoder('latin1').decode(jpeg.subarray(0, 40))).toContain('Adobe');
		const meta = await sharp(jpeg).metadata(); // o libjpeg abre sem reclamar
		expect([meta.width, meta.height, meta.channels, meta.space]).toEqual([w, h, 4, 'cmyk']);
		const lido = await valoresDoJpeg(jpeg);
		expect(lido.canais).toBe(4);
		expect(psnr(lido.px, px)).toBeGreaterThan(35);
	});

	it('qualidade menor, arquivo menor; e a 0,72 ainda fiel', () => {
		const w = 256, h = 256;
		const px = pixels(w, h, 1, undefined, 40);
		const alta = codificarJpeg(px, w, h, 1, 0.95);
		const media = codificarJpeg(px, w, h, 1, 0.72);
		expect(media.length).toBeLessThan(alta.length * 0.75);
	});

	it('xadrez preto e branco em qualidade máxima (o pior caso da DCT) não estraga o arquivo', async () => {
		const w = 64, h = 64;
		const px = new Uint8Array(w * h);
		for (let i = 0; i < px.length; i++) px[i] = ((i % w) + Math.floor(i / w)) % 2 ? 255 : 0;
		const jpeg = codificarJpeg(px, w, h, 1, 1);
		const { data } = await sharp(jpeg).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
		expect(psnr(new Uint8Array(data), px)).toBeGreaterThan(30);
		expect(psnr((await valoresDoJpeg(jpeg)).px, px)).toBeGreaterThan(30);
	});
});

describe('tamanhoAlvo', () => {
	it('sem saber onde aparece: só o teto do lado maior', () => {
		expect(tamanhoAlvo(3000, 2000)).toEqual({ largura: 2400, altura: 1600 });
		expect(tamanhoAlvo(1000, 800)).toEqual({ largura: 1000, altura: 800 });
	});

	it('foto que aparece pequena desce para 200 DPI no tamanho dela', () => {
		// 2 polegadas de largura (144 pt) a 200 DPI = 400 px.
		expect(tamanhoAlvo(3000, 2000, { x: 144, y: 96 })).toEqual({ largura: 400, altura: 267 });
	});

	it('perto do alvo (até 250 DPI) não mexe no tamanho', () => {
		expect(tamanhoAlvo(1000, 500, { x: 300, y: 150 })).toEqual({ largura: 1000, altura: 500 }); // 240 DPI
		expect(tamanhoAlvo(1000, 500, { x: 280, y: 140 }).largura).toBeLessThan(1000); // 257 DPI
	});

	it('nunca desce de 300 px no lado maior por causa da conta', () => {
		expect(tamanhoAlvo(3000, 1500, { x: 5, y: 2.5 })).toEqual({ largura: 300, altura: 150 });
	});

	it('vale a direção que pede mais (foto esticada numa direção só)', () => {
		// 1000 x 1000 desenhada em 72 x 360 pt: na altura pede 1000 px, então fica.
		expect(tamanhoAlvo(1000, 1000, { x: 72, y: 360 })).toEqual({ largura: 1000, altura: 1000 });
	});

	it('ajustes da recomendada', () => {
		expect(RECOMENDADA).toMatchObject({ dpi: 200, ladoMaximo: 2400, qualidade: 0.72, ganhoMinimo: 0.1 });
		expect(EXTREMA).toMatchObject({ dpi: 110, qualidade: 0.6 });
	});
});

describe('lerOperacoes', () => {
	const ler = (s: string | Uint8Array) => {
		const ops: [string, unknown[]][] = [];
		lerOperacoes(typeof s === 'string' ? new TextEncoder().encode(s) : s, (op, args) => ops.push([op, [...args]]));
		return ops;
	};

	it('números, nomes e o que precisa ser pulado', () => {
		const ops = ler(
			'q 1 0 0 1 -5.5 .25 cm % comentário com Do\n' +
				'BT /F1 12 Tf (texto (com) \\) Do ) Tj <48 65> Tj [(a) 120 (b)] TJ ET\n' +
				'/OC << /Nome (x) /Sub << /A [1 2] >> >> BDC /Im0 Do EMC Q'
		);
		expect(ops.map(([op]) => op)).toEqual(['q', 'cm', 'BT', 'Tf', 'Tj', 'Tj', 'TJ', 'ET', 'BDC', 'Do', 'EMC', 'Q']);
		expect(ops[1][1]).toEqual([1, 0, 0, 1, -5.5, 0.25]);
		expect(ops[3][1]).toEqual(['F1', 12]);
		expect(ops[8][1]).toEqual(['OC', null]);
		expect(ops[9][1]).toEqual(['Im0']);
	});

	it('imagem embutida: pula os dados binários, mesmo com "EI" e "Do" dentro deles', () => {
		const antes = new TextEncoder().encode('q BI /W 4 /H 1 /BPC 8 /CS /G /F [/AHx] ID ');
		const dados = Uint8Array.from([0x00, 0x45, 0x49, 0x0a, 0x44, 0x6f, 0xff, 0x01]); // \0 E I \n D o …
		const depois = new TextEncoder().encode('\nEI Q /Im1 Do');
		const ops = ler(new Uint8Array([...antes, ...dados, ...depois]));
		expect(ops.map(([op]) => op)).toEqual(['q', 'Q', 'Do']);
		expect(ops[2][1]).toEqual(['Im1']);
	});
});

// ---- Tamanho em que cada imagem aparece ---------------------------------------------------------

describe('medirUsoDasImagens', () => {
	it('mede pela matriz, entrando em formulário (com a /Matrix dele), e fica com o maior', async () => {
		const { doc } = await novoDoc();
		const ref = imagem(doc, await foto(100, 50), { Width: 100, Height: 50, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		const p1 = doc.addPage([600, 800]);
		desenhar(p1, ref, 10, 10, 100, 50);
		// Formulário: desenha a foto em 50 × 25, tem /Matrix 2× e é chamado com cm 3×: 300 × 150.
		const form = doc.context.register(
			doc.context.formXObject(
				[pushGraphicsState(), concatTransformationMatrix(50, 0, 0, 25, 0, 0), drawObject('Foto'), popGraphicsState()],
				{ BBox: [0, 0, 100, 100], Matrix: [2, 0, 0, 2, 0, 0], Resources: { XObject: { Foto: ref } } }
			)
		);
		const p2 = doc.addPage([600, 800]);
		const n = p2.node.newXObject('Fm', form);
		p2.pushOperators(pushGraphicsState(), concatTransformationMatrix(3, 0, 0, 3, 0, 0), drawObject(n), popGraphicsState());

		const recarregado = await PDFDocument.load(await doc.save());
		const usos = medirUsoDasImagens(recarregado);
		const uso = usos.tamanhos.get(ref)!;
		expect(uso.x).toBeCloseTo(300);
		expect(uso.y).toBeCloseTo(150);
		expect(usos.incertas.has(ref)).toBe(false);
	});

	it('foto girada: mede ao longo dos lados dela', async () => {
		const { doc } = await novoDoc();
		const ref = imagem(doc, await foto(100, 50), { Width: 100, Height: 50, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		const p = doc.addPage([600, 800]);
		const n = p.node.newXObject('Im', ref);
		// 90°: largura de 200 pt vira vertical, altura de 80 pt vira horizontal.
		p.pushOperators(pushGraphicsState(), concatTransformationMatrix(0, 200, -80, 0, 300, 100), drawObject(n), popGraphicsState());
		const uso = medirUsoDasImagens(await PDFDocument.load(await doc.save())).tamanhos.get(ref)!;
		expect(uso.x).toBeCloseTo(200);
		expect(uso.y).toBeCloseTo(80);
	});

	it('aparência de anotação: escala da /BBox para o /Rect', async () => {
		const { doc } = await novoDoc();
		const ref = imagem(doc, await foto(100, 50), { Width: 100, Height: 50, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		const ap = doc.context.register(
			doc.context.formXObject(
				[pushGraphicsState(), concatTransformationMatrix(10, 0, 0, 5, 0, 0), drawObject('Foto'), popGraphicsState()],
				{ BBox: [0, 0, 10, 5], Resources: { XObject: { Foto: ref } } }
			)
		);
		const p = doc.addPage([600, 800]);
		const anotacao = doc.context.register(
			doc.context.obj({ Type: 'Annot', Subtype: 'Stamp', Rect: [100, 100, 500, 300], AP: { N: ap } })
		);
		p.node.set(nome('Annots'), doc.context.obj([anotacao]));
		const uso = medirUsoDasImagens(await PDFDocument.load(await doc.save())).tamanhos.get(ref)!;
		// A BBox de 10 × 5 encaixa em 400 × 200: escala 40.
		expect(uso.x).toBeCloseTo(400);
		expect(uso.y).toBeCloseTo(200);
	});

	it('máscara suave de ExtGState: a imagem fica incerta (vale só o teto)', async () => {
		const { doc } = await novoDoc();
		const ref = imagem(doc, await foto(100, 50), { Width: 100, Height: 50, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		const grupo = doc.context.register(
			doc.context.formXObject([drawObject('Foto')], { BBox: [0, 0, 1, 1], Resources: { XObject: { Foto: ref } } })
		);
		const p = doc.addPage([600, 800]);
		desenhar(p, ref, 0, 0, 10, 5);
		p.node.Resources()!.set(nome('ExtGState'), doc.context.obj({ GS0: { SMask: { S: 'Luminosity', G: grupo } } }));
		const usos = medirUsoDasImagens(await PDFDocument.load(await doc.save()));
		expect(usos.incertas.has(ref)).toBe(true);
	});
});

// ---- Recomendada --------------------------------------------------------------------------------

describe('comprimirPdf: recomendada', () => {
	it('foto grande de página inteira: fica menor, a foto diminui e o texto continua texto', PESADO, async () => {
		const { doc, fonte } = await novoDoc();
		const jpeg = await foto(3000, 3000);
		const p = doc.addPage([595, 842]);
		p.drawImage(await doc.embedJpg(jpeg), { x: 0, y: 0, width: 595, height: 842 });
		p.drawText('Oferta da semana R$ 9,99', { x: 40, y: 40, size: 18, font: fonte });
		const bytes = await doc.save();

		const r = await comprimirPdf({ nome: 'Tabloide Dezembro.pdf', bytes }, 'recomendada', { recodificador: recodificadorSharp });
		expect(r.semGanho).toBe(false);
		expect(r.textoPreservado).toBe(true);
		expect(r.final).toBe(r.bytes.length);
		expect(r.original).toBe(bytes.length);
		expect(r.final).toBeLessThan(r.original * 0.6);
		expect(r.nome).toBe('Tabloide Dezembro-comprimido.pdf');
		expect(r.tipo).toBe('application/pdf');

		const [img] = await imagensDe(r.bytes);
		// Aparece em 595 × 842 pt: a 200 DPI pede 2339 px na altura.
		expect(img.altura).toBeLessThan(3000);
		expect(img.altura).toBeGreaterThanOrEqual(2300);
		expect(img.filtro).toBe('/DCTDecode');
		expect(lerJpeg(img.bytes)).toMatchObject({ largura: img.largura, altura: img.altura, componentes: 3 });
		expect(await tamanhosDasPaginas(r.bytes)).toEqual([{ width: 595, height: 842 }]);
		expect(await textoDoPdf(r.bytes)).toContain('Oferta da semana R$ 9,99');
	});

	it('foto que aparece pequena (tabloide): desce para 200 DPI no tamanho dela', PESADO, async () => {
		const { doc } = await novoDoc();
		const ref = imagem(doc, await foto(3000, 2000), { Width: 3000, Height: 2000, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		desenhar(doc.addPage([595, 842]), ref, 50, 50, 144, 96); // 2 × 1⅓ polegadas
		const r = await comprimirPdf({ nome: 'p.pdf', bytes: await doc.save() }, 'recomendada', { recodificador: recodificadorSharp });
		const [img] = await imagensDe(r.bytes);
		expect([img.largura, img.altura]).toEqual([400, 267]);
		expect(r.final).toBeLessThan(r.original * 0.1);
	});

	it('bomba de Flate (imagem e conteúdo de página): para no teto, sem abrir tudo, e o PDF sai inteiro', PESADO, async () => {
		const { doc } = await novoDoc();
		// 200 MB de zeros comprimidos viram uns 200 KB. A imagem diz ter 1000 × 1000 RGB (3 MB).
		const bomba = zlibSync(new Uint8Array(200 * 1024 * 1024), { level: 9 });
		expect(bomba.length).toBeLessThan(400_000);
		const ref = imagem(doc, bomba, { Width: 1000, Height: 1000, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'FlateDecode' });
		const pagina = doc.addPage([595, 842]);
		desenhar(pagina, ref, 0, 0, 100, 100);
		// O conteúdo da página também: os operadores de verdade e 200 MB de espaços depois.
		const operadores = new TextEncoder().encode('q 100 0 0 100 0 0 cm /Im0 Do Q\n');
		const conteudo = new Uint8Array(operadores.length + 200 * 1024 * 1024).fill(0x20);
		conteudo.set(operadores);
		const stream = doc.context.flateStream(conteudo);
		pagina.node.set(PDFName.of('Contents'), doc.context.register(stream));
		const bytes = await doc.save();
		const { chamadas, recodificar } = espiao();
		const r = await comprimirPdf({ nome: 'bomba.pdf', bytes }, 'recomendada', { recodificador: recodificar });
		// A imagem não fecha com o tamanho declarado: fica como está, sem ir ao recodificador.
		expect(chamadas).toHaveLength(0);
		expect(r.bytes.length).toBeGreaterThan(0);
	});

	it('inflarComTeto: abre aos pedaços, para no teto e aproveita o que abriu de um stream cortado', PESADO, () => {
		const dados = pixels(300, 200, 3);
		expect(inflarComTeto(zlibSync(dados), dados.length)).toEqual(dados);
		// Sem o cabeçalho zlib (há PDF assim).
		expect(inflarComTeto(zlibSync(dados).subarray(2), dados.length)).toEqual(dados);
		// Bomba: 50 MB de zeros param logo depois de 1 MB, sem abrir o resto.
		const bomba = zlibSync(new Uint8Array(50 * 1024 * 1024), { level: 9 });
		const t0 = performance.now();
		expect(() => inflarComTeto(bomba, 1024 * 1024)).toThrow();
		expect(performance.now() - t0).toBeLessThan(500);
		// Cortado no fim: devolve o começo, como os leitores de PDF fazem.
		const grande = pixels(1000, 1000, 3);
		const z = zlibSync(grande);
		const cortado = z.subarray(0, Math.floor(z.length * 0.8));
		const parcial = inflarComTeto(cortado, grande.length);
		expect(parcial && parcial.length).toBeGreaterThan(0);
		expect(parcial!.length).toBeLessThan(grande.length);
		expect(parcial).toEqual(grande.subarray(0, parcial!.length));
		// O que não é Flate: null.
		expect(inflarComTeto(new TextEncoder().encode('não é flate'), 1000)).toBeNull();
	});

	it('Flate RGB com preditor PNG: vira JPEG e a /SMask continua a mesma', PESADO, async () => {
		const { doc } = await novoDoc();
		const w = 1600, h = 1200;
		const png = new Uint8Array(
			await sharp(pixels(w, h, 3), { raw: { width: w, height: h, channels: 3 } }).png({ adaptiveFiltering: true }).toBuffer()
		);
		const alfa = new Uint8Array(w * h);
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) alfa[y * w + x] = Math.hypot(x - w / 2, y - h / 2) < 500 ? 255 : 0;
		const mascara = imagem(doc, zlibSync(alfa), { Width: w, Height: h, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Filter: 'FlateDecode' });
		const ref = imagem(doc, idat(png), {
			Width: w,
			Height: h,
			ColorSpace: 'DeviceRGB',
			BitsPerComponent: 8,
			Filter: 'FlateDecode',
			DecodeParms: { Predictor: 15, Colors: 3, BitsPerComponent: 8, Columns: w },
			SMask: mascara
		});
		desenhar(doc.addPage([842, 595]), ref, 0, 0, 300, 225); // 200 DPI pede 833 × 625
		const bytes = await doc.save();
		const mascaraAntes = (await imagensDe(bytes)).find((i) => i.ref === mascara)!.bytes;

		const { chamadas, recodificar } = espiao();
		const r = await comprimirPdf({ nome: 'arte.pdf', bytes }, 'recomendada', { recodificador: recodificar });
		// Só a foto foi para o recodificador, já decodificada; a máscara não.
		expect(chamadas).toHaveLength(1);
		expect(chamadas[0].imagem).toMatchObject({ tipo: 'pixels', largura: w, altura: h, canais: 3 });
		expect(chamadas[0].alvo).toMatchObject({ largura: 833, altura: 625 });

		const imgs = await imagensDe(r.bytes);
		const fotoNova = imgs.find((i) => i.ref === ref)!;
		expect(fotoNova.filtro).toBe('/DCTDecode');
		expect(fotoNova.cor).toBe('/DeviceRGB');
		expect(fotoNova.dict.has(nome('DecodeParms'))).toBe(false);
		expect(fotoNova.dict.get(nome('SMask'))).toBe(mascara);
		const mascaraDepois = imgs.find((i) => i.ref === mascara)!;
		expect(mascaraDepois.filtro).toBe('/FlateDecode');
		expect(mascaraDepois.bytes).toEqual(mascaraAntes);
		expect(r.final).toBeLessThan(r.original / 2);
	});

	it('JPEG CMYK: continua CMYK, com os mesmos valores e o mesmo /Decode (a cor não muda em leitor nenhum)', PESADO, async () => {
		const { doc } = await novoDoc();
		const jpeg = await jpegCmyk(1200, 1200, [210, 30, 30]); // vermelho, gravado invertido (Photoshop)
		// Como o Photoshop exporta: /Decode invertido e /DecodeParms com ColorTransform (que o
		// marcador Adobe do JPEG torna sem efeito).
		const comDecode = imagem(doc, jpeg, {
			Width: 1200, Height: 1200, ColorSpace: 'DeviceCMYK', BitsPerComponent: 8, Filter: 'DCTDecode', Decode: [1, 0, 1, 0, 1, 0, 1, 0],
			DecodeParms: { ColorTransform: 1, Colors: 4, Columns: 1200 }
		});
		const semDecode = imagem(doc, jpeg, { Width: 1200, Height: 1200, ColorSpace: 'DeviceCMYK', BitsPerComponent: 8, Filter: 'DCTDecode' });
		const p = doc.addPage([595, 842]);
		desenhar(p, comDecode, 0, 0, 100, 100);
		desenhar(p, semDecode, 200, 0, 100, 100);
		const { chamadas, recodificar } = espiao();
		const r = await comprimirPdf({ nome: 'cmyk.pdf', bytes: await doc.save() }, 'recomendada', { recodificador: recodificar });
		expect(chamadas).toHaveLength(0); // CMYK não passa pelo canvas

		const antes = medias((await valoresDoJpeg(jpeg)).px, 4);
		const imgs = await imagensDe(r.bytes);
		for (const ref of [comDecode, semDecode]) {
			const img = imgs.find((i) => i.ref === ref)!;
			expect(img.cor).toBe('/DeviceCMYK');
			expect(img.filtro).toBe('/DCTDecode');
			expect([img.largura, img.altura]).toEqual([300, 300]); // 100 pt a 200 DPI = 278, e o piso é 300
			const depois = await valoresDoJpeg(img.bytes);
			expect([depois.w, depois.h, depois.canais]).toEqual([300, 300, 4]);
			medias(depois.px, 4).forEach((m, c) => expect(Math.abs(m - antes[c])).toBeLessThan(2));
		}
		expect(String(imgs.find((i) => i.ref === comDecode)!.dict.lookup(nome('Decode')))).toBe('[ 1 0 1 0 1 0 1 0 ]');
		expect(imgs.find((i) => i.ref === semDecode)!.dict.has(nome('Decode'))).toBe(false);
		expect(imgs.find((i) => i.ref === comDecode)!.dict.has(nome('DecodeParms'))).toBe(false);
	});

	it('Flate CMYK com perfil ICC (o que o Illustrator grava): vira JPEG CMYK com o mesmo perfil', PESADO, async () => {
		const { doc } = await novoDoc();
		const icc = doc.context.register(doc.context.stream(new Uint8Array(300), { N: 4 }));
		const w = 1000, h = 800;
		const crus = pixels(w, h, 4, undefined, 20);
		const ref = imagem(doc, zlibSync(crus), {
			Width: w, Height: h, ColorSpace: [nome('ICCBased'), icc], BitsPerComponent: 8, Filter: 'FlateDecode'
		});
		desenhar(doc.addPage([595, 842]), ref, 0, 0, 500, 400); // 144 DPI: só troca o formato
		const r = await comprimirPdf({ nome: 'arte.pdf', bytes: await doc.save() }, 'recomendada', { recodificador: recodificadorSharp });
		const img = (await imagensDe(r.bytes)).find((i) => i.ref === ref)!;
		expect(img.filtro).toBe('/DCTDecode');
		expect((img.dict.lookup(nome('ColorSpace')) as PDFArray).get(1)).toBe(icc);
		const depois = await valoresDoJpeg(img.bytes);
		expect([depois.w, depois.h, depois.canais]).toEqual([w, h, 4]);
		expect(psnr(depois.px, crus)).toBeGreaterThan(30);
		expect(r.final).toBeLessThan(r.original / 2);
	});

	it('cinza: continua cinza, com o mesmo /ColorSpace (inclusive ICC) e o mesmo /Decode', PESADO, async () => {
		const { doc } = await novoDoc();
		const icc = doc.context.register(doc.context.stream(new Uint8Array(200), { N: 1 }));
		const jpeg = await foto(1500, 1500, { cinza: true });
		const dict = { Width: 1500, Height: 1500, BitsPerComponent: 8, Filter: 'DCTDecode' };
		const device = imagem(doc, jpeg, { ...dict, ColorSpace: 'DeviceGray' });
		const comIcc = imagem(doc, jpeg, { ...dict, ColorSpace: [nome('ICCBased'), icc] });
		const invertida = imagem(doc, jpeg, { ...dict, ColorSpace: 'DeviceGray', Decode: [1, 0] }); // negativo
		const w = 900, h = 700;
		const crus = pixels(w, h, 1);
		const png = new Uint8Array(
			await sharp(crus, { raw: { width: w, height: h, channels: 1 } }).toColourspace('b-w').png({ adaptiveFiltering: true }).toBuffer()
		);
		const flate = imagem(doc, idat(png), {
			Width: w, Height: h, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Filter: 'FlateDecode',
			DecodeParms: { Predictor: 15, Colors: 1, BitsPerComponent: 8, Columns: w }
		});
		const p = doc.addPage([595, 842]);
		for (const [i, ref] of [device, comIcc, invertida, flate].entries()) desenhar(p, ref, i * 140, 0, 130, 130);

		const { chamadas, recodificar } = espiao();
		const r = await comprimirPdf({ nome: 'cinza.pdf', bytes: await doc.save() }, 'recomendada', { recodificador: recodificar });
		expect(chamadas).toHaveLength(0); // cinza não passa pelo canvas (que só grava colorido)
		const imgs = await imagensDe(r.bytes);
		const antes = medias((await valoresDoJpeg(jpeg)).px, 1)[0];
		for (const ref of [device, comIcc, invertida]) {
			const img = imgs.find((i) => i.ref === ref)!;
			expect(img.largura).toBe(361); // 130 pt a 200 DPI
			const depois = await valoresDoJpeg(img.bytes);
			expect(depois.canais).toBe(1);
			expect(Math.abs(medias(depois.px, 1)[0] - antes)).toBeLessThan(2);
		}
		expect(imgs.find((i) => i.ref === device)!.cor).toBe('/DeviceGray');
		expect((imgs.find((i) => i.ref === comIcc)!.dict.lookup(nome('ColorSpace')) as PDFArray).get(1)).toBe(icc);
		expect(String(imgs.find((i) => i.ref === invertida)!.dict.lookup(nome('Decode')))).toBe('[ 1 0 ]');
		const imgFlate = imgs.find((i) => i.ref === flate)!;
		expect(imgFlate.filtro).toBe('/DCTDecode');
		expect(imgFlate.dict.has(nome('DecodeParms'))).toBe(false);
		expect(lerJpeg(imgFlate.bytes)?.componentes).toBe(1);
	});

	it('o que não dá para refazer com segurança fica intacto', PESADO, async () => {
		const { doc, fonte } = await novoDoc();
		const r = sorteio(3);
		const aleatorio = (n: number) => Uint8Array.from({ length: n }, () => Math.floor(r() * 256));
		const paleta = PDFHexString.of('00'.repeat(256 * 3));
		const indexada = imagem(doc, zlibSync(aleatorio(200 * 200)), {
			Width: 200, Height: 200, ColorSpace: [nome('Indexed'), nome('DeviceRGB'), 255, paleta], BitsPerComponent: 8, Filter: 'FlateDecode'
		});
		const bits16 = imagem(doc, zlibSync(aleatorio(64 * 64 * 6)), {
			Width: 64, Height: 64, ColorSpace: 'DeviceRGB', BitsPerComponent: 16, Filter: 'FlateDecode'
		});
		const estencil = imagem(doc, zlibSync(aleatorio((400 * 400) / 8)), {
			Width: 400, Height: 400, ImageMask: true, BitsPerComponent: 1, Filter: 'FlateDecode'
		});
		const decodeEstranho = imagem(doc, await foto(800, 800, { cinza: true }), {
			Width: 800, Height: 800, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Filter: 'DCTDecode', Decode: [1, 0, 1, 0]
		});
		const lab = imagem(doc, await foto(800, 800), {
			Width: 800, Height: 800, ColorSpace: [nome('Lab'), doc.context.obj({ WhitePoint: [0.95, 1, 1.09] })], BitsPerComponent: 8, Filter: 'DCTDecode'
		});
		// RGB sem marcador Adobe com ColorTransform 0: o canvas leria em YCbCr do mesmo jeito.
		const semTransformacao = imagem(doc, await foto(800, 800), {
			Width: 800, Height: 800, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode', DecodeParms: { ColorTransform: 0 }
		});
		const intactas = [indexada, bits16, estencil, decodeEstranho, lab, semTransformacao];
		const p = doc.addPage([595, 842]);
		for (const [i, ref] of intactas.entries()) desenhar(p, ref, 10 + i * 90, 10, 50, 50);
		p.drawText('Contrato', { x: 40, y: 700, size: 12, font: fonte });
		const bytes = await doc.save();
		const antes = await imagensDe(bytes);

		const { chamadas, recodificar } = espiao();
		const res = await comprimirPdf({ nome: 'x.pdf', bytes }, 'recomendada', { recodificador: recodificar });
		expect(chamadas).toHaveLength(0);
		const depois = await imagensDe(res.bytes);
		for (const ref of intactas) {
			expect(depois.find((i) => i.ref === ref)!.bytes).toEqual(antes.find((i) => i.ref === ref)!.bytes);
		}
	});

	it('foto que não fica 10% menor continua a original (sem perder qualidade à toa)', PESADO, async () => {
		const { doc } = await novoDoc();
		const jpeg = await foto(1000, 1000, { qualidade: 60 });
		const ref = imagem(doc, jpeg, { Width: 1000, Height: 1000, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		desenhar(doc.addPage([595, 842]), ref, 0, 0, 360, 360); // 200 DPI: não reduz
		const { chamadas, recodificar } = espiao();
		const r = await comprimirPdf({ nome: 'x.pdf', bytes: await doc.save() }, 'recomendada', { recodificador: recodificar });
		expect(chamadas).toHaveLength(1);
		expect(chamadas[0].alvo).toMatchObject({ largura: 1000, altura: 1000 });
		expect((await imagensDe(r.bytes)).find((i) => i.ref === ref)!.bytes).toEqual(jpeg);
	});

	it('PDF só de texto: devolve o original, sem ganho', async () => {
		const { doc, fonte } = await novoDoc();
		for (let i = 0; i < 3; i++) doc.addPage().drawText(`Página ${i + 1}`, { x: 50, y: 700, size: 14, font: fonte });
		const bytes = await doc.save();
		const r = await comprimirPdf({ nome: 'texto.pdf', bytes }, 'recomendada', { recodificador: recodificadorSharp });
		expect(r.semGanho).toBe(true);
		expect(r.bytes).toBe(bytes);
		expect(r.final).toBe(r.original);
		expect(r.textoPreservado).toBe(true);
		// É o próprio original: o nome não diz "comprimido".
		expect(r.nome).toBe('texto.pdf');
	});

	it('tira o pacote de edição do Illustrator (/PieceInfo); a leve mantém', PESADO, async () => {
		const montar = async () => {
			const { doc, fonte } = await novoDoc();
			const p = doc.addPage([595, 842]);
			p.drawText('Arte final', { x: 40, y: 700, size: 14, font: fonte });
			const r = sorteio(11);
			const ai = doc.context.register(doc.context.flateStream(Uint8Array.from({ length: 300_000 }, () => Math.floor(r() * 256))));
			p.node.set(nome('PieceInfo'), doc.context.obj({ Illustrator: { Private: { AIPrivateData1: ai } } }));
			return doc.save();
		};
		const bytes = await montar();
		const rec = await comprimirPdf({ nome: 'arte.pdf', bytes }, 'recomendada', { recodificador: recodificadorSharp });
		expect(rec.final).toBeLessThan(20_000);
		expect((await PDFDocument.load(rec.bytes)).getPage(0).node.has(nome('PieceInfo'))).toBe(false);
		expect(await textoDoPdf(rec.bytes)).toContain('Arte final');

		const leve = await comprimirPdf({ nome: 'arte.pdf', bytes }, 'leve');
		expect(leve.bytes.length).toBeGreaterThan(300_000);
		const pagina = (await PDFDocument.load(leve.bytes)).getPage(0).node;
		expect(pagina.has(nome('PieceInfo'))).toBe(true);
	});

	it('avisa o andamento, imagem por imagem, e termina salvando', PESADO, async () => {
		const { doc } = await novoDoc();
		const p = doc.addPage([595, 842]);
		for (let i = 0; i < 3; i++) {
			const ref = imagem(doc, await foto(900, 900), { Width: 900, Height: 900, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
			desenhar(p, ref, i * 150, 0, 100, 100);
		}
		const chamadas: [number, number, string | undefined][] = [];
		const onProgresso: Progresso = (f, t, e) => chamadas.push([f, t, e]);
		await comprimirPdf({ nome: 'x.pdf', bytes: await doc.save() }, 'recomendada', { recodificador: recodificadorSharp, onProgresso });
		const imagens = chamadas.filter(([, , e]) => e === 'Reduzindo as imagens');
		expect(imagens.map(([f, t]) => `${f}/${t}`)).toEqual(['0/3', '1/3', '2/3', '3/3']);
		expect(chamadas[chamadas.length - 1]).toEqual([1, 1, 'Salvando']);
	});

	it('o Cancelar (erro de dentro do onProgresso) para o motor e não é engolido', PESADO, async () => {
		const { doc } = await novoDoc();
		const ref = imagem(doc, await foto(900, 900), { Width: 900, Height: 900, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		desenhar(doc.addPage(), ref, 0, 0, 100, 100);
		const onProgresso: Progresso = (_f, _t, etapa) => {
			if (etapa === 'Reduzindo as imagens') throw Object.assign(new Error('Cancelado'), { name: 'CanceladoArqx' });
		};
		await expect(
			comprimirPdf({ nome: 'x.pdf', bytes: await doc.save() }, 'recomendada', { recodificador: recodificadorSharp, onProgresso })
		).rejects.toMatchObject({ name: 'CanceladoArqx' });
	});
});

// ---- Leve ---------------------------------------------------------------------------------------

describe('comprimirPdf: leve', () => {
	it('regrava sem perder nada: tira órfãos e miniatura, comprime o cru, mantém marcadores e fotos', async () => {
		const { doc, fonte } = await novoDoc();
		const p = doc.addPage([595, 842]);
		p.drawText('Relatório mensal', { x: 40, y: 700, size: 14, font: fonte });
		const jpeg = await foto(400, 300);
		const ref = imagem(doc, jpeg, { Width: 400, Height: 300, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		desenhar(p, ref, 40, 300, 400, 300);
		// Conteúdo gravado cru (sem filtro), como alguns programas fazem.
		const desenho = new TextEncoder().encode('0 0 1 rg\n' + '10 10 m 200 200 l S\n'.repeat(800));
		p.node.addContentStream(doc.context.register(doc.context.stream(desenho)));
		// Sobra de edição (ninguém aponta para ela) e miniatura guardada.
		doc.context.register(doc.context.stream(new Uint8Array(60_000).fill(7)));
		const miniatura = imagem(doc, await foto(100, 140), { Width: 100, Height: 140, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' });
		p.node.set(nome('Thumb'), miniatura);
		// Marcadores.
		doc.catalog.set(nome('Outlines'), doc.context.register(doc.context.obj({ Type: 'Outlines', Count: 0 })));
		const bytes = await doc.save({ useObjectStreams: false });

		const r = await comprimirPdf({ nome: 'relatorio.pdf', bytes }, 'leve');
		expect(r.semGanho).toBe(false);
		expect(r.textoPreservado).toBe(true);
		expect(r.final).toBeLessThan(r.original * 0.7);

		const novo = await PDFDocument.load(r.bytes);
		expect(novo.catalog.has(nome('Outlines'))).toBe(true);
		expect(novo.getPage(0).node.has(nome('Thumb'))).toBe(false);
		const imgs = await imagensDe(r.bytes);
		expect(imgs).toHaveLength(1); // a miniatura saiu
		expect(imgs[0].bytes).toEqual(jpeg); // a foto, intacta
		// O conteúdo cru agora vai comprimido, e diz o mesmo.
		const conteudos = novo.getPage(0).node.Contents() as PDFArray;
		const ultimo = novo.context.lookup(conteudos.get(conteudos.size() - 1)) as PDFRawStream;
		expect(ultimo.dict.get(nome('Filter'))).toBe(nome('FlateDecode'));
		expect(decodePDFRawStream(ultimo).decode()).toEqual(desenho);
		expect(await textoDoPdf(r.bytes)).toContain('Relatório mensal');
	});

	it('PDF com assinatura digital: avisa que ela deixa de valer', async () => {
		const { doc, fonte } = await novoDoc();
		doc.addPage().drawText('Contrato assinado', { x: 40, y: 700, size: 12, font: fonte });
		const assinatura = doc.context.register(
			doc.context.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', ByteRange: [0, 100, 200, 300], Contents: PDFHexString.of('00ff') })
		);
		doc.catalog.set(nome('Perms'), doc.context.obj({ DocMDP: assinatura }));
		doc.context.register(doc.context.stream(new Uint8Array(30_000).fill(1))); // órfão: garante ganho
		const r = await comprimirPdf({ nome: 'contrato.pdf', bytes: await doc.save() }, 'leve');
		expect(r.semGanho).toBe(false);
		expect(r.aviso).toMatch(/assinatura digital/);
	});
});

// ---- Erros --------------------------------------------------------------------------------------

describe('comprimirPdf: erros', () => {
	it('não é PDF', async () => {
		await expect(comprimirPdf({ nome: 'foto.pdf', bytes: await foto(10, 10) }, 'recomendada')).rejects.toMatchObject({
			name: 'ErroArqx',
			arquivo: 'foto.pdf',
			message: '"foto.pdf" não é um PDF.'
		});
	});

	it('PDF protegido: explica e sugere a extrema', async () => {
		const { doc, fonte } = await novoDoc();
		doc.addPage().drawText('Extrato', { x: 40, y: 700, size: 12, font: fonte });
		doc.context.trailerInfo.Encrypt = doc.context.obj({
			Filter: 'Standard', V: 1, R: 2, P: -44, O: PDFHexString.of('00'.repeat(32)), U: PDFHexString.of('00'.repeat(32))
		});
		for (const nivel of ['leve', 'recomendada'] as const) {
			await expect(comprimirPdf({ nome: 'extrato.pdf', bytes: await doc.save() }, nivel)).rejects.toMatchObject({
				name: 'ErroArqx',
				message: expect.stringMatching(/proteção.*extrema/)
			});
		}
	});

	it('PDF estragado', async () => {
		for (const texto of ['%PDF-1.7\nlixo lixo lixo', '%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF']) {
			await expect(comprimirPdf({ nome: 'ruim.pdf', bytes: new TextEncoder().encode(texto) }, 'leve')).rejects.toMatchObject({
				name: 'ErroArqx',
				message: expect.stringContaining('corrompido')
			});
		}
	});
});

// ---- Extrema ------------------------------------------------------------------------------------

/** Rasterizador de mentira: devolve as fotos dadas, uma por página, no tamanho das páginas. */
function rasterizadorCom(fotos: Uint8Array[], tamanhos: { width: number; height: number }[]) {
	const recebido: { dpi: number; qualidade: number }[] = [];
	const rasterizar: Rasterizador = async (_bytes, _nome, ajuste, aoTerminarPagina) => {
		recebido.push(ajuste);
		const paginas: PaginaEmJpeg[] = [];
		for (const [i, t] of tamanhos.entries()) {
			aoTerminarPagina(i, tamanhos.length);
			paginas.push({ larguraPt: t.width, alturaPt: t.height, jpeg: fotos[i % fotos.length] });
		}
		aoTerminarPagina(tamanhos.length, tamanhos.length);
		return paginas;
	};
	return { recebido, rasterizar };
}

describe('montarPdfDeJpegs', () => {
	it('uma foto por página, cada página no tamanho original em pontos, cobrindo tudo', async () => {
		const pdf = await montarPdfDeJpegs([
			{ larguraPt: 595.28, alturaPt: 841.89, jpeg: await foto(300, 420) },
			{ larguraPt: 1190.55, alturaPt: 841.89, jpeg: await foto(600, 420) }
		]);
		expect(await tamanhosDasPaginas(pdf)).toEqual([
			{ width: 595.28, height: 841.89 },
			{ width: 1190.55, height: 841.89 }
		]);
		const imgs = await imagensDe(pdf);
		expect(imgs.map((i) => [i.largura, i.altura, i.filtro])).toEqual([
			[300, 420, '/DCTDecode'],
			[600, 420, '/DCTDecode']
		]);
	});
});

describe('comprimirPdf: extrema', () => {
	it('cada página vira foto, no tamanho original; o texto deixa de ser texto', PESADO, async () => {
		const { doc, fonte } = await novoDoc();
		const tamanhos = [
			{ width: 595, height: 842 },
			{ width: 842, height: 595 }
		];
		for (const t of tamanhos) {
			const p = doc.addPage([t.width, t.height]);
			p.drawImage(await doc.embedJpg(await foto(2000, 2000)), { x: 0, y: 0, width: t.width, height: t.height });
			p.drawText('Promoção', { x: 40, y: 40, size: 18, font: fonte });
		}
		const bytes = await doc.save();
		const { recebido, rasterizar } = rasterizadorCom([await foto(650, 920, { qualidade: 60 }), await foto(920, 650, { qualidade: 60 })], tamanhos);
		const etapas = new Set<string | undefined>();
		const r = await comprimirPdf({ nome: 'Tabloide.pdf', bytes }, 'extrema', {
			rasterizador: rasterizar,
			recodificador: recodificadorSharp,
			onProgresso: (_f, _t, e) => etapas.add(e)
		});
		expect(recebido).toEqual([{ dpi: 110, qualidade: 0.6 }]);
		expect(r.semGanho).toBe(false);
		expect(r.textoPreservado).toBe(false);
		expect(r.nome).toBe('Tabloide-comprimido.pdf');
		expect(await tamanhosDasPaginas(r.bytes)).toEqual(tamanhos);
		expect(await textoDoPdf(r.bytes)).not.toContain('Promoção');
		expect(etapas.has('Transformando as páginas em imagem')).toBe(true);
		// Ficou com menos de 20% do original: nem tentou a recomendada.
		expect(etapas.has('Conferindo se dá para manter o texto')).toBe(false);
	});

	it('quando manter o texto sai menor, fica com a recomendada (texto preservado)', PESADO, async () => {
		const { doc, fonte } = await novoDoc();
		const p = doc.addPage([595, 842]);
		p.drawText('Ata da reunião', { x: 40, y: 700, size: 14, font: fonte });
		const desenho = new TextEncoder().encode('10 10 m 200 200 l S\n'.repeat(20_000)); // vetor cru, comprime muito
		p.node.addContentStream(doc.context.register(doc.context.stream(desenho)));
		const bytes = await doc.save();
		// A página em foto pesa mais que o vetor comprimido.
		const { rasterizar } = rasterizadorCom([await foto(1000, 1400, { qualidade: 95 })], [{ width: 595, height: 842 }]);
		const r = await comprimirPdf({ nome: 'ata.pdf', bytes }, 'extrema', { rasterizador: rasterizar, recodificador: recodificadorSharp });
		expect(r.semGanho).toBe(false);
		expect(r.textoPreservado).toBe(true);
		expect(await textoDoPdf(r.bytes)).toContain('Ata da reunião');
	});

	it('PDF só de texto: nem a foto nem a recomendada ganham, volta o original', PESADO, async () => {
		const { doc, fonte } = await novoDoc();
		doc.addPage([595, 842]).drawText('Só texto', { x: 40, y: 700, size: 14, font: fonte });
		const bytes = await doc.save();
		const { rasterizar } = rasterizadorCom([await foto(650, 920)], [{ width: 595, height: 842 }]);
		const r = await comprimirPdf({ nome: 't.pdf', bytes }, 'extrema', { rasterizador: rasterizar, recodificador: recodificadorSharp });
		expect(r.semGanho).toBe(true);
		expect(r.bytes).toBe(bytes);
		expect(r.textoPreservado).toBe(true);
	});

	it('se a foto falhar e a recomendada também, o erro da foto vai para a tela', async () => {
		const { doc, fonte } = await novoDoc();
		doc.addPage().drawText('x', { x: 40, y: 700, size: 12, font: fonte });
		doc.context.trailerInfo.Encrypt = doc.context.obj({ Filter: 'Standard', V: 1, R: 2, P: -44 });
		const erro = Object.assign(new Error('"x.pdf" pede senha para abrir. Tire a senha e tente de novo.'), { name: 'ErroArqx' });
		const rasterizar: Rasterizador = async () => {
			throw erro;
		};
		await expect(comprimirPdf({ nome: 'x.pdf', bytes: await doc.save() }, 'extrema', { rasterizador: rasterizar })).rejects.toBe(erro);
	});

	it('o Cancelar no meio das páginas para tudo', async () => {
		const { doc, fonte } = await novoDoc();
		doc.addPage().drawText('x', { x: 40, y: 700, size: 12, font: fonte });
		const { rasterizar } = rasterizadorCom([await foto(100, 140)], [{ width: 595, height: 842 }]);
		const onProgresso: Progresso = (_f, _t, etapa) => {
			if (etapa === 'Transformando as páginas em imagem') throw Object.assign(new Error('Cancelado'), { name: 'CanceladoArqx' });
		};
		await expect(
			comprimirPdf({ nome: 'x.pdf', bytes: await doc.save() }, 'extrema', { rasterizador: rasterizar, onProgresso })
		).rejects.toMatchObject({ name: 'CanceladoArqx' });
	});
});
