import { describe, expect, it } from 'vitest';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFStream, StandardFonts } from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
	alisarGrao,
	binarizar,
	compactarPdf,
	ehPdf,
	empacotarTons,
	ETAPAS,
	LIMITE_DOC,
	limparPapelCor,
	montarPdfDeImagens,
	normalizarFundo,
	otimizarVetor,
	quantizar,
	separarLuzECor,
	tetoDePixels,
	type CriarCanvas,
	type ParaJpeg
} from './compactarPdf';

/** Imagem RGBA cinza-uniforme de w×h. */
function imagem(w: number, h: number, cinza = 255): Uint8ClampedArray {
	const px = new Uint8ClampedArray(w * h * 4);
	for (let i = 0; i < px.length; i += 4) px.set([cinza, cinza, cinza, 255], i);
	return px;
}
type Cor = [number, number, number];
function pintar(px: Uint8ClampedArray, w: number, x0: number, y0: number, x1: number, y1: number, cor: number | Cor) {
	const [r, g, b] = typeof cor === 'number' ? [cor, cor, cor] : cor;
	for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) px.set([r, g, b, 255], (y * w + x) * 4);
}
/** Grão de foto, sempre o mesmo (o teste não pode depender de sorteio). */
function granular(px: Uint8ClampedArray, amplitude: number, semente = 7) {
	const sorteio = () => ((semente = (semente * 16807) % 2147483647) / 2147483647 - 0.5) * amplitude;
	for (let i = 0; i < px.length; i += 4) {
		const n = sorteio();
		px[i] += n;
		px[i + 1] += n;
		px[i + 2] += n;
	}
}
const pixel = (px: Uint8ClampedArray, w: number, x: number, y: number): Cor => {
	const i = (y * w + x) * 4;
	return [px[i], px[i + 1], px[i + 2]];
};
/** O pixel (x, y) saiu preto? (bit 0 = preto no DeviceGray de 1 bit) */
function preto(bits: Uint8Array, w: number, x: number, y: number) {
	return (bits[y * Math.ceil(w / 8) + (x >> 3)] & (0x80 >> (x & 7))) === 0;
}

async function pdfComTexto(paginas = 1): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	const fonte = await doc.embedFont(StandardFonts.Helvetica);
	for (let i = 0; i < paginas; i++) {
		doc.addPage([595, 842]).drawText(`Recibo ${i + 1} - R$ 300,00`, { x: 50, y: 780, size: 14, font: fonte });
	}
	return doc.save();
}

describe('ehPdf', () => {
	it('reconhece pelo cabeçalho, não pela extensão', () => {
		expect(ehPdf(new TextEncoder().encode('%PDF-1.7\n...'))).toBe(true);
		expect(ehPdf(new TextEncoder().encode('lixo antes %PDF-1.4'))).toBe(true);
		expect(ehPdf(new TextEncoder().encode('\x89PNG...'))).toBe(false);
	});
});

describe('binarizar', () => {
	it('papel branco continua branco (todos os bits 1)', () => {
		const bits = binarizar(imagem(20, 10), 20, 10);
		expect(bits.length).toBe(3 * 10); // 20 px → 3 bytes por linha
		expect([...bits].every((b) => b === 0xff)).toBe(true);
	});

	it('tinta escura vira preto e o papel em volta fica branco', () => {
		const w = 64, h = 64;
		const px = imagem(w, h);
		pintar(px, w, 20, 30, 44, 34, 30); // um traço
		const bits = binarizar(px, w, h);
		expect(preto(bits, w, 30, 31)).toBe(true);
		expect(preto(bits, w, 5, 5)).toBe(false);
		expect(preto(bits, w, 30, 40)).toBe(false);
	});

	it('na sombra, a caneta aparece e o papel escurecido não vira mancha', () => {
		// Metade direita com sombra (papel 110) e caneta fraca (85) dentro dela —
		// acima do PRETO_ABSOLUTO, então só a comparação com o papel ao redor a
		// enxerga. Um limiar fixo em 128 pintaria a metade inteira de preto.
		const w = 640, h = 320;
		const px = imagem(w, h, 235);
		pintar(px, w, 320, 0, 640, 320, 110);
		pintar(px, w, 400, 150, 500, 153, 85);
		const bits = binarizar(px, w, h);
		expect(preto(bits, w, 450, 151)).toBe(true); // caneta na sombra
		expect(preto(bits, w, 600, 50)).toBe(false); // papel na sombra
		expect(preto(bits, w, 100, 50)).toBe(false); // papel claro
	});

	it('área preta grande continua preta (logo, tarja)', () => {
		const w = 100, h = 100;
		const px = imagem(w, h);
		pintar(px, w, 10, 10, 90, 90, 0);
		expect(preto(binarizar(px, w, h), w, 50, 50)).toBe(true);
	});

	it('transparente conta como papel', () => {
		const px = new Uint8ClampedArray(8 * 2 * 4); // tudo 0: preto e transparente
		expect([...binarizar(px, 8, 2)].every((b) => b === 0xff)).toBe(true);
	});
});

describe('normalizarFundo', () => {
	it('o papel vira branco em qualquer iluminação, e a tinta continua escura', () => {
		const w = 640, h = 320;
		const px = imagem(w, h, 235);
		pintar(px, w, 320, 0, 640, 320, 120); // sombra
		pintar(px, w, 100, 150, 200, 154, 40); // tinta no claro
		const norm = normalizarFundo(px, w, h);
		expect(norm[50 * w + 600]).toBe(255); // papel na sombra
		expect(norm[50 * w + 100]).toBe(255); // papel no claro
		expect(norm[152 * w + 150]).toBe(0); // tinta
	});

	it('ruído de foto não vira sujeira: o papel é medido pela média, não pelo pixel mais claro', () => {
		const w = 400, h = 200;
		const px = imagem(w, h, 200);
		let semente = 7;
		const sorteio = () => ((semente = (semente * 16807) % 2147483647) / 2147483647 - 0.5) * 30;
		for (let i = 0; i < px.length; i += 4) {
			const v = 200 + sorteio();
			px.set([v, v, v, 255], i);
		}
		const bits = quantizar(normalizarFundo(px, w, h), w, h, 2);
		expect([...bits].every((b) => b === 0xff)).toBe(true);
	});
});

describe('quantizar', () => {
	it('4 tons: 2 bits por pixel, papel branco, tinta preta e a borda em cinza', () => {
		// 5 pixels: papel, borda clara, borda escura, tinta, papel
		const norm = Uint8Array.from([255, 190, 140, 0, 255]);
		const bits = quantizar(norm, 5, 1, 2);
		expect(bits.length).toBe(2); // 5 px × 2 bits → 2 bytes
		const nivel = (x: number) => (bits[x >> 2] >> (6 - 2 * (x & 3))) & 3;
		expect([0, 1, 2, 3, 4].map(nivel)).toEqual([3, 2, 1, 0, 3]);
		expect(bits[1] & 0x3f).toBe(0x3f); // o resto da linha é papel
	});

	it('1 bit: o mesmo corte que binarizar', () => {
		const norm = Uint8Array.from([255, 210, 190, 0, 255, 255, 255, 255, 0]);
		const bits = quantizar(norm, 9, 1, 1);
		expect(bits[0]).toBe(0b11001111);
		expect(bits[1]).toBe(0b01111111);
	});
});

describe('limparPapelCor', () => {
	/** Foto de papel amarelado com sombra à direita, um traço de caneta azul e um carimbo vermelho. */
	function fotoDePapel(w = 640, h = 320) {
		const px = imagem(w, h);
		pintar(px, w, 0, 0, w, h, [228, 220, 196]); // papel amarelado
		pintar(px, w, w / 2, 0, w, h, [150, 145, 129]); // o mesmo papel, na sombra
		pintar(px, w, 100, 150, 220, 156, [40, 60, 160]); // caneta azul, no claro
		pintar(px, w, 420, 150, 540, 156, [26, 39, 105]); // a mesma caneta, na sombra
		pintar(px, w, 100, 220, 220, 226, [45, 45, 50]); // tinta preta
		granular(px, 8);
		return px;
	}

	it('o papel fotografado vira branco, no claro e na sombra', () => {
		const w = 640, h = 320;
		const px = fotoDePapel(w, h);
		expect(limparPapelCor(px, w, h)).toBe(true);
		expect(pixel(px, w, 50, 50)).toEqual([255, 255, 255]);
		expect(pixel(px, w, 600, 50)).toEqual([255, 255, 255]);
	});

	it('a tinta continua com a cor dela: a caneta azul fica azul, a preta fica escura e sem cor', () => {
		const w = 640, h = 320;
		const px = fotoDePapel(w, h);
		limparPapelCor(px, w, h);
		for (const x of [160, 480]) {
			const [r, g, b] = pixel(px, w, x, 153);
			expect(b).toBeGreaterThan(150);
			expect(b - r).toBeGreaterThan(100);
			expect(b).toBeGreaterThan(g);
		}
		const [r, g, b] = pixel(px, w, 160, 223);
		expect(Math.max(r, g, b)).toBeLessThan(60);
		expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(25);
	});

	it('página digital (lisa) não é tocada: fundo cinza-claro e faixa de cor ficam como estão', () => {
		const w = 400, h = 400;
		const px = imagem(w, h, 242);
		pintar(px, w, 0, 0, w, 120, [130, 10, 209]);
		pintar(px, w, 40, 200, 300, 206, 30);
		const antes = px.slice();
		expect(limparPapelCor(px, w, h)).toBe(false);
		expect(px).toEqual(antes);
	});

	it('página escura ou toda colorida não tem papel para medir, e não é tocada', () => {
		const w = 400, h = 400;
		const px = imagem(w, h);
		pintar(px, w, 0, 0, w, h, [107, 74, 47]); // só a mesa
		granular(px, 10);
		const antes = px.slice();
		expect(limparPapelCor(px, w, h)).toBe(false);
		expect(px).toEqual(antes);
	});

	it('a margem branca da página não deixa a borda da foto cinza', () => {
		// Foto de papel (190) colada no meio de uma página branca de tela.
		const w = 600, h = 600;
		const px = imagem(w, h, 190);
		granular(px, 8);
		pintar(px, w, 0, 0, w, 60, 255);
		pintar(px, w, 0, 540, w, h, 255);
		expect(limparPapelCor(px, w, h)).toBe(true);
		expect(pixel(px, w, 300, 66)).toEqual([255, 255, 255]); // colado na margem
		expect(pixel(px, w, 300, 300)).toEqual([255, 255, 255]);
	});
});

describe('alisarGrao', () => {
	it('tira o grão do trecho liso e não amolece a borda da letra', () => {
		const w = 60, h = 40;
		const luz = new Uint8Array(w * h).fill(160);
		let semente = 3;
		for (let i = 0; i < luz.length; i++) luz[i] += ((semente = (semente * 16807) % 2147483647) % 9) - 4;
		for (let y = 10; y < 30; y++) for (let x = 28; x < 32; x++) luz[y * w + x] = 0; // traço preto
		alisarGrao(luz, w, h);
		const liso = [...luz.subarray(5 * w + 5, 5 * w + 20)];
		expect(Math.max(...liso) - Math.min(...liso)).toBeLessThanOrEqual(2);
		expect(luz[20 * w + 30]).toBe(0); // o traço continua preto
		expect(luz[20 * w + 27]).toBeGreaterThan(150); // e o vizinho dele, claro: a borda não borrou
	});
});

describe('separarLuzECor', () => {
	const w = 200, h = 100;
	function pagina() {
		const px = imagem(w, h);
		pintar(px, w, 20, 20, 120, 28, [30, 60, 200]); // traço de caneta azul
		pintar(px, w, 20, 60, 120, 68, 20); // texto preto
		return px;
	}

	it('a luz guarda a forma: papel branco, tinta preta e a tinta colorida nunca preta', () => {
		const { luz } = separarLuzECor(pagina(), w, h);
		expect(luz[5 * w + 5]).toBe(255);
		expect(luz[64 * w + 70]).toBe(0);
		expect(luz[24 * w + 70]).toBeGreaterThanOrEqual(43);
		expect(luz[24 * w + 70]).toBeLessThan(120);
	});

	it('a cor fica em meia resolução, só onde há tinta colorida, e a máscara marca onde ela vale', () => {
		const { cor, mascara, cw, ch } = separarLuzECor(pagina(), w, h);
		expect([cw, ch]).toEqual([100, 50]);
		const em = (x: number, y: number) => [...cor!.subarray((y * cw + x) * 4, (y * cw + x) * 4 + 3)];
		const pinta = (x: number, y: number) => (mascara![y * Math.ceil(cw / 8) + (x >> 3)] & (0x80 >> (x & 7))) === 0;
		// No traço azul: azul, com a luz igualada num cinza médio.
		const [r, g, b] = em(35, 12);
		expect(b).toBeGreaterThan(200);
		expect(r).toBeLessThan(110);
		expect(Math.round(r * 0.3 + g * 0.59 + b * 0.11)).toBeGreaterThan(120);
		expect(Math.round(r * 0.3 + g * 0.59 + b * 0.11)).toBeLessThan(136);
		expect(pinta(35, 12)).toBe(true);
		// Um trecho ao lado do traço pega a cor dele (a borda não perde a cor) e entra na máscara.
		expect(em(35, 9)[2]).toBeGreaterThan(200);
		expect(pinta(35, 9)).toBe(true);
		// No texto preto e no papel: cinza neutro, fora da máscara.
		expect(em(35, 32)).toEqual([128, 128, 128]);
		expect(pinta(35, 32)).toBe(false);
		expect(pinta(90, 45)).toBe(false);
	});

	it('página sem cor não tem camada de cor', () => {
		const px = imagem(w, h);
		pintar(px, w, 20, 60, 120, 68, 20);
		const { cor, mascara } = separarLuzECor(px, w, h);
		expect(cor).toBeNull();
		expect(mascara).toBeNull();
	});

	it('pixel solto com cor na borda de uma letra é ruído, não tinta colorida', () => {
		const px = imagem(w, h);
		pintar(px, w, 20, 60, 120, 68, 20);
		for (let x = 20; x < 120; x += 9) pintar(px, w, x, 59, x + 1, 60, [90, 40, 160]);
		expect(separarLuzECor(px, w, h).cor).toBeNull();
	});
});

describe('empacotarTons', () => {
	it('16 tons: 4 bits por pixel, igualmente espaçados', () => {
		const bits = empacotarTons(Uint8Array.from([0, 17, 128, 255, 255]), 5, 1, 4);
		expect([...bits]).toEqual([0x01, 0x8f, 0xff]);
	});
	it('4 tons: 2 bits por pixel', () => {
		const bits = empacotarTons(Uint8Array.from([0, 85, 170, 255, 43]), 5, 1, 2);
		expect([...bits]).toEqual([0b00011011, 0b01111111]);
	});
});

describe('tetoDePixels', () => {
	it('é o de uma folha A4 na resolução pedida, e nunca passa do que cabe na memória', () => {
		expect(tetoDePixels(200)).toBeGreaterThan(1654 * 2339); // uma A4 inteira cabe
		expect(tetoDePixels(200)).toBeLessThan(5_000_000);
		expect(Math.abs(tetoDePixels(100) - tetoDePixels(200) / 4)).toBeLessThan(1);
		expect(tetoDePixels(600)).toBe(8_000_000);
	});
});

describe('montarPdfDeImagens', () => {
	it('uma página por imagem, no tamanho original em pontos', async () => {
		const w = 40, h = 20;
		const bits = binarizar(imagem(w, h), w, h);
		const pdf = await montarPdfDeImagens([
			{ larguraPt: 595, alturaPt: 842, w, h, bits },
			{ larguraPt: 842, alturaPt: 595, w, h, bits }
		]);
		const doc = await PDFDocument.load(pdf);
		expect(doc.getPageCount()).toBe(2);
		expect(doc.getPage(1).getSize()).toEqual({ width: 842, height: 595 });
	});

	it('grava os bits por pixel de cada página (4 tons = 2)', async () => {
		const w = 8, h = 4;
		const bits = quantizar(new Uint8Array(w * h).fill(255), w, h, 2);
		const pdf = await montarPdfDeImagens([{ larguraPt: 100, alturaPt: 50, w, h, bits, bpc: 2 }]);
		// O dicionário de uma imagem fica em texto no arquivo (stream não vai
		// para dentro de object stream), então dá para ler direto.
		expect(new TextDecoder('latin1').decode(pdf)).toContain('/BitsPerComponent 2');
	});

	it('página em cor (foto): o JPEG entra como está', async () => {
		const jpeg = Uint8Array.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
		const pdf = await montarPdfDeImagens([{ larguraPt: 595, alturaPt: 842, w: 10, h: 14, jpeg }]);
		const fotos = streams(await PDFDocument.load(pdf)).filter((s) => nome(s, 'Filter') === '/DCTDecode');
		expect(fotos).toHaveLength(1);
		expect(nome(fotos[0], 'ColorSpace')).toBe('/DeviceRGB');
		expect([...fotos[0].contents]).toEqual([...jpeg]);
	});

	it('página em camadas: a cor com máscara por baixo e os tons por cima em Luminosity', async () => {
		const w = 8, h = 4;
		const bits = empacotarTons(new Uint8Array(w * h).fill(255), w, h, 4);
		const cor = { jpeg: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), mascara: Uint8Array.from([0x0f, 0xff]), w: 4, h: 2 };
		const pdf = await montarPdfDeImagens([{ larguraPt: 100, alturaPt: 50, w, h, bits, bpc: 4, cor }]);
		const doc = await PDFDocument.load(pdf);

		const imagens = streams(doc);
		const jpeg = imagens.find((s) => nome(s, 'Filter') === '/DCTDecode')!;
		const mascara = jpeg.dict.lookup(PDFName.of('Mask'), PDFStream);
		expect(nome(mascara, 'ImageMask')).toBe('true');
		expect(nome(mascara, 'Width')).toBe('4');
		expect(imagens.some((s) => nome(s, 'ColorSpace') === '/DeviceGray' && nome(s, 'BitsPerComponent') === '4')).toBe(true);

		const estados = doc.getPage(0).node.Resources()!.lookup(PDFName.of('ExtGState'), PDFDict);
		const modos = estados.values().map((e) => (doc.context.lookup(e, PDFDict).get(PDFName.of('BM')) ?? '').toString());
		expect(modos).toEqual(['/Luminosity']);
		// A cor é desenhada antes dos tons: quem não conhece o modo mostra só os tons.
		const conteudo = new TextDecoder('latin1').decode(pdf);
		expect(conteudo).toContain('/BitsPerComponent 4');
	});

	it('página em tons sem cor não usa mesclagem', async () => {
		const w = 8, h = 4;
		const bits = empacotarTons(new Uint8Array(w * h).fill(255), w, h, 4);
		const doc = await PDFDocument.load(await montarPdfDeImagens([{ larguraPt: 100, alturaPt: 50, w, h, bits, bpc: 4 }]));
		const estados = doc.getPage(0).node.Resources()!.lookupMaybe(PDFName.of('ExtGState'), PDFDict);
		expect(estados?.keys() ?? []).toHaveLength(0);
	});
});

/** Os streams de imagem de um PDF. */
function streams(doc: PDFDocument): PDFRawStream[] {
	return doc.context
		.enumerateIndirectObjects()
		.map(([, o]) => o)
		.filter((o): o is PDFRawStream => o instanceof PDFRawStream && nome(o, 'Subtype') === '/Image');
}
function nome(s: PDFStream, chave: string): string {
	return (s.dict.get(PDFName.of(chave)) ?? '').toString();
}

describe('otimizarVetor', () => {
	it('regrava um PDF válido mantendo as páginas', async () => {
		const out = await otimizarVetor(await pdfComTexto(3));
		expect(out).not.toBeNull();
		expect((await PDFDocument.load(out!)).getPageCount()).toBe(3);
	});
	it('devolve null quando não consegue abrir', async () => {
		expect(await otimizarVetor(new TextEncoder().encode('%PDF-1.4 quebrado'))).toBeNull();
	});
});

describe('compactarPdf', () => {
	it('recusa o que não é PDF, com mensagem para quem enviou', async () => {
		await expect(compactarPdf(new TextEncoder().encode('oi'))).rejects.toMatchObject({
			name: 'ErroDocumento',
			message: expect.stringContaining('PDF')
		});
	});

	it('PDF de texto pequeno fica em vetor — o texto continua texto', async () => {
		const entrada = await pdfComTexto();
		const r = await compactarPdf(entrada);
		expect(r.modo).toBe('vetor');
		expect(r.bytes.length).toBeLessThanOrEqual(LIMITE_DOC);
		expect(r.original).toBe(entrada.length);
	});

	describe('digitalizado (pdf.js e canvas de mentira)', () => {
		/** PDF válido e pesado demais para ficar em vetor: uma página com 400 KB que não comprimem. */
		async function pdfPesado(): Promise<Uint8Array> {
			const doc = await PDFDocument.create();
			const lixo = new Uint8Array(400 * 1024);
			let semente = 11;
			for (let i = 0; i < lixo.length; i++) lixo[i] = (semente = (semente * 16807) % 2147483647) & 0xff;
			const ref = doc.context.register(doc.context.stream(lixo, { Type: 'XObject', Subtype: 'Image' }));
			doc.addPage([595, 842]).node.newXObject('Im', ref);
			return doc.save();
		}

		/** Um pdf.js de mentira: `paginas` páginas A4, cada uma pintada por `pintarPagina`. */
		function pdfFalso(paginas: number, pintarPagina: (px: Uint8ClampedArray, w: number, h: number) => void) {
			return async () =>
				({
					numPages: paginas,
					loadingTask: { destroy: async () => {} },
					getPage: async () => ({
						getViewport: ({ scale }: { scale: number }) => ({ width: 595 * scale, height: 842 * scale }),
						render: ({ canvas }: { canvas: TelaFalsa }) => ({
							promise: Promise.resolve().then(() => pintarPagina(canvas.px, canvas.w, canvas.h))
						}),
						cleanup: () => {}
					})
				}) as unknown as PDFDocumentProxy;
		}
		type TelaFalsa = { px: Uint8ClampedArray; w: number; h: number };
		const criarCanvas: CriarCanvas = (w, h) => {
			const canvas: TelaFalsa = { px: new Uint8ClampedArray(w * h * 4).fill(255), w, h };
			const ctx = {
				fillStyle: '',
				fillRect: () => {},
				getImageData: () => ({ data: canvas.px.slice(), width: w, height: h }),
				putImageData: (img: { data: Uint8ClampedArray }) => canvas.px.set(img.data),
				createImageData: (cw: number, ch: number) => ({ data: new Uint8ClampedArray(cw * ch * 4), width: cw, height: ch })
			};
			return { canvas, ctx: ctx as unknown as CanvasRenderingContext2D };
		};
		/**
		 * Um JPEG de mentira, com o peso que se pedir por pixel na qualidade 1. A
		 * camada de cor (a imagem pequena, com menos de 1000 px de largura) pesa
		 * sempre 1 KB, como a de verdade numa página de texto.
		 */
		const jpegDe = (bytesPorPixel: number): ParaJpeg => async (canvas, q) => {
			const { w, h } = canvas as TelaFalsa;
			return new Uint8Array(w < 1000 ? 1024 : Math.round(w * h * bytesPorPixel * q));
		};
		const texto = (px: Uint8ClampedArray, w: number, h: number) => {
			for (let y = 100; y < h - 100; y += 40) pintar(px, w, 100, y, w - 100, y + 6, 20);
		};
		const textoComCaneta = (px: Uint8ClampedArray, w: number, h: number) => {
			texto(px, w, h);
			pintar(px, w, 200, 60, 700, 70, [30, 60, 200]);
		};

		it('a foto colorida de alta qualidade é a primeira escolha, quando cabe', async () => {
			const r = await compactarPdf(await pdfPesado(), {
				abrirPdf: pdfFalso(1, texto),
				criarCanvas,
				paraJpeg: jpegDe(0.05)
			});
			expect(r).toMatchObject({ modo: 'digitalizado', tipo: 'foto', dpi: 200, qualidade: 0.85 });
			expect(r.bytes.length).toBeLessThanOrEqual(LIMITE_DOC);
		});

		it('página de texto que não cabe como foto fica em camadas de 16 tons, a 200 DPI', async () => {
			const r = await compactarPdf(await pdfPesado(), {
				abrirPdf: pdfFalso(1, textoComCaneta),
				criarCanvas,
				paraJpeg: jpegDe(0.5)
			});
			expect(r).toMatchObject({ modo: 'digitalizado', tipo: 'camadas', dpi: 200, bpc: 4 });
			expect(r.bytes.length).toBeLessThanOrEqual(LIMITE_DOC);
			// A caneta azul levou a camada de cor junto.
			const doc = await PDFDocument.load(r.bytes);
			expect(streams(doc).filter((s) => nome(s, 'Filter') === '/DCTDecode')).toHaveLength(1);
		});

		it('sem cor na página, as camadas saem só com os tons', async () => {
			const r = await compactarPdf(await pdfPesado(), {
				abrirPdf: pdfFalso(1, texto),
				criarCanvas,
				paraJpeg: jpegDe(0.5)
			});
			expect(r).toMatchObject({ tipo: 'camadas', bpc: 4 });
			expect(streams(await PDFDocument.load(r.bytes)).some((s) => nome(s, 'Filter') === '/DCTDecode')).toBe(false);
		});

		it('quando nada cabe, diz o tamanho a que chegou', async () => {
			await expect(
				compactarPdf(await pdfPesado(), {
					abrirPdf: pdfFalso(1, texto),
					criarCanvas,
					paraJpeg: jpegDe(0.5),
					limite: 300,
					etapas: [{ dpi: 85, tipo: 'cinza', bpc: 1 }]
				})
			).rejects.toMatchObject({ name: 'ErroDocumento', message: expect.stringContaining('limite é 300 B') });
		});

		it('recusa PDF com páginas demais antes de desenhar', async () => {
			await expect(
				compactarPdf(await pdfPesado(), { abrirPdf: pdfFalso(13, texto), criarCanvas, paraJpeg: jpegDe(0.5) })
			).rejects.toMatchObject({ name: 'ErroDocumento', message: expect.stringContaining('13 páginas') });
		});
	});
});

describe('ETAPAS', () => {
	it('começa em cor a 200 DPI e só termina em preto e branco', () => {
		expect(ETAPAS[0]).toEqual({ dpi: 200, tipo: 'foto', qualidade: 0.85 });
		const primeiraCinza = ETAPAS.findIndex((e) => e.tipo === 'cinza');
		expect(ETAPAS.slice(primeiraCinza).every((e) => e.tipo === 'cinza')).toBe(true);
		expect(ETAPAS.slice(0, primeiraCinza).every((e) => e.dpi >= 150)).toBe(true);
	});
});
