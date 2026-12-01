import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { unzipSync } from 'fflate';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import {
	CONFIG_JPG,
	LIMITE_DA_SAIDA,
	MAX_LADO,
	MAX_PIXELS_ALTA,
	cederAVez,
	configDaQualidade,
	conferirPaginas,
	converterPdfs,
	digitosDaPagina,
	erroDaPagina,
	escalaPeloLado,
	marcarDpi,
	crc32,
	montarZip,
	nomeDaPagina,
	paraOZip,
	planejarSaida,
	type MotorPdf
} from './pdfParaJpg';
import { MAX_PIXELS, escalaPara } from './pdfjs';
import { LIMITES } from './arquivos';
import { ErroArqx, type QualidadeJpg } from './tipos';

// Tamanhos em pontos (1/72 de polegada).
const A4 = { w: 595.28, h: 841.89 };
const A3 = { w: 841.89, h: 1190.55 };

/** Só o que escalaPara usa de uma página do pdf.js. */
function paginaDoTamanho(w: number, h: number): PDFPageProxy {
	return { getViewport: ({ scale }: { scale: number }) => ({ width: w * scale, height: h * scale }) } as unknown as PDFPageProxy;
}

/** Pixels que a página ocupa desenhada nesta escala (como o desenharPagina arredonda). */
const pixels = (p: { w: number; h: number }, escala: number) => Math.round(p.w * escala) * Math.round(p.h * escala);

describe('configDaQualidade', () => {
	it('normal: 150 DPI, qualidade 0,85, teto geral', () => {
		expect(configDaQualidade('normal')).toEqual({ dpi: 150, qualidade: 0.85, maxPixels: MAX_PIXELS });
	});

	it('alta: 300 DPI, qualidade 0,92, teto próprio', () => {
		expect(configDaQualidade('alta')).toEqual({ dpi: 300, qualidade: 0.92, maxPixels: MAX_PIXELS_ALTA });
	});

	it('valor desconhecido cai na normal', () => {
		expect(configDaQualidade('maxima' as QualidadeJpg)).toBe(CONFIG_JPG.normal);
	});

	it('na alta, A4 e Carta saem nos 300 DPI cheios (com o teto geral, não sairiam)', () => {
		const { dpi, maxPixels } = CONFIG_JPG.alta;
		expect(escalaPara(paginaDoTamanho(A4.w, A4.h), dpi, maxPixels)).toBeCloseTo(300 / 72, 6);
		expect(escalaPara(paginaDoTamanho(612, 792), dpi, maxPixels)).toBeCloseTo(300 / 72, 6);
		// A prova de que o teto da alta precisava ser maior: com 8 milhões o A4 cairia abaixo de 300.
		expect(escalaPara(paginaDoTamanho(A4.w, A4.h), dpi, MAX_PIXELS) * 72).toBeLessThan(290);
	});

	it('na alta, A3 é cortado pelo teto, mas fica acima de 240 DPI e abaixo do limite do iPhone', () => {
		const { dpi, maxPixels } = CONFIG_JPG.alta;
		const escala = escalaPara(paginaDoTamanho(A3.w, A3.h), dpi, maxPixels);
		expect(escala * 72).toBeGreaterThan(240);
		expect(escala * 72).toBeLessThan(300);
		expect(pixels(A3, escala)).toBeLessThanOrEqual(maxPixels + 5000); // + arredondamento
		expect(pixels(A3, escala)).toBeLessThan(4096 * 4096);
	});

	it('na normal, A4 sai em 150 DPI (~2,2 milhões de pixels)', () => {
		const { dpi, maxPixels } = CONFIG_JPG.normal;
		const escala = escalaPara(paginaDoTamanho(A4.w, A4.h), dpi, maxPixels);
		expect(escala).toBeCloseTo(150 / 72, 6);
		expect(pixels(A4, escala)).toBe(1240 * 1754);
	});
});

describe('escalaPeloLado', () => {
	it('banner comprido não passa de MAX_LADO pixels no maior lado', () => {
		// 200 polegadas × 1 polegada: o teto de pixels sozinho deixaria passar 49 mil de largura.
		const banner = { w: 14400, h: 72 };
		const porPixels = escalaPara(paginaDoTamanho(banner.w, banner.h), 300, MAX_PIXELS_ALTA);
		expect(banner.w * porPixels).toBeGreaterThan(32_767);
		const escala = Math.min(porPixels, escalaPeloLado(banner.w, banner.h));
		expect(Math.round(banner.w * escala)).toBeLessThanOrEqual(MAX_LADO);
	});

	it('não mexe em página comum', () => {
		expect(escalaPeloLado(A4.w, A4.h)).toBeGreaterThan(300 / 72);
	});
});

describe('conferirPaginas', () => {
	it('devolve o total quando cabe, inclusive no limite exato', () => {
		expect(conferirPaginas([{ nome: 'a.pdf', paginas: 4 }, { nome: 'b.pdf', paginas: 6 }])).toBe(10);
		expect(conferirPaginas([{ nome: 'a.pdf', paginas: LIMITES.paginasParaJpg }])).toBe(LIMITES.paginasParaJpg);
	});

	it('um PDF acima do limite: diz o nome, quantas páginas tem e o limite', () => {
		const tentar = () => conferirPaginas([{ nome: 'catalogo.pdf', paginas: 412 }]);
		expect(tentar).toThrow(ErroArqx);
		expect(tentar).toThrow('"catalogo.pdf" tem 412 páginas, e o máximo é 300 de cada vez. Divida o PDF em partes menores.');
	});

	it('vários PDFs acima do limite: diz a soma', () => {
		expect(() =>
			conferirPaginas([
				{ nome: 'a.pdf', paginas: 200 },
				{ nome: 'b.pdf', paginas: 101 }
			])
		).toThrow('Os 2 PDFs somam 301 páginas, e o máximo é 300 de cada vez. Converta em grupos menores.');
	});

	it('milhar com ponto', () => {
		expect(() => conferirPaginas([{ nome: 'x.pdf', paginas: 1204 }])).toThrow('tem 1.204 páginas');
	});

	it('sem nenhuma página', () => {
		expect(() => conferirPaginas([{ nome: 'x.pdf', paginas: 0 }])).toThrow('"x.pdf" não tem nenhuma página.');
		expect(() =>
			conferirPaginas([
				{ nome: 'x.pdf', paginas: 0 },
				{ nome: 'y.pdf', paginas: 0 }
			])
		).toThrow('Os PDFs não têm nenhuma página.');
	});

	it('o erro leva o nome do arquivo quando é um só', () => {
		try {
			conferirPaginas([{ nome: 'catalogo.pdf', paginas: 999 }]);
			expect.unreachable();
		} catch (e) {
			expect((e as ErroArqx).name).toBe('ErroArqx');
			expect((e as ErroArqx).arquivo).toBe('catalogo.pdf');
		}
	});
});

describe('nomes das páginas', () => {
	it('pelo menos dois dígitos; mais quando o PDF passa de 99 páginas', () => {
		expect([1, 9, 10, 99, 100, 300].map(digitosDaPagina)).toEqual([2, 2, 2, 2, 3, 3]);
		expect(nomeDaPagina('tabloide', 3, 12)).toBe('tabloide-pagina-03.jpg');
		expect(nomeDaPagina('tabloide', 7, 150)).toBe('tabloide-pagina-007.jpg');
		expect(nomeDaPagina('tabloide', 150, 150)).toBe('tabloide-pagina-150.jpg');
	});
});

describe('planejarSaida', () => {
	it('uma página no total: JPG direto, com o nome do PDF', () => {
		expect(planejarSaida([{ nome: 'Arte Final.pdf', paginas: 1 }])).toEqual({
			formato: 'jpg',
			nomeFinal: 'Arte Final.jpg',
			totalPaginas: 1,
			nomes: [['Arte Final.jpg']]
		});
	});

	it('um PDF de uma página junto de um vazio: JPG com o nome do que tem página', () => {
		const plano = planejarSaida([
			{ nome: 'vazio.pdf', paginas: 0 },
			{ nome: 'capa.pdf', paginas: 1 }
		]);
		expect(plano.formato).toBe('jpg');
		expect(plano.nomeFinal).toBe('capa.jpg');
		expect(plano.nomes).toEqual([[], ['capa.jpg']]);
	});

	it('várias páginas: ZIP com o nome do primeiro PDF e páginas numeradas', () => {
		const plano = planejarSaida([{ nome: 'tabloide semana 48.pdf', paginas: 3 }]);
		expect(plano.formato).toBe('zip');
		expect(plano.nomeFinal).toBe('tabloide semana 48-jpg.zip');
		expect(plano.totalPaginas).toBe(3);
		expect(plano.nomes).toEqual([
			['tabloide semana 48-pagina-01.jpg', 'tabloide semana 48-pagina-02.jpg', 'tabloide semana 48-pagina-03.jpg']
		]);
	});

	it('zeros conforme o total de CADA PDF', () => {
		const plano = planejarSaida([
			{ nome: 'grande.pdf', paginas: 120 },
			{ nome: 'pequeno.pdf', paginas: 2 }
		]);
		expect(plano.nomes[0][0]).toBe('grande-pagina-001.jpg');
		expect(plano.nomes[0][119]).toBe('grande-pagina-120.jpg');
		expect(plano.nomes[1]).toEqual(['pequeno-pagina-01.jpg', 'pequeno-pagina-02.jpg']);
	});

	it('dois PDFs com o mesmo nome (até na caixa): o segundo vira "(2)" e as páginas dele ficam juntas', () => {
		const plano = planejarSaida([
			{ nome: 'Tabloide.pdf', paginas: 2 },
			{ nome: 'tabloide.pdf', paginas: 2 },
			{ nome: 'pasta/Tabloide.PDF', paginas: 1 }
		]);
		expect(plano.nomes).toEqual([
			['Tabloide-pagina-01.jpg', 'Tabloide-pagina-02.jpg'],
			['tabloide (2)-pagina-01.jpg', 'tabloide (2)-pagina-02.jpg'],
			['Tabloide (3)-pagina-01.jpg']
		]);
	});

	it('ponto no meio do nome não é tomado por extensão', () => {
		const plano = planejarSaida([
			{ nome: 'relatorio v1.2.pdf', paginas: 1 },
			{ nome: 'relatorio v1.2.pdf', paginas: 1 }
		]);
		expect(plano.nomes).toEqual([['relatorio v1.2-pagina-01.jpg'], ['relatorio v1.2 (2)-pagina-01.jpg']]);
	});

	it('"ç" composto (vindo do Mac) e "ç" digitado contam como o mesmo nome', () => {
		const nfc = 'Promoção.pdf'.normalize('NFC');
		const nfd = 'Promoção.pdf'.normalize('NFD');
		expect(nfc).not.toBe(nfd);
		const plano = planejarSaida([
			{ nome: nfc, paginas: 1 },
			{ nome: nfd, paginas: 1 }
		]);
		expect(plano.nomes).toEqual([['Promoção-pagina-01.jpg'], ['Promoção (2)-pagina-01.jpg']]);
	});

	it('nenhum nome se repete no ZIP, nem com nomes que imitam o padrão', () => {
		const pdfs = [
			{ nome: 'a.pdf', paginas: 12 },
			{ nome: 'a-pagina-01.pdf', paginas: 3 },
			{ nome: 'A.pdf', paginas: 2 },
			{ nome: 'a (2).pdf', paginas: 2 },
			{ nome: 'a-pagina.pdf', paginas: 2 }
		];
		const todos = planejarSaida(pdfs).nomes.flat();
		expect(todos).toHaveLength(21);
		expect(new Set(todos.map((n) => n.toLowerCase())).size).toBe(21);
	});

	it('recusa acima do limite antes de planejar', () => {
		expect(() => planejarSaida([{ nome: 'x.pdf', paginas: 301 }])).toThrow('máximo é 300');
	});
});

/** JPEG de verdade, feito pelo sharp (que não grava o segmento JFIF). */
async function jpegDeVerdade(w = 40, h = 30): Promise<Uint8Array> {
	const buf = await sharp({ create: { width: w, height: h, channels: 3, background: '#ff6f00' } }).jpeg().toBuffer();
	return new Uint8Array(buf);
}

describe('marcarDpi', () => {
	it('sem JFIF: insere um com o DPI, e a imagem continua abrindo igual', async () => {
		const original = await jpegDeVerdade();
		expect((await sharp(original).metadata()).density).toBe(72); // o padrão de quem não sabe
		const marcado = marcarDpi(original, 300);
		expect(marcado.length).toBe(original.length + 18);
		const meta = await sharp(marcado).metadata();
		expect(meta.density).toBe(300);
		expect([meta.width, meta.height]).toEqual([40, 30]);
		const { info } = await sharp(marcado).raw().toBuffer({ resolveWithObject: true });
		expect(info.width).toBe(40);
	});

	it('com JFIF: troca no lugar, sem mudar o tamanho', async () => {
		const comJfif = marcarDpi(await jpegDeVerdade(), 300);
		const tamanho = comJfif.length;
		const remarcado = marcarDpi(comJfif, 149.6);
		expect(remarcado).toBe(comJfif); // mesmo array
		expect(remarcado.length).toBe(tamanho);
		expect((await sharp(remarcado).metadata()).density).toBe(150);
	});

	it('JFIF do jeito que o canvas grava (sem unidade, 1:1) vira DPI', async () => {
		const base = await jpegDeVerdade();
		// FF D8 + APP0 JFIF 1.01 com unidade 0 e densidade 1×1, como sai do Chrome.
		const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
		const canvas = new Uint8Array(base.length + 18);
		canvas.set(base.subarray(0, 2));
		canvas.set(app0, 2);
		canvas.set(base.subarray(2), 20);
		const marcado = marcarDpi(canvas, 268.7);
		expect(marcado.length).toBe(canvas.length);
		expect([marcado[13], (marcado[14] << 8) | marcado[15], (marcado[16] << 8) | marcado[17]]).toEqual([1, 269, 269]);
		expect((await sharp(marcado).metadata()).density).toBe(269);
	});

	it('o que não é JPEG volta como veio', () => {
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
		expect(marcarDpi(png, 300)).toBe(png);
		expect(marcarDpi(new Uint8Array(), 300).length).toBe(0);
	});
});

/** O ZIP (ou outro Blob) como bytes, para o unzipSync e para ler os cabeçalhos. */
const bytesDe = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
/** Os bytes da saída, venha ela em `blob` (ZIP) ou em `bytes` (JPG solto). */
const bytesDaSaida = async (s: { bytes: Uint8Array; blob?: Blob }) => (s.blob ? bytesDe(s.blob) : s.bytes);

describe('crc32', () => {
	it('é o CRC-32 do ZIP', () => {
		expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
		expect(crc32(new Uint8Array())).toBe(0);
	});
});

describe('montarZip', () => {
	const img = (texto: string) => new TextEncoder().encode(texto);

	it('guarda as imagens sem comprimir, na ordem, com o conteúdo intacto', async () => {
		const imagens = [
			{ nome: 'b-pagina-01.jpg', bytes: img('primeira') },
			// O jeito do motor: a página vira Blob assim que fica pronta.
			paraOZip('a-pagina-01.jpg', img('segunda')),
			{ nome: '10.jpg', bytes: img('terceira') }
		];
		const blob = montarZip(imagens, new Date(2026, 11, 1, 14, 30, 10));
		expect(blob.type).toBe('application/zip');
		const zip = await bytesDe(blob);
		const lido = unzipSync(zip);
		expect(Object.keys(lido)).toEqual(['b-pagina-01.jpg', 'a-pagina-01.jpg', '10.jpg']);
		expect(new TextDecoder().decode(lido['a-pagina-01.jpg'])).toBe('segunda');

		// Cabeçalho local do primeiro arquivo: assinatura, método 0 (guardado) e sem data descriptor.
		const dv = new DataView(zip.buffer, zip.byteOffset);
		expect(dv.getUint32(0, true)).toBe(0x04034b50);
		expect(dv.getUint16(6, true) & 0x08).toBe(0); // tamanho no cabeçalho, não depois dos dados
		expect(dv.getUint16(8, true)).toBe(0);
		expect(dv.getUint32(14, true)).toBe(crc32(img('primeira')));
		expect(dv.getUint32(18, true)).toBe('primeira'.length); // tamanho comprimido = original
		// Data de hoje, não 1980: 01/12/2026 14:30:10.
		expect(dv.getUint16(12, true)).toBe(((2026 - 1980) << 9) | (12 << 5) | 1);
		expect(dv.getUint16(10, true)).toBe((14 << 11) | (30 << 5) | 5);
	});

	it('nome com acento sai marcado como UTF-8 (Windows e Mac mostram certo)', async () => {
		const zip = await bytesDe(montarZip([{ nome: 'Promoção-pagina-01.jpg', bytes: img('x') }]));
		const dv = new DataView(zip.buffer, zip.byteOffset);
		expect(dv.getUint16(6, true) & 0x800).toBe(0x800);
		expect(Object.keys(unzipSync(zip))).toEqual(['Promoção-pagina-01.jpg']);
	});

	it('nome repetido (até na caixa) não sobrescreve', async () => {
		const zip = await bytesDe(
			montarZip([
				{ nome: 'x.jpg', bytes: img('1') },
				paraOZip('X.jpg', img('2'))
			])
		);
		const lido = unzipSync(zip);
		expect(Object.keys(lido)).toEqual(['x.jpg', 'X (2).jpg']);
		expect(new TextDecoder().decode(lido['X (2).jpg'])).toBe('2');
	});
});

// ---- A conversão inteira, com um pdf.js de mentira --------------------------------------------

/** "PDF" que o motor de mentira entende: o cabeçalho de verdade e quantas páginas, de que tamanho. */
function pdfFalso(paginas: number, tamanho = A4): Uint8Array {
	return new TextEncoder().encode(`%PDF-1.7\n%paginas=${paginas};${tamanho.w}x${tamanho.h}\n%%EOF`);
}

type Opcoes = {
	/** Página (nome:número) cujo desenho falha com este erro. */
	falhar?: { em: string; erro: Error };
	/** Arquivo que não abre (com este erro). */
	naoAbre?: { nome: string; erro: Error };
	/** Bytes de cada JPEG de mentira (para o limite de saída). */
	tamanhoJpg?: number;
};

/** Motor que anota tudo o que abriu, desenhou e soltou. */
function motorFalso(op: Opcoes = {}) {
	const r = {
		abertos: [] as string[],
		fechados: [] as string[],
		paginas: [] as string[],
		limpas: [] as string[],
		desenhos: [] as { pagina: string; escala: number }[],
		canvasCriados: 0,
		canvasLiberados: 0,
		qualidades: [] as number[]
	};
	let id = 0;
	const motor: MotorPdf = {
		async abrirPdf(bytes, nome) {
			if (op.naoAbre?.nome === nome) throw op.naoAbre.erro;
			const [, qtd, w, h] = new TextDecoder().decode(bytes).match(/paginas=(\d+);([\d.]+)x([\d.]+)/) ?? [];
			const doc = `${nome}#${++id}`;
			r.abertos.push(doc);
			return {
				numPages: Number(qtd),
				__doc: doc,
				async getPage(n: number) {
					const chave = `${nome}:${n}`;
					r.paginas.push(chave);
					return {
						__chave: chave,
						getViewport: ({ scale }: { scale: number }) => ({ width: Number(w) * scale, height: Number(h) * scale }),
						cleanup: () => r.limpas.push(chave)
					};
				}
			} as unknown as PDFDocumentProxy;
		},
		fecharPdf(pdf) {
			r.fechados.push((pdf as unknown as { __doc: string }).__doc);
		},
		async desenharPagina(pagina, escala) {
			const chave = (pagina as unknown as { __chave: string }).__chave;
			r.desenhos.push({ pagina: chave, escala });
			if (op.falhar?.em === chave) throw op.falhar.erro;
			r.canvasCriados++;
			return { __chave: chave } as unknown as HTMLCanvasElement;
		},
		async canvasParaJpg(canvas, qualidade) {
			r.qualidades.push(qualidade);
			const chave = (canvas as unknown as { __chave: string }).__chave;
			// SOI + JFIF sem unidade (como o Chrome) + o nome da página + EOI.
			const corpo = new TextEncoder().encode(chave.padEnd(op.tamanhoJpg ?? 0, '.'));
			const jfif = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
			return new Blob([new Uint8Array([...jfif, ...corpo, 0xff, 0xd9])]);
		},
		liberarCanvas() {
			r.canvasLiberados++;
		}
	};
	/** Tudo que foi aberto foi fechado, e cada canvas e cada página foram soltos. */
	const tudoSolto = () => {
		expect([...r.fechados].sort()).toEqual([...r.abertos].sort());
		expect(r.canvasLiberados).toBe(r.canvasCriados);
		expect([...r.limpas].sort()).toEqual([...r.paginas].sort());
	};
	return { motor, r, tudoSolto };
}

const conteudo = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
const dpiDoJpg = (jpg: Uint8Array) => (jpg[14] << 8) | jpg[15];

describe('converterPdfs', () => {
	it('um PDF de 3 páginas: ZIP com as 3, na ordem, com DPI gravado; abre o PDF uma vez só', async () => {
		const { motor, r, tudoSolto } = motorFalso();
		const progresso: [number, number, string?][] = [];
		const saida = await converterPdfs(
			[{ nome: 'tabloide.pdf', bytes: pdfFalso(3) }],
			'normal',
			{ onProgresso: (f, t, e) => progresso.push([f, t, e]) },
			motor
		);
		expect(saida.nome).toBe('tabloide-jpg.zip');
		expect(saida.tipo).toBe('application/zip');
		const lido = unzipSync(await bytesDaSaida(saida));
		expect(Object.keys(lido)).toEqual(['tabloide-pagina-01.jpg', 'tabloide-pagina-02.jpg', 'tabloide-pagina-03.jpg']);
		expect(conteudo(lido['tabloide-pagina-02.jpg'])).toContain('tabloide.pdf:2');
		expect(dpiDoJpg(lido['tabloide-pagina-01.jpg'])).toBe(150);

		expect(r.abertos).toEqual(['tabloide.pdf#1']); // a contagem e o desenho usaram a mesma abertura
		expect(r.desenhos.map((d) => d.pagina)).toEqual(['tabloide.pdf:1', 'tabloide.pdf:2', 'tabloide.pdf:3']);
		expect(r.desenhos[0].escala).toBeCloseTo(150 / 72, 6);
		expect(r.qualidades).toEqual([0.85, 0.85, 0.85]);
		tudoSolto();

		expect(progresso).toEqual([
			[0, 1, 'Abrindo o PDF…'],
			[0, 3, 'Convertendo as páginas…'],
			[1, 3, 'Convertendo as páginas…'],
			[2, 3, 'Convertendo as páginas…'],
			[3, 3, 'Convertendo as páginas…'],
			[3, 3, 'Preparando o download…']
		]);
	});

	it('uma página só: devolve o JPG direto, sem ZIP', async () => {
		const { motor, tudoSolto } = motorFalso();
		const saida = await converterPdfs([{ nome: 'Convite.pdf', bytes: pdfFalso(1) }], 'alta', {}, motor);
		expect(saida.nome).toBe('Convite.jpg');
		expect(saida.tipo).toBe('image/jpeg');
		expect(saida.bytes[0]).toBe(0xff);
		expect(saida.bytes[1]).toBe(0xd8);
		expect(dpiDoJpg(saida.bytes)).toBe(300);
		tudoSolto();
	});

	it('na alta: 300 DPI no A4 e qualidade 0,92; página gigante desce até caber no teto', async () => {
		const { motor, r } = motorFalso();
		const gigante = { w: 2000, h: 3000 }; // ~70 × 106 cm
		await converterPdfs(
			[
				{ nome: 'a4.pdf', bytes: pdfFalso(1) },
				{ nome: 'painel.pdf', bytes: pdfFalso(1, gigante) }
			],
			'alta',
			{},
			motor
		);
		expect(r.desenhos[0].escala).toBeCloseTo(300 / 72, 6);
		expect(pixels(gigante, r.desenhos[1].escala)).toBeLessThanOrEqual(MAX_PIXELS_ALTA + 5000);
		expect(r.qualidades).toEqual([0.92, 0.92]);
	});

	it('vários PDFs: um ZIP só, na ordem dos arquivos, sem nome repetido; cada PDF fechado', async () => {
		const { motor, r, tudoSolto } = motorFalso();
		const etapas = new Set<string>();
		const saida = await converterPdfs(
			[
				{ nome: 'encarte.pdf', bytes: pdfFalso(2) },
				{ nome: 'Encarte.pdf', bytes: pdfFalso(1) },
				{ nome: 'capa.pdf', bytes: pdfFalso(1) }
			],
			'normal',
			{ onProgresso: (_f, _t, e) => e && etapas.add(e) },
			motor
		);
		expect(saida.nome).toBe('encarte-jpg.zip');
		expect(Object.keys(unzipSync(await bytesDaSaida(saida)))).toEqual([
			'encarte-pagina-01.jpg',
			'encarte-pagina-02.jpg',
			'Encarte (2)-pagina-01.jpg',
			'capa-pagina-01.jpg'
		]);
		// O primeiro abre uma vez; os outros, uma para contar e outra para desenhar.
		expect(r.abertos.map((d) => d.split('#')[0])).toEqual([
			'encarte.pdf',
			'Encarte.pdf',
			'capa.pdf',
			'Encarte.pdf',
			'capa.pdf'
		]);
		expect([...etapas]).toEqual([
			'Abrindo os PDFs…',
			'Convertendo as páginas…',
			'Convertendo encarte.pdf…',
			'Convertendo Encarte.pdf…',
			'Convertendo capa.pdf…',
			'Preparando o download…'
		]);
		tudoSolto();
	});

	it('acima do limite de páginas: recusa antes de desenhar qualquer página, e fecha tudo', async () => {
		const { motor, r, tudoSolto } = motorFalso();
		const conversao = converterPdfs(
			[
				{ nome: 'a.pdf', bytes: pdfFalso(200) },
				{ nome: 'b.pdf', bytes: pdfFalso(101) }
			],
			'normal',
			{},
			motor
		);
		await expect(conversao).rejects.toThrow('Os 2 PDFs somam 301 páginas, e o máximo é 300 de cada vez.');
		await expect(conversao).rejects.toBeInstanceOf(ErroArqx);
		expect(r.desenhos).toHaveLength(0);
		expect(r.paginas).toHaveLength(0);
		tudoSolto();
	});

	it('página que falha: erro de tela com o número da página e o arquivo; o resto é solto', async () => {
		const { motor, r, tudoSolto } = motorFalso({ falhar: { em: 'menu.pdf:2', erro: new Error('bad XRef') } });
		const conversao = converterPdfs([{ nome: 'menu.pdf', bytes: pdfFalso(3) }], 'normal', {}, motor);
		await expect(conversao).rejects.toMatchObject({
			name: 'ErroArqx',
			arquivo: 'menu.pdf',
			message: 'Não consegui converter a página 2 de "menu.pdf". O arquivo pode estar corrompido.'
		});
		expect(r.desenhos.map((d) => d.pagina)).toEqual(['menu.pdf:1', 'menu.pdf:2']);
		tudoSolto();
	});

	it('PDF que não abre (senha): o erro de abrirPdf passa como veio, e o que já abriu fecha', async () => {
		const senha = new ErroArqx('"b.pdf" pede senha para abrir. Tire a senha e tente de novo.', 'b.pdf');
		const { motor, r, tudoSolto } = motorFalso({ naoAbre: { nome: 'b.pdf', erro: senha } });
		const conversao = converterPdfs(
			[
				{ nome: 'a.pdf', bytes: pdfFalso(2) },
				{ nome: 'b.pdf', bytes: pdfFalso(2) }
			],
			'normal',
			{},
			motor
		);
		await expect(conversao).rejects.toBe(senha);
		expect(r.abertos).toHaveLength(1);
		tudoSolto();
	});

	it('cancelar no meio: para entre páginas com AbortError e solta tudo', async () => {
		const { motor, r, tudoSolto } = motorFalso();
		const controle = new AbortController();
		const conversao = converterPdfs(
			[{ nome: 'longo.pdf', bytes: pdfFalso(10) }],
			'normal',
			{ sinal: controle.signal, onProgresso: (feito) => feito === 3 && controle.abort() },
			motor
		);
		await expect(conversao).rejects.toMatchObject({ name: 'AbortError' });
		expect(r.desenhos).toHaveLength(3);
		tudoSolto();
	});

	it('já cancelado antes de começar: nem abre', async () => {
		const { motor, r } = motorFalso();
		const conversao = converterPdfs([{ nome: 'x.pdf', bytes: pdfFalso(2) }], 'normal', { sinal: AbortSignal.abort() }, motor);
		await expect(conversao).rejects.toMatchObject({ name: 'AbortError' });
		expect(r.abertos).toHaveLength(0);
	});

	it('saída grande demais: para com aviso (na alta, sugere a normal) em vez de derrubar a aba', async () => {
		// Cada JPEG de mentira com ~800 KB e limite de 2 MB: a terceira página passa.
		const { motor, r, tudoSolto } = motorFalso({ tamanhoJpg: 800_000 });
		const conversao = converterPdfs([{ nome: 'x.pdf', bytes: pdfFalso(10) }], 'alta', {}, motor, 2 * 1024 * 1024);
		await expect(conversao).rejects.toThrow(
			'As imagens passaram de 2 MB e o navegador pode travar. Use a qualidade normal ou converta menos páginas de cada vez.'
		);
		expect(r.desenhos).toHaveLength(3);
		tudoSolto();
	});

	it('sem memória ao gerar o JPEG: mensagem com o que fazer', async () => {
		const { motor, tudoSolto } = motorFalso();
		motor.canvasParaJpg = async () => {
			throw new RangeError('Array buffer allocation failed');
		};
		await expect(converterPdfs([{ nome: 'x.pdf', bytes: pdfFalso(2) }], 'normal', {}, motor)).rejects.toThrow(
			'O navegador ficou sem memória na página 1 de "x.pdf". Converta menos páginas de cada vez.'
		);
		tudoSolto();
	});

	it('o que não é PDF nem chega a abrir', async () => {
		const { motor, r } = motorFalso();
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
		await expect(converterPdfs([{ nome: 'foto.pdf', bytes: png }], 'normal', {}, motor)).rejects.toThrow(
			'"foto.pdf" é PNG. Aqui entra só PDF.'
		);
		await expect(converterPdfs([{ nome: 'vazio.pdf', bytes: new Uint8Array() }], 'normal', {}, motor)).rejects.toThrow(
			'"vazio.pdf" está vazio.'
		);
		await expect(converterPdfs([], 'normal', {}, motor)).rejects.toThrow('Escolha pelo menos um PDF.');
		expect(r.abertos).toHaveLength(0);
	});

	it('o limite de saída padrão é 1 GB', () => {
		expect(LIMITE_DA_SAIDA).toBe(1024 ** 3);
	});
});

describe('erroDaPagina', () => {
	it('ErroArqx e cancelamento passam como vieram', () => {
		const pronto = new ErroArqx('O navegador não conseguiu gerar a imagem.');
		expect(erroDaPagina(pronto, 'x.pdf', 1, 'normal')).toBe(pronto);
		const cancelado = new DOMException('parou', 'AbortError');
		expect(erroDaPagina(cancelado, 'x.pdf', 1, 'normal')).toBe(cancelado);
	});

	it('falta de memória na alta sugere a normal', () => {
		const e = erroDaPagina(new RangeError('x'), 'x.pdf', 4, 'alta') as ErroArqx;
		expect(e.message).toBe(
			'O navegador ficou sem memória na página 4 de "x.pdf". Use a qualidade normal ou converta menos páginas de cada vez.'
		);
		expect(e.arquivo).toBe('x.pdf');
	});
});

describe('cederAVez', () => {
	it('devolve a vez e segue', async () => {
		let andou = false;
		const espera = cederAVez().then(() => (andou = true));
		expect(andou).toBe(false);
		await espera;
		expect(andou).toBe(true);
	});
});
