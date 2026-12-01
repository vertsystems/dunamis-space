// ARQx — refazer foto cinza e CMYK em JavaScript puro: abrir o JPEG (com o decodificador do
// pdf.js), reduzir e gravar de novo, sem converter a cor (ver o topo de comprimir.ts).
//
// Mora à parte, sem importar nada, para rodar também dentro do worker (fotoCmyk.worker.ts): numa
// foto CMYK de 3000 × 2250 são uns 0,7 s de JavaScript seguido, e um catálogo com 16 delas deixava
// a tela parada 10 s (medido no Chrome em 01/12/2026). No worker, a tela segue respondendo.

/** O JpegImage do pdf.js (pdf.image_decoders), que não publica tipos. */
export type DecodificadorJpeg = {
	width: number;
	height: number;
	numComponents: number;
	parse(dados: Uint8Array): void;
	getData(o: { width: number; height: number; forceRGB: boolean; isSourcePDF: boolean }): Uint8Array | Uint8ClampedArray;
};
export type ClasseJpegImage = new (o?: { colorTransform?: number }) => DecodificadorJpeg;
export type ModuloDecodificadores = {
	JpegImage: ClasseJpegImage;
	setVerbosityLevel?: (nivel: number) => void;
};

/** Os valores gravados no JPEG (cinza ou CMYK; YCCK já volta CMYK), sem aplicar o /Decode. */
export function decodificarJpeg(
	JpegImage: ClasseJpegImage,
	bytes: Uint8Array,
	largura: number,
	altura: number,
	canais: number,
	transformacao?: number
): Uint8Array | null {
	const jpeg = new JpegImage(transformacao === undefined ? undefined : { colorTransform: transformacao });
	jpeg.parse(bytes);
	if (jpeg.width !== largura || jpeg.height !== altura || jpeg.numComponents !== canais) return null;
	const px = jpeg.getData({ width: largura, height: altura, forceRGB: false, isSourcePDF: true });
	return px.length === largura * altura * canais ? new Uint8Array(px.buffer, px.byteOffset, px.length) : null;
}

/** Uma foto cinza ou CMYK para refazer: o JPEG de dentro do PDF ou os pixels já abertos. */
export type PedidoFoto = {
	origem: 'jpeg' | 'pixels';
	dados: Uint8Array;
	largura: number;
	altura: number;
	canais: 1 | 4;
	/** O /ColorTransform do PDF, quando há (só vale para JPEG sem o marcador Adobe). */
	transformacao?: number;
	alvo: { largura: number; altura: number };
	qualidade: number;
};

/** Abre (se for JPEG), reduz e grava o JPEG novo. null quando a foto não é o que o PDF diz. */
export function refazerFoto(p: PedidoFoto, JpegImage: ClasseJpegImage): Uint8Array | null {
	const pixels =
		p.origem === 'jpeg' ? decodificarJpeg(JpegImage, p.dados, p.largura, p.altura, p.canais, p.transformacao) : p.dados;
	if (!pixels || pixels.length !== p.largura * p.altura * p.canais) return null;
	const menor = reduzirPixels(pixels, p.largura, p.altura, p.canais, p.alvo.largura, p.alvo.altura);
	return codificarJpeg(menor, p.alvo.largura, p.alvo.altura, p.canais, p.qualidade);
}

// ---- Reduzir e gravar JPEG em JavaScript (cinza e CMYK) -----------------------------------------

/**
 * Reduz a imagem pela média da área: cada pixel novo é a média exata do pedaço da imagem antiga
 * que ele cobre (com peso para os pixels cortados na borda). É o jeito que não serrilha nem
 * perde detalhe fino ao reduzir. Lê uma linha antiga por vez: a memória fica em uma linha nova.
 */
export function reduzirPixels(px: Uint8Array, w: number, h: number, canais: number, nw: number, nh: number): Uint8Array {
	if (nw === w && nh === h) return px;
	const horizontal = pesosDaReducao(w, nw);
	const vertical = pesosDaReducao(h, nh);
	const saida = new Uint8ClampedArray(nw * nh * canais);
	const linha = new Float32Array(nw * canais); // a linha antiga já reduzida na horizontal
	const soma = new Float32Array(nw * canais);
	let linhaPronta = -1;
	for (let oy = 0; oy < nh; oy++) {
		soma.fill(0);
		for (let k = vertical.inicio[oy]; k < vertical.inicio[oy + 1]; k++) {
			const y = vertical.pos[k];
			if (y !== linhaPronta) {
				const base = y * w * canais;
				for (let ox = 0, o = 0; ox < nw; ox++) {
					for (let c = 0; c < canais; c++, o++) {
						let s = 0;
						for (let j = horizontal.inicio[ox]; j < horizontal.inicio[ox + 1]; j++) {
							s += px[base + horizontal.pos[j] * canais + c] * horizontal.peso[j];
						}
						linha[o] = s;
					}
				}
				linhaPronta = y;
			}
			const p = vertical.peso[k];
			for (let i = 0; i < soma.length; i++) soma[i] += linha[i] * p;
		}
		saida.set(soma, oy * nw * canais); // o Uint8ClampedArray arredonda e prende entre 0 e 255
	}
	return new Uint8Array(saida.buffer);
}

/** Para cada pixel novo: quais pixels antigos ele cobre e com que peso (somando 1). */
function pesosDaReducao(n: number, nn: number): { inicio: Int32Array; pos: Int32Array; peso: Float32Array } {
	const passo = n / nn;
	const inicio = new Int32Array(nn + 1);
	const pos: number[] = [];
	const peso: number[] = [];
	for (let o = 0; o < nn; o++) {
		inicio[o] = pos.length;
		const de = o * passo;
		const ate = Math.min(n, de + passo);
		for (let x = Math.floor(de); x < Math.ceil(ate); x++) {
			const cobre = Math.min(ate, x + 1) - Math.max(de, x);
			if (cobre > 1e-9) {
				pos.push(x);
				peso.push(cobre / passo);
			}
		}
	}
	inicio[nn] = pos.length;
	return { inicio, pos: Int32Array.from(pos), peso: Float32Array.from(peso) };
}

// Codificador de JPEG "baseline", o formato que todo leitor abre: DCT em blocos de 8 × 8 (a versão
// rápida de Arai, Agui e Nakajima, a mesma do libjpeg), tabela de quantização padrão da norma
// (anexo K) ajustada pela qualidade como no libjpeg, e as tabelas de Huffman padrão. Os canais vão
// sem conversão de cor e sem subamostragem: o que entra é o que o leitor recebe de volta. O CMYK
// leva o marcador Adobe (sem transformação), o jeito que o Acrobat e o Illustrator gravam.

const ZIGZAG = Uint8Array.from([
	0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21,
	28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54,
	47, 55, 62, 63
]);
const QUANTIZACAO_PADRAO = [
	16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51,
	87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101,
	72, 92, 95, 98, 112, 100, 103, 99
];
const DC_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const DC_VALORES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const AC_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const AC_VALORES = [
	0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07, 0x22, 0x71, 0x14,
	0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0, 0x24, 0x33, 0x62, 0x72, 0x82, 0x09,
	0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28, 0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a,
	0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65,
	0x66, 0x67, 0x68, 0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88,
	0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xa8, 0xa9,
	0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca,
	0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea,
	0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8, 0xf9, 0xfa
];
/** Fatores de escala da DCT rápida (a saída dela vem multiplicada por eles). */
const ESCALA_AAN = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.5411961, 0.275899379];

type TabelaHuffman = { codigo: Uint16Array; tamanho: Uint8Array };

function tabelaHuffman(bits: number[], valores: number[]): TabelaHuffman {
	const codigo = new Uint16Array(256);
	const tamanho = new Uint8Array(256);
	let c = 0;
	let k = 0;
	for (let comprimento = 1; comprimento <= 16; comprimento++) {
		for (let i = 0; i < bits[comprimento - 1]; i++, k++, c++) {
			codigo[valores[k]] = c;
			tamanho[valores[k]] = comprimento;
		}
		c <<= 1;
	}
	return { codigo, tamanho };
}

/** Bytes que crescem sozinhos, com escrita de bits (e o 0x00 depois de todo 0xFF nos dados). */
class Gravador {
	private bytes: Uint8Array;
	private n = 0;
	private acumulado = 0;
	private bitsAcumulados = 0;
	constructor(tamanhoInicial: number) {
		this.bytes = new Uint8Array(Math.max(1024, tamanhoInicial));
	}
	byte(b: number): void {
		if (this.n === this.bytes.length) {
			const maior = new Uint8Array(this.bytes.length * 2);
			maior.set(this.bytes);
			this.bytes = maior;
		}
		this.bytes[this.n++] = b;
	}
	palavra(v: number): void {
		this.byte(v >> 8);
		this.byte(v & 0xff);
	}
	lista(v: ArrayLike<number>): void {
		for (let i = 0; i < v.length; i++) this.byte(v[i]);
	}
	bits(valor: number, quantos: number): void {
		this.acumulado = (this.acumulado << quantos) | (valor & ((1 << quantos) - 1));
		this.bitsAcumulados += quantos;
		while (this.bitsAcumulados >= 8) {
			this.bitsAcumulados -= 8;
			const b = (this.acumulado >> this.bitsAcumulados) & 0xff;
			this.byte(b);
			if (b === 0xff) this.byte(0);
		}
		this.acumulado &= (1 << this.bitsAcumulados) - 1;
	}
	/** Completa o último byte com bits 1, como pede a norma. */
	fecharBits(): void {
		if (this.bitsAcumulados) this.bits((1 << (8 - this.bitsAcumulados)) - 1, 8 - this.bitsAcumulados);
	}
	resultado(): Uint8Array {
		return this.bytes.slice(0, this.n);
	}
}

/** DCT 8 × 8 no lugar (linhas e depois colunas). Ver o jfdctflt.c do libjpeg. */
function dct(d: Float32Array): void {
	for (let passo = 0; passo < 2; passo++) {
		const salto = passo === 0 ? 1 : 8; // entre elementos da mesma linha (ou coluna)
		const proxima = passo === 0 ? 8 : 1; // entre uma linha (ou coluna) e a seguinte
		for (let i = 0, b = 0; i < 8; i++, b += proxima) {
			const i0 = b, i1 = b + salto, i2 = b + 2 * salto, i3 = b + 3 * salto;
			const i4 = b + 4 * salto, i5 = b + 5 * salto, i6 = b + 6 * salto, i7 = b + 7 * salto;
			const t0 = d[i0] + d[i7], t7 = d[i0] - d[i7];
			const t1 = d[i1] + d[i6], t6 = d[i1] - d[i6];
			const t2 = d[i2] + d[i5], t5 = d[i2] - d[i5];
			const t3 = d[i3] + d[i4], t4 = d[i3] - d[i4];
			// Parte par
			const t10 = t0 + t3, t13 = t0 - t3, t11 = t1 + t2, t12 = t1 - t2;
			d[i0] = t10 + t11;
			d[i4] = t10 - t11;
			const z1 = (t12 + t13) * 0.707106781;
			d[i2] = t13 + z1;
			d[i6] = t13 - z1;
			// Parte ímpar
			const s10 = t4 + t5, s11 = t5 + t6, s12 = t6 + t7;
			const z5 = (s10 - s12) * 0.382683433;
			const z2 = 0.5411961 * s10 + z5;
			const z4 = 1.306562965 * s12 + z5;
			const z3 = s11 * 0.707106781;
			const z11 = t7 + z3, z13 = t7 - z3;
			d[i5] = z13 + z2;
			d[i3] = z13 - z2;
			d[i1] = z11 + z4;
			d[i7] = z11 - z4;
		}
	}
}

/** Quantos bits o valor ocupa (a "categoria" do JPEG). */
function categoria(v: number): number {
	let a = v < 0 ? -v : v;
	let n = 0;
	while (a) {
		n++;
		a >>= 1;
	}
	return n;
}

/**
 * Grava um JPEG cinza (1 canal) ou CMYK (4 canais) a partir dos valores crus, intercalados por
 * pixel. Qualidade de 0 a 1, na mesma escala do canvas e do libjpeg.
 */
export function codificarJpeg(px: Uint8Array, w: number, h: number, canais: 1 | 4, qualidade: number): Uint8Array {
	const q = Math.min(100, Math.max(1, Math.round(qualidade * 100)));
	const escala = q < 50 ? 5000 / q : 200 - q * 2;
	const quant = QUANTIZACAO_PADRAO.map((v) => Math.min(255, Math.max(1, Math.floor((v * escala + 50) / 100))));
	// Divisor de cada coeficiente: a quantização e a escala da DCT rápida juntas.
	const fator = new Float32Array(64);
	for (let i = 0; i < 64; i++) fator[i] = 1 / (quant[i] * ESCALA_AAN[i >> 3] * ESCALA_AAN[i & 7] * 8);
	const dc = tabelaHuffman(DC_BITS, DC_VALORES);
	const ac = tabelaHuffman(AC_BITS, AC_VALORES);

	const g = new Gravador((w * h * canais) / 4);
	g.palavra(0xffd8);
	if (canais === 4) {
		g.palavra(0xffee); // APP14 Adobe, versão 100, sem transformação de cor
		g.palavra(14);
		g.lista([0x41, 0x64, 0x6f, 0x62, 0x65, 0, 100, 0, 0, 0, 0, 0]);
	} else {
		g.palavra(0xffe0); // APP0 JFIF 1.1, sem resolução
		g.palavra(16);
		g.lista([0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
	}
	g.palavra(0xffdb); // tabela de quantização, na ordem em zigue-zague
	g.palavra(67);
	g.byte(0);
	for (let i = 0; i < 64; i++) g.byte(quant[ZIGZAG[i]]);
	g.palavra(0xffc0); // quadro baseline: 8 bits, todos os canais na resolução cheia, tabela 0
	g.palavra(8 + 3 * canais);
	g.byte(8);
	g.palavra(h);
	g.palavra(w);
	g.byte(canais);
	for (let c = 0; c < canais; c++) g.lista([c + 1, 0x11, 0]);
	g.palavra(0xffc4); // as duas tabelas de Huffman
	g.palavra(2 + 17 + DC_VALORES.length + 17 + AC_VALORES.length);
	g.byte(0x00);
	g.lista(DC_BITS);
	g.lista(DC_VALORES);
	g.byte(0x10);
	g.lista(AC_BITS);
	g.lista(AC_VALORES);
	g.palavra(0xffda); // início dos dados
	g.palavra(6 + 2 * canais);
	g.byte(canais);
	for (let c = 0; c < canais; c++) g.lista([c + 1, 0]);
	g.lista([0, 63, 0]);

	const bloco = new Float32Array(64);
	const anterior = new Int32Array(canais); // o DC vai como diferença do bloco anterior do canal
	for (let by = 0; by < h; by += 8) {
		for (let bx = 0; bx < w; bx += 8) {
			for (let c = 0; c < canais; c++) {
				// O bloco que passa da borda repete o último pixel (não cria borda escura).
				for (let y = 0; y < 8; y++) {
					const linha = Math.min(by + y, h - 1) * w;
					for (let x = 0; x < 8; x++) bloco[y * 8 + x] = px[(linha + Math.min(bx + x, w - 1)) * canais + c] - 128;
				}
				dct(bloco);
				// Os limites do baseline de 8 bits (11 bits no DC, 10 no AC): o arredondamento da DCT
				// rápida pode passar um nadinha num xadrez preto e branco em qualidade máxima.
				const dcAtual = Math.max(-1024, Math.min(1023, Math.round(bloco[0] * fator[0])));
				const diferenca = dcAtual - anterior[c];
				anterior[c] = dcAtual;
				const cat = categoria(diferenca);
				g.bits(dc.codigo[cat], dc.tamanho[cat]);
				if (cat) g.bits(diferenca < 0 ? diferenca + (1 << cat) - 1 : diferenca, cat);
				let zeros = 0;
				for (let i = 1; i < 64; i++) {
					const k = ZIGZAG[i];
					const v = Math.max(-1023, Math.min(1023, Math.round(bloco[k] * fator[k])));
					if (v === 0) {
						zeros++;
						continue;
					}
					for (; zeros > 15; zeros -= 16) g.bits(ac.codigo[0xf0], ac.tamanho[0xf0]);
					const s = categoria(v);
					const simbolo = (zeros << 4) | s;
					g.bits(ac.codigo[simbolo], ac.tamanho[simbolo]);
					g.bits(v < 0 ? v + (1 << s) - 1 : v, s);
					zeros = 0;
				}
				if (zeros) g.bits(ac.codigo[0x00], ac.tamanho[0x00]); // fim de bloco
			}
		}
	}
	g.fecharBits();
	g.palavra(0xffd9);
	return g.resultado();
}
