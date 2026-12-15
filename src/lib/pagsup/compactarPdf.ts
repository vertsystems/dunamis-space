// Pag's Up — compacta o PDF de uma NF ou recibo antes de subir.
//
// O teto é 250 KB por arquivo (o bucket recusa acima disso, ver as migrations
// 0069, 0071 e 0118). Uma NF eletrônica costuma chegar entre 30 e 150 KB; um
// recibo fotografado e salvo em PDF, com 1 a 5 MB. A compactação tenta, nesta
// ordem:
//
// 1. VETOR — o PDF como veio, regravado sem metadados e com os objetos em
//    streams comprimidos. O texto continua texto (dá para copiar a chave de
//    acesso, buscar o CNPJ). Se couber, fica este.
// 2. DIGITALIZADO EM COR — cada página vira imagem, e carimbo, assinatura em
//    azul e logotipo continuam com a cor. Antes, a foto de papel é limpa (o
//    papel fica branco, sem sombra nem amarelado), o que deixa a leitura melhor
//    e o arquivo menor. São dois jeitos de guardar, e vale o primeiro que couber:
//    - FOTO: um JPEG colorido da página. Fiel em qualquer conteúdo, mas pesado
//      em página cheia de texto.
//    - CAMADAS: a letra fica numa imagem nítida de 16 ou 4 tons (a que pesa
//      pouco) e a cor vem de uma imagem pequena por baixo. O PDF junta as duas
//      (modo de mesclagem Luminosity): a luz de uma, a cor da outra. É o que
//      deixa uma página densa colorida caber em 250 KB com a letra nítida.
// 3. PRETO E BRANCO — só quando nada disso cabe (PDF de várias páginas): 1 bit,
//    como um fax, baixando a resolução.
//
//    Até 09/10/2026 era só preto e branco, com teto de 50 KB. Até 15/12/2026,
//    quatro tons de cinza com teto de 70 KB, sem cor: a letra saía posterizada
//    e, quando não cabia, serrilhada. O Bruno pediu 250 KB com cor.
//
// Se nem a 85 DPI em preto e branco couber (PDF com muitas páginas), o envio é
// recusado com a explicação: abaixo disso o texto miúdo de uma NF deixa de ser
// legível.
//
// A limpeza do fundo, os tons (quantizar) e a montagem do PDF são funções puras,
// testadas em compactarPdf.test.ts. A leitura e a renderização das páginas usam
// o pdf.js e um <canvas>, então só rodam no navegador.

import type { PDFDocumentProxy } from 'pdfjs-dist';
import { formatarBytes } from './documentos';

export { formatarBytes };

/** Tamanho máximo de um PDF de NF/recibo, em bytes. Igual ao do bucket. */
export const LIMITE_DOC = 250 * 1024;

/**
 * Uma tentativa da versão digitalizada:
 * - foto: JPEG colorido da página inteira;
 * - camadas: imagem nítida de 4 ou 16 tons, com a cor numa imagem pequena por baixo;
 * - cinza: sem cor, 1 bit (preto e branco puro) ou 2 (quatro tons).
 */
export type Etapa =
	| { dpi: number; tipo: 'foto'; /** Qualidade do JPEG, de 0 a 1. */ qualidade: number }
	| { dpi: number; tipo: 'camadas'; bpc: 2 | 4 }
	| { dpi: number; tipo: 'cinza'; bpc: 1 | 2 };

/**
 * As tentativas da versão digitalizada, da melhor qualidade para a menor que
 * ainda se lê. Vale a primeira que couber no limite.
 *
 * A foto vem antes das camadas na mesma resolução quando é de qualidade alta
 * (serve para qualquer conteúdo); as camadas vêm antes da foto de qualidade
 * menor, porque em texto a letra delas é mais nítida. Página que é mais foto do
 * que texto não cabe em camadas (o grão não comprime) e acaba numa foto.
 */
export const ETAPAS: readonly Etapa[] = [
	{ dpi: 200, tipo: 'foto', qualidade: 0.85 },
	{ dpi: 200, tipo: 'camadas', bpc: 4 },
	{ dpi: 200, tipo: 'foto', qualidade: 0.7 },
	{ dpi: 200, tipo: 'camadas', bpc: 2 },
	{ dpi: 170, tipo: 'foto', qualidade: 0.7 },
	{ dpi: 150, tipo: 'foto', qualidade: 0.7 },
	{ dpi: 170, tipo: 'camadas', bpc: 2 },
	{ dpi: 150, tipo: 'camadas', bpc: 2 },
	{ dpi: 200, tipo: 'cinza', bpc: 1 },
	{ dpi: 150, tipo: 'cinza', bpc: 1 },
	{ dpi: 120, tipo: 'cinza', bpc: 1 },
	{ dpi: 100, tipo: 'cinza', bpc: 1 },
	{ dpi: 85, tipo: 'cinza', bpc: 1 }
];

/**
 * Teto de pixels por página, em qualquer resolução: o que cabe na memória de
 * um celular sem travar a aba.
 */
const MAX_PIXELS = 8_000_000;

/** Área de uma folha A4, em polegadas quadradas, com 15% de folga. */
const AREA_A4 = 8.27 * 11.69 * 1.15;

/**
 * Teto de pixels de uma página numa resolução: o de uma folha A4. Uma foto
 * colada no PDF no tamanho original vira uma "página" de mais de um metro, e
 * sem o teto ela sairia com os mesmos 8 milhões de pixels em todas as etapas —
 * baixar a resolução não diminuiria nada.
 */
export function tetoDePixels(dpi: number): number {
	return Math.min(MAX_PIXELS, Math.round(AREA_A4 * dpi * dpi));
}

/** Acima disto nem tenta: não há resolução legível que caiba no limite. */
const MAX_PAGINAS = 12;

/** Um PDF maior que isto quase certamente não é uma NF (e travaria a aba). */
const MAX_ENTRADA = 25 * 1024 * 1024;

/**
 * Erro com mensagem pronta para mostrar a quem enviou. Reconhecido pelo nome,
 * não por instanceof: este módulo é importado sob demanda, e quem trata o erro
 * não precisa carregá-lo só para comparar a classe.
 */
export class ErroDocumento extends Error {
	constructor(mensagem: string) {
		super(mensagem);
		this.name = 'ErroDocumento';
	}
}

export type ResultadoCompactacao = {
	bytes: Uint8Array;
	/** Tamanho do arquivo como chegou. */
	original: number;
	/** vetor = texto preservado; digitalizado = páginas viraram imagem. */
	modo: 'vetor' | 'digitalizado';
	/** Como a página foi guardada, quando digitalizado (ver Etapa). */
	tipo?: Etapa['tipo'];
	/** Resolução usada, quando digitalizado. */
	dpi?: number;
	/** Foto: a qualidade do JPEG. */
	qualidade?: number;
	/** Camadas e cinza: os bits por pixel da imagem nítida. */
	bpc?: Bpc;
};

/** O arquivo começa como PDF? (A extensão e o tipo do navegador mentem.) */
export function ehPdf(bytes: Uint8Array): boolean {
	// A especificação aceita lixo antes do cabeçalho; os leitores procuram nos
	// primeiros 1024 bytes, então aqui também.
	const ini = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
	return ini.includes('%PDF-');
}

// ---- Limpeza e tons ------------------------------------------------------

/** Abaixo disto é tinta sempre — logotipo, tarja, carimbo cheio. */
const PRETO_ABSOLUTO = 80;
/**
 * Brilho em relação ao papel (255 = papel) a partir do qual o pixel é papel, e
 * abaixo do qual é tinta pura. Entre os dois fica a borda da letra, que nos
 * tons de cinza vira cinza (é o que deixa o traço liso em vez de serrilhado).
 */
const PAPEL = 220;
const TINTA = 100;
/** No preto e branco puro, o corte entre tinta e papel. */
const CORTE_1BIT = 200;

/** Luminância de cada pixel (0 = preto, 255 = branco). Transparente conta como papel. */
function luminancia(rgba: Uint8ClampedArray | Uint8Array, n: number): Uint8Array {
	const lum = new Uint8Array(n);
	for (let i = 0, j = 0; i < n; i++, j += 4) {
		const a = rgba[j + 3];
		const y = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
		lum[i] = a === 255 ? y : 255 - (((255 - y) * a) >> 8);
	}
	return lum;
}

/**
 * Tira a iluminação da página: divide cada pixel pelo brilho do PAPEL ao redor,
 * de modo que o papel vira 255 em qualquer canto — na sombra da mão, no
 * amarelado do scanner — e a tinta fica escura na mesma proporção.
 *
 * O brilho do papel é o trecho mais claro de cada bloco (~1/24 do lado maior),
 * espalhado para os blocos vizinhos e interpolado entre eles. "Trecho", e não
 * pixel: mede-se a média de quadradinhos de 4×4, porque numa foto o pixel mais
 * claro é ruído, e um papel medido alto demais faz o papel de verdade parecer
 * sujo (pontinhos que incham o arquivo).
 *
 * Comparar com o papel, e não com a média da vizinhança, é o que não afina o
 * texto onde ele é denso: num parágrafo cheio a média escurece, e a borda das
 * letras sumia.
 */
export function normalizarFundo(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
	const n = w * h;
	const lum = luminancia(rgba, n);

	const bloco = Math.max(8, Math.round(Math.max(w, h) / 24));
	const bw = Math.ceil(w / bloco);
	const bh = Math.ceil(h / bloco);

	// Média de cada quadradinho de 4×4…
	const Q = 4;
	const qw = Math.ceil(w / Q);
	const qh = Math.ceil(h / Q);
	const somaQ = new Uint32Array(qw * qh);
	const qtdQ = new Uint16Array(qw * qh);
	for (let y = 0; y < h; y++) {
		const qy = ((y / Q) | 0) * qw;
		for (let x = 0; x < w; x++) {
			const k = qy + ((x / Q) | 0);
			somaQ[k] += lum[y * w + x];
			qtdQ[k]++;
		}
	}
	// …e o quadradinho mais claro de cada bloco.
	const maxBloco = new Uint8Array(bw * bh);
	for (let qy = 0; qy < qh; qy++) {
		const by = (((qy * Q) / bloco) | 0) * bw;
		for (let qx = 0; qx < qw; qx++) {
			const k = qy * qw + qx;
			const media = (somaQ[k] / qtdQ[k]) | 0;
			const b = by + (((qx * Q) / bloco) | 0);
			if (media > maxBloco[b]) maxBloco[b] = media;
		}
	}
	// Um bloco todo coberto de tinta (logo, tarja) não tem papel para medir:
	// herda o papel mais claro dos vizinhos.
	const papel = new Float32Array(bw * bh);
	for (let by = 0; by < bh; by++) {
		for (let bx = 0; bx < bw; bx++) {
			let m = 0;
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					const yy = by + dy, xx = bx + dx;
					if (yy >= 0 && yy < bh && xx >= 0 && xx < bw) m = Math.max(m, maxBloco[yy * bw + xx]);
				}
			}
			// Papel escuro demais é sinal de página toda escura: não "clareia" o nada.
			papel[by * bw + bx] = Math.max(m, 96);
		}
	}

	const out = new Uint8Array(n);
	for (let y = 0; y < h; y++) {
		// Interpolação bilinear entre os centros dos blocos.
		const fy = Math.min(Math.max((y + 0.5) / bloco - 0.5, 0), bh - 1);
		const y0 = fy | 0, y1 = Math.min(y0 + 1, bh - 1), ty = fy - y0;
		for (let x = 0; x < w; x++) {
			const fx = Math.min(Math.max((x + 0.5) / bloco - 0.5, 0), bw - 1);
			const x0 = fx | 0, x1 = Math.min(x0 + 1, bw - 1), tx = fx - x0;
			const p =
				(papel[y0 * bw + x0] * (1 - tx) + papel[y0 * bw + x1] * tx) * (1 - ty) +
				(papel[y1 * bw + x0] * (1 - tx) + papel[y1 * bw + x1] * tx) * ty;
			const v = lum[y * w + x];
			out[y * w + x] = v < PRETO_ABSOLUTO ? 0 : Math.min(255, Math.round((v * 255) / p));
		}
	}
	return out;
}

// ---- Limpeza em cor ------------------------------------------------------

/** A partir daqui, nos três canais, o trecho já é branco de tela (margem, PDF digital). */
const BRANCO_PURO = 250;
/** Papel fotografado: claro o bastante e sem cor forte (amarelado e azulado passam). */
const PAPEL_LUM_MIN = 110;
const PAPEL_SATURACAO_MAX = 80;
/** Quadradinho com mais variação de luz que isto tem borda de letra dentro: não serve para medir papel. */
const PAPEL_VARIACAO_MAX = 48;
/** O bloco mede o próprio papel se ele tiver ao menos esta parte da luz do vizinho mais claro. */
const PAPEL_PROPRIO = 0.8;
/** A foto só é limpa se ao menos esta parte da página for papel fotografado. */
const PAPEL_MINIMO = 0.25;
/** Página com esta parte de trechos perfeitamente lisos é digital, não foto. */
const LISO_DIGITAL = 0.6;
/**
 * Em relação ao papel (1 = papel): acima do ponto branco vira branco puro (some
 * o grão e a textura do papel) e abaixo do ponto preto vira preto (a tinta de
 * uma foto é cinza-escura, não preta).
 */
const PONTO_BRANCO = 0.88;
const PONTO_PRETO = 0.08;

/**
 * Limpa a foto de um papel SEM tirar a cor: divide cada canal pela cor do papel
 * ao redor, de modo que o papel vira branco em qualquer canto (na sombra da
 * mão, no amarelado da lâmpada) e a tinta fica com a cor dela — a caneta azul
 * continua azul, o carimbo vermelho continua vermelho.
 *
 * Altera `rgba` no lugar e devolve true. Devolve false, sem tocar em nada,
 * quando a página não é foto de papel:
 * - PDF digital ou captura de tela (a maior parte dos trechos é perfeitamente
 *   lisa): já está limpo, e "clarear" apagaria um fundo cinza ou pastel;
 * - página escura ou toda colorida (modo escuro, faixa de cor): não há papel
 *   para medir, e dividir pela cor do fundo trocaria as cores.
 *
 * A cor do papel é medida como em normalizarFundo (o trecho mais claro de cada
 * bloco), com duas diferenças: bloco que não parece papel (faixa colorida,
 * mesa, logotipo) não é medido e herda dos vizinhos; e a margem branca da
 * página não empresta o branco dela à foto ao lado, o que deixaria a borda da
 * foto cinza.
 */
export function limparPapelCor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): boolean {
	const bloco = Math.max(8, Math.round(Math.max(w, h) / 24));
	const bw = Math.ceil(w / bloco);
	const bh = Math.ceil(h / bloco);
	const nb = bw * bh;

	// Soma de cada canal em quadradinhos de 4×4, e a variação da luz dentro deles.
	const Q = 4;
	const qw = Math.ceil(w / Q);
	const qh = Math.ceil(h / Q);
	const nq = qw * qh;
	const sr = new Uint32Array(nq), sg = new Uint32Array(nq), sb = new Uint32Array(nq);
	const qtd = new Uint16Array(nq);
	const minL = new Uint8Array(nq).fill(255), maxL = new Uint8Array(nq);
	for (let y = 0, j = 0; y < h; y++) {
		const qy = ((y / Q) | 0) * qw;
		for (let x = 0; x < w; x++, j += 4) {
			const k = qy + ((x / Q) | 0);
			const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
			sr[k] += r;
			sg[k] += g;
			sb[k] += b;
			qtd[k]++;
			const l = (r * 77 + g * 150 + b * 29) >> 8;
			if (l < minL[k]) minL[k] = l;
			if (l > maxL[k]) maxL[k] = l;
		}
	}

	// O quadradinho mais claro de cada bloco, com a cor dele. Em separado, o
	// mais claro que é papel FOTOGRAFADO (sem ser branco de tela, sem cor forte e
	// sem borda de letra dentro): num bloco que pega a borda da foto e a margem
	// branca da página, o papel a medir é o da foto. A margem já é branca, e
	// medir por ela deixaria a borda da foto cinza.
	const pr = new Float32Array(nb), pg = new Float32Array(nb), pb = new Float32Array(nb);
	const pl = new Float32Array(nb).fill(-1);
	const fotoR = new Float32Array(nb), fotoG = new Float32Array(nb), fotoB = new Float32Array(nb);
	const fotoL = new Float32Array(nb).fill(-1);
	let lisos = 0;
	for (let qy = 0; qy < qh; qy++) {
		const by = (((qy * Q) / bloco) | 0) * bw;
		for (let qx = 0; qx < qw; qx++) {
			const k = qy * qw + qx;
			const variacao = maxL[k] - minL[k];
			if (variacao <= 1) lisos++;
			const r = sr[k] / qtd[k], g = sg[k] / qtd[k], b = sb[k] / qtd[k];
			const l = (r * 77 + g * 150 + b * 29) / 256;
			const i = by + (((qx * Q) / bloco) | 0);
			if (l > pl[i]) (pl[i] = l), (pr[i] = r), (pg[i] = g), (pb[i] = b);
			if (l <= fotoL[i] || variacao > PAPEL_VARIACAO_MAX || l < PAPEL_LUM_MIN) continue;
			const maior = Math.max(r, g, b), menor = Math.min(r, g, b);
			if (menor >= BRANCO_PURO || maior - menor > PAPEL_SATURACAO_MAX) continue;
			(fotoL[i] = l), (fotoR[i] = r), (fotoG[i] = g), (fotoB[i] = b);
		}
	}
	if (lisos >= nq * LISO_DIGITAL) return false;
	for (let i = 0; i < nb; i++) {
		// Bloco com branco de tela e papel de foto: vale o da foto.
		if (fotoL[i] >= 0 && Math.min(pr[i], pg[i], pb[i]) >= BRANCO_PURO) {
			(pl[i] = fotoL[i]), (pr[i] = fotoR[i]), (pg[i] = fotoG[i]), (pb[i] = fotoB[i]);
		}
	}

	// 0 = não é papel; 1 = papel fotografado; 2 = branco de tela.
	const tipo = new Uint8Array(nb);
	let fotografado = 0;
	for (let i = 0; i < nb; i++) {
		const maior = Math.max(pr[i], pg[i], pb[i]);
		const menor = Math.min(pr[i], pg[i], pb[i]);
		if (menor >= BRANCO_PURO) tipo[i] = 2;
		else if (pl[i] >= PAPEL_LUM_MIN && maior - menor <= PAPEL_SATURACAO_MAX) (tipo[i] = 1), fotografado++;
	}
	if (fotografado < nb * PAPEL_MINIMO) return false;

	// O papel de cada bloco é o dele mesmo, a não ser que um vizinho seja bem
	// mais claro: aí o bloco está coberto de tinta (não tem papel limpo para
	// medir) e vale o do vizinho. Usar sempre o vizinho mais claro, como no
	// cinza, deixa a sombra suja: no meio dela o papel é mais escuro que na
	// borda. Branco de tela só vale para bloco que também é branco de tela.
	const fr = new Float32Array(nb), fg = new Float32Array(nb), fb = new Float32Array(nb);
	let tem = new Uint8Array(nb);
	for (let by = 0; by < bh; by++) {
		for (let bx = 0; bx < bw; bx++) {
			const i = by * bw + bx;
			let melhor = -1;
			for (let dy = -1; dy <= 1; dy++) {
				for (let dx = -1; dx <= 1; dx++) {
					const yy = by + dy, xx = bx + dx;
					if (yy < 0 || yy >= bh || xx < 0 || xx >= bw) continue;
					const v = yy * bw + xx;
					if (tipo[v] === 0 || (tipo[v] === 2 && tipo[i] !== 2)) continue;
					if (melhor < 0 || pl[v] > pl[melhor]) melhor = v;
				}
			}
			if (melhor < 0) continue;
			if (tipo[i] !== 0 && pl[i] >= pl[melhor] * PAPEL_PROPRIO) melhor = i;
			(fr[i] = pr[melhor]), (fg[i] = pg[melhor]), (fb[i] = pb[melhor]), (tem[i] = 1);
		}
	}
	// Bloco sem papel por perto (mesa, faixa de cor) herda a média dos vizinhos
	// que têm, de fora para dentro.
	for (let falta = true; falta; ) {
		falta = false;
		const prox = tem.slice();
		for (let by = 0; by < bh; by++) {
			for (let bx = 0; bx < bw; bx++) {
				const i = by * bw + bx;
				if (tem[i]) continue;
				let n = 0, r = 0, g = 0, b = 0;
				for (let dy = -1; dy <= 1; dy++) {
					for (let dx = -1; dx <= 1; dx++) {
						const yy = by + dy, xx = bx + dx;
						if (yy < 0 || yy >= bh || xx < 0 || xx >= bw) continue;
						const v = yy * bw + xx;
						if (tem[v]) n++, (r += fr[v]), (g += fg[v]), (b += fb[v]);
					}
				}
				if (n) (fr[i] = r / n), (fg[i] = g / n), (fb[i] = b / n), (prox[i] = 1);
				else falta = true;
			}
		}
		tem = prox;
	}

	// Interpolação bilinear entre os centros dos blocos: a posição de cada
	// coluna é calculada uma vez, e a de cada linha mistura as duas fileiras.
	const x0s = new Uint16Array(w), x1s = new Uint16Array(w), txs = new Float32Array(w);
	for (let x = 0; x < w; x++) {
		const fx = Math.min(Math.max((x + 0.5) / bloco - 0.5, 0), bw - 1);
		x0s[x] = fx | 0;
		x1s[x] = Math.min(x0s[x] + 1, bw - 1);
		txs[x] = fx - x0s[x];
	}
	const lr = new Float32Array(bw), lg = new Float32Array(bw), lb = new Float32Array(bw);
	const faixa = 255 / (PONTO_BRANCO - PONTO_PRETO);
	for (let y = 0, j = 0; y < h; y++) {
		const fy = Math.min(Math.max((y + 0.5) / bloco - 0.5, 0), bh - 1);
		const y0 = fy | 0, y1 = Math.min(y0 + 1, bh - 1), ty = fy - y0;
		for (let bx = 0; bx < bw; bx++) {
			lr[bx] = fr[y0 * bw + bx] * (1 - ty) + fr[y1 * bw + bx] * ty;
			lg[bx] = fg[y0 * bw + bx] * (1 - ty) + fg[y1 * bw + bx] * ty;
			lb[bx] = fb[y0 * bw + bx] * (1 - ty) + fb[y1 * bw + bx] * ty;
		}
		for (let x = 0; x < w; x++, j += 4) {
			const x0 = x0s[x], x1 = x1s[x], tx = txs[x];
			const r = (rgba[j] / (lr[x0] * (1 - tx) + lr[x1] * tx) - PONTO_PRETO) * faixa;
			const g = (rgba[j + 1] / (lg[x0] * (1 - tx) + lg[x1] * tx) - PONTO_PRETO) * faixa;
			const b = (rgba[j + 2] / (lb[x0] * (1 - tx) + lb[x1] * tx) - PONTO_PRETO) * faixa;
			// Prende em 0–255 à mão: um Uint8Array comum daria a volta.
			rgba[j] = r < 0 ? 0 : r > 255 ? 255 : r;
			rgba[j + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
			rgba[j + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
		}
	}
	return true;
}

// ---- Camadas: a luz nítida, a cor por baixo ------------------------------

/** Diferença entre o canal mais forte e o mais fraco a partir da qual o pixel tem cor. */
const COR_MINIMA = 40;
/** Sem cor: abaixo disto é tinta (vira preto) e acima disto é papel (vira branco). */
const LUZ_TINTA = 56;
const LUZ_PAPEL = 232;
/**
 * Com cor, o pixel nunca fica mais escuro que isto: no preto a mesclagem não
 * tem onde mostrar a cor, e a caneta azul sairia preta.
 */
const LUZ_MINIMA_DA_COR = 43;
/**
 * Grão: pixel que difere da média dos vizinhos (5×5) em até isto é trecho liso
 * com ruído da foto, e fica com a média. Mais que isto é borda de letra, e não
 * é tocado.
 */
const GRAO = 12;
/** A imagem da cor tem 1/FATOR_COR da resolução da imagem nítida. */
export const FATOR_COR = 2;

export type LuzECor = {
	/** Luz de cada pixel (0 = preto, 255 = branco), já com tinta e papel assentados. */
	luz: Uint8Array;
	/** A cor em baixa resolução (RGBA, cw × ch), ou null quando a página não tem cor. */
	cor: Uint8ClampedArray | null;
	/**
	 * Onde a cor vale, no formato de máscara do PDF: 1 bit por trecho, 0 = pinta
	 * a cor, 1 = não pinta; cada linha completa um byte. Null quando não há cor.
	 */
	mascara: Uint8Array | null;
	cw: number;
	ch: number;
};

/**
 * Separa a página em duas imagens que o PDF junta de volta (ver montarPdfDeImagens):
 *
 * - a LUZ, em tamanho cheio: é onde está a forma das letras. Vai para o arquivo
 *   em poucos tons, sem perda, e comprime muito porque o papel é branco liso.
 *   O grão da foto nos trechos lisos (a mesa em volta do papel, o fundo de um
 *   logotipo) é alisado antes: é ele, e não o texto, que mais pesa em 16 tons;
 * - a COR, com 1/FATOR_COR do tamanho: só o matiz de cada trecho, com a luz
 *   igualada num cinza médio (a luz desta imagem não é usada, e lisa ela quase
 *   não pesa no JPEG). Trecho sem cor fica cinza neutro.
 *
 * A cor de cada trecho é a média dos pixels COM cor dele (um traço de caneta
 * não é diluído pelo papel em volta) e é espalhada para os trechos vizinhos, de
 * modo que a borda do traço não perca a cor na ampliação. Não mancha o papel:
 * onde a luz é branca, a mesclagem dá branco, qualquer que seja a cor por baixo.
 *
 * A MÁSCARA diz onde a cor vale: os trechos coloridos e um anel em volta. Fora
 * dela o PDF não pinta cor nenhuma e a página é só a luz. Sem a máscara, o
 * leitor do Mac (Quartz) pinta pontinhos verdes e magenta no papel branco perto
 * da tinta colorida: o JPEG deixa ali um resto mínimo de cor, e a conta da
 * mesclagem dele estoura quando a luz é branco puro (medido em 15/12/2026).
 * A cor é espalhada por dois anéis e a máscara cobre só o primeiro, para a
 * borda da máscara não cair onde o JPEG já mistura a cor com o cinza de fora.
 */
export function separarLuzECor(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): LuzECor {
	const F = FATOR_COR;
	const cw = Math.ceil(w / F);
	const ch = Math.ceil(h / F);
	const nc = cw * ch;
	const luz = new Uint8Array(w * h);
	const comCor = new Uint8Array(w * h);
	const sr = new Uint32Array(nc), sg = new Uint32Array(nc), sb = new Uint32Array(nc), peso = new Uint32Array(nc);
	const qtd = new Uint8Array(nc);

	for (let y = 0, i = 0, j = 0; y < h; y++) {
		const cy = ((y / F) | 0) * cw;
		for (let x = 0; x < w; x++, i++, j += 4) {
			const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
			// Mesmos pesos da mesclagem do PDF (0,30 · 0,59 · 0,11).
			luz[i] = (r * 77 + g * 151 + b * 28) >> 8;
			const maior = r > g ? (r > b ? r : b) : g > b ? g : b;
			const menor = r < g ? (r < b ? r : b) : g < b ? g : b;
			const sat = maior - menor;
			if (sat < COR_MINIMA || luz[i] >= LUZ_PAPEL) continue;
			comCor[i] = 1;
			const c = cy + ((x / F) | 0);
			sr[c] += r * sat;
			sg[c] += g * sat;
			sb[c] += b * sat;
			peso[c] += sat;
			qtd[c]++;
		}
	}

	// Trecho colorido: metade dos pixels com cor, e ao menos dois vizinhos também
	// coloridos. Um pixel solto com cor na borda de uma letra preta é ruído da
	// foto, e pintaria um pontinho azul ou roxo no texto.
	const candidato = new Uint8Array(nc);
	for (let c = 0; c < nc; c++) if (qtd[c] * 2 >= F * F) candidato[c] = 1;
	const vizinhos = (de: Uint8Array, x: number, y: number, cada: (v: number) => void) => {
		for (let dy = -1; dy <= 1; dy++) {
			for (let dx = -1; dx <= 1; dx++) {
				const yy = y + dy, xx = x + dx;
				if ((dx || dy) && yy >= 0 && yy < ch && xx >= 0 && xx < cw && de[yy * cw + xx]) cada(yy * cw + xx);
			}
		}
	};
	// 0 = sem cor; 1 = colorido; 2 e 3 = primeiro e segundo anel em volta (pegam a cor dos vizinhos).
	// A máscara cobre o colorido e o primeiro anel.
	const naMascara = (t: number) => t === 1 || t === 2;
	const tem = new Uint8Array(nc);
	let coloridos = 0;
	for (let y = 0, c = 0; y < ch; y++) {
		for (let x = 0; x < cw; x++, c++) {
			if (!candidato[c]) continue;
			let n = 0;
			vizinhos(candidato, x, y, () => n++);
			if (n >= 2) (tem[c] = 1), coloridos++;
		}
	}
	const temCor = coloridos >= Math.max(4, nc * 0.0005);

	// A cor de cada trecho, com a luz igualada em 128.
	const cr = new Float32Array(nc), cg = new Float32Array(nc), cb = new Float32Array(nc);
	if (temCor) {
		for (let c = 0; c < nc; c++) {
			if (tem[c] !== 1) continue;
			let r = sr[c] / peso[c], g = sg[c] / peso[c], b = sb[c] / peso[c];
			const d = 128 - (r * 0.3 + g * 0.59 + b * 0.11);
			r += d;
			g += d;
			b += d;
			// Fora de 0–255, aproxima do cinza sem mudar o matiz (o ClipColor do PDF).
			const maior = Math.max(r, g, b), menor = Math.min(r, g, b);
			const k = Math.min(1, maior > 255 ? 127 / (maior - 128) : 1, menor < 0 ? 128 / (128 - menor) : 1);
			cr[c] = 128 + (r - 128) * k;
			cg[c] = 128 + (g - 128) * k;
			cb[c] = 128 + (b - 128) * k;
		}
		// Vizinho de trecho com cor pega a média da cor deles, um anel por vez.
		for (const anel of [2, 3]) {
			const antes = tem.slice();
			for (let y = 0, c = 0; y < ch; y++) {
				for (let x = 0; x < cw; x++, c++) {
					if (tem[c]) continue;
					let n = 0, r = 0, g = 0, b = 0;
					vizinhos(antes, x, y, (v) => (n++, (r += cr[v]), (g += cg[v]), (b += cb[v])));
					if (n) (cr[c] = r / n), (cg[c] = g / n), (cb[c] = b / n), (tem[c] = anel);
				}
			}
		}
	}

	// A luz: sem o grão, com o papel branco, a tinta preta e a cor nunca preta.
	alisarGrao(luz, w, h);
	for (let y = 0, i = 0; y < h; y++) {
		const cy = ((y / F) | 0) * cw;
		for (let x = 0; x < w; x++, i++) {
			const l = luz[i];
			if (l >= LUZ_PAPEL) luz[i] = 255;
			else if (temCor && comCor[i] && naMascara(tem[cy + ((x / F) | 0)])) {
				if (l < LUZ_MINIMA_DA_COR) luz[i] = LUZ_MINIMA_DA_COR;
			} else if (l <= LUZ_TINTA) luz[i] = 0;
		}
	}
	if (!temCor) return { luz, cor: null, mascara: null, cw, ch };

	const cor = new Uint8ClampedArray(nc * 4);
	const porLinha = Math.ceil(cw / 8);
	const mascara = new Uint8Array(porLinha * ch).fill(0xff);
	for (let y = 0, c = 0; y < ch; y++) {
		for (let x = 0; x < cw; x++, c++) {
			cor[c * 4] = tem[c] ? cr[c] : 128;
			cor[c * 4 + 1] = tem[c] ? cg[c] : 128;
			cor[c * 4 + 2] = tem[c] ? cb[c] : 128;
			cor[c * 4 + 3] = 255;
			if (naMascara(tem[c])) mascara[y * porLinha + (x >> 3)] &= ~(0x80 >> (x & 7));
		}
	}
	return { luz, cor, mascara, cw, ch };
}

/**
 * Troca, no lugar, cada pixel de trecho liso pela média dos vizinhos (janela de
 * 5×5), o que tira o grão da foto sem amolecer a letra: perto de uma borda a
 * média fica longe do pixel, e ele é mantido como está.
 */
export function alisarGrao(luz: Uint8Array, w: number, h: number): void {
	const R = 2;
	// Soma de cada janela horizontal de 5, e depois a vertical sobre elas.
	const horizontal = new Uint16Array(w * h);
	for (let y = 0; y < h; y++) {
		const o = y * w;
		let soma = 0;
		for (let x = -R; x <= R; x++) soma += luz[o + Math.min(Math.max(x, 0), w - 1)];
		for (let x = 0; x < w; x++) {
			horizontal[o + x] = soma;
			soma += luz[o + Math.min(x + R + 1, w - 1)] - luz[o + Math.max(x - R, 0)];
		}
	}
	const coluna = new Uint32Array(w);
	for (let y = -R; y <= R; y++) {
		const o = Math.min(Math.max(y, 0), h - 1) * w;
		for (let x = 0; x < w; x++) coluna[x] += horizontal[o + x];
	}
	const area = (2 * R + 1) ** 2;
	for (let y = 0; y < h; y++) {
		const o = y * w;
		for (let x = 0; x < w; x++) {
			const media = Math.round(coluna[x] / area);
			const d = luz[o + x] - media;
			// `horizontal` guarda as somas originais: gravar em `luz` não contamina a conta.
			if (d !== 0 && d <= GRAO && d >= -GRAO) luz[o + x] = media;
		}
		const sai = Math.max(y - R, 0) * w, entra = Math.min(y + R + 1, h - 1) * w;
		for (let x = 0; x < w; x++) coluna[x] += horizontal[entra + x] - horizontal[sai + x];
	}
}

/**
 * Empacota a luz no formato do PDF, em tons igualmente espaçados: 2 bits são
 * 4 tons, 4 bits são 16 (a borda da letra sai lisa e a cor, com a luz certa).
 */
export function empacotarTons(luz: Uint8Array, w: number, h: number, bpc: 2 | 4): Uint8Array {
	const niveis = (1 << bpc) - 1;
	const porByte = 8 / bpc;
	const bytesPorLinha = Math.ceil(w / porByte);
	const out = new Uint8Array(bytesPorLinha * h).fill(0xff);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const nivel = Math.round((luz[y * w + x] * niveis) / 255);
			if (nivel === niveis) continue;
			const i = y * bytesPorLinha + ((x / porByte) | 0);
			const desloc = 8 - bpc * ((x % porByte) + 1);
			out[i] = (out[i] & ~(niveis << desloc)) | (nivel << desloc);
		}
	}
	return out;
}

/**
 * Bits por pixel da imagem nítida no PDF: 1 = preto e branco; 2 = quatro tons;
 * 4 = dezesseis tons.
 */
export type Bpc = 1 | 2 | 4;

/**
 * Empacota a imagem já normalizada no formato que o PDF lê direto (DeviceGray:
 * 0 = preto, o maior valor = branco; cada linha completa um byte).
 *
 * Com 2 bits são quatro tons — preto, dois cinzas e branco. Os cinzas ficam
 * na borda das letras e é o que tira o aspecto "corroído" do preto e branco
 * puro, por pouco peso: o papel continua branco liso e comprime quase a nada.
 */
export function quantizar(norm: Uint8Array, w: number, h: number, bpc: 1 | 2): Uint8Array {
	const niveis = (1 << bpc) - 1;
	const porByte = 8 / bpc;
	const bytesPorLinha = Math.ceil(w / porByte);
	// Começa tudo branco (todos os bits 1): o resto da última linha fica papel.
	const out = new Uint8Array(bytesPorLinha * h).fill(0xff);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const v = norm[y * w + x];
			let nivel: number;
			if (bpc === 1) nivel = v < CORTE_1BIT ? 0 : 1;
			else if (v >= PAPEL) nivel = niveis;
			else if (v <= TINTA) nivel = 0;
			else nivel = Math.round(((v - TINTA) / (PAPEL - TINTA)) * niveis);
			if (nivel === niveis) continue;
			const i = y * bytesPorLinha + ((x / porByte) | 0);
			const desloc = 8 - bpc * ((x % porByte) + 1);
			out[i] = (out[i] & ~(niveis << desloc)) | (nivel << desloc);
		}
	}
	return out;
}

/** Preto e branco puro (1 bit), com o fundo já limpo. */
export function binarizar(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): Uint8Array {
	return quantizar(normalizarFundo(rgba, w, h), w, h, 1);
}

// ---- Montagem do PDF -----------------------------------------------------

type MedidasDaPagina = {
	/** Tamanho da página em pontos (1/72"), o mesmo do PDF original. */
	larguraPt: number;
	alturaPt: number;
	/** Tamanho da imagem em pixels. */
	w: number;
	h: number;
};

/** Página em poucos tons de cinza, com ou sem a camada de cor por baixo. */
export type PaginaBinaria = MedidasDaPagina & {
	/** Saída de quantizar(), binarizar() ou empacotarTons(). */
	bits: Uint8Array;
	/** Bits por pixel de `bits`. Sem valor, 1. */
	bpc?: Bpc;
	/** A cor da página, em JPEG pequeno, e a máscara de onde ela vale (ver separarLuzECor). */
	cor?: CamadaDeCor;
};

export type CamadaDeCor = { jpeg: Uint8Array; mascara: Uint8Array; w: number; h: number };

/** Página em cor: um JPEG RGB pronto, que o PDF guarda como está. */
export type PaginaJpeg = MedidasDaPagina & { jpeg: Uint8Array };

/** Monta um PDF com uma imagem por página, cobrindo a página inteira. */
export async function montarPdfDeImagens(paginas: (PaginaBinaria | PaginaJpeg)[]): Promise<Uint8Array> {
	const [
		{ PDFDocument, PDFName, pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject, setGraphicsState },
		{ zlibSync }
	] = await Promise.all([import('pdf-lib'), import('fflate')]);

	const doc = await PDFDocument.create({ updateMetadata: false });
	const ctx = doc.context;
	const jpeg = (bytes: Uint8Array, w: number, h: number, extra = {}) =>
		ctx.register(
			ctx.stream(bytes, {
				Type: 'XObject',
				Subtype: 'Image',
				Width: w,
				Height: h,
				ColorSpace: 'DeviceRGB',
				BitsPerComponent: 8,
				Filter: 'DCTDecode',
				...extra
			})
		);
	for (const p of paginas) {
		const page = doc.addPage([p.larguraPt, p.alturaPt]);
		const desenhar = (ref: ReturnType<typeof ctx.register>, estado?: ReturnType<typeof PDFName.of>) =>
			page.pushOperators(
				pushGraphicsState(),
				...(estado ? [setGraphicsState(estado)] : []),
				concatTransformationMatrix(p.larguraPt, 0, 0, p.alturaPt, 0, 0),
				drawObject(page.node.newXObject('Im', ref)),
				popGraphicsState()
			);

		if ('jpeg' in p) {
			desenhar(jpeg(p.jpeg, p.w, p.h));
			continue;
		}
		// Comprime aqui, no nível máximo, em vez de deixar para o pdf-lib (que
		// usa o nível padrão): com poucos tons a diferença passa de 10%.
		const tons = ctx.register(
			ctx.stream(zlibSync(p.bits, { level: 9 }), {
				Type: 'XObject',
				Subtype: 'Image',
				Width: p.w,
				Height: p.h,
				ColorSpace: 'DeviceGray',
				BitsPerComponent: p.bpc ?? 1,
				Filter: 'FlateDecode'
			})
		);
		if (!p.cor) {
			desenhar(tons);
			continue;
		}
		// Camadas: a cor por baixo (ampliada com suavização, e só onde a máscara
		// deixa) e os tons por cima no modo Luminosity, que fica com a luz de cima
		// e a cor de baixo. Um leitor que não conheça o modo mostra só os tons: a
		// página sai em cinza, legível.
		page.node.set(PDFName.of('Group'), ctx.obj({ Type: 'Group', S: 'Transparency', CS: 'DeviceRGB' }));
		const mascara = ctx.register(
			ctx.stream(zlibSync(p.cor.mascara, { level: 9 }), {
				Type: 'XObject',
				Subtype: 'Image',
				Width: p.cor.w,
				Height: p.cor.h,
				ImageMask: true,
				BitsPerComponent: 1,
				Filter: 'FlateDecode'
			})
		);
		desenhar(jpeg(p.cor.jpeg, p.cor.w, p.cor.h, { Interpolate: true, Mask: mascara }));
		desenhar(tons, page.node.newExtGState('GS', ctx.obj({ Type: 'ExtGState', BM: 'Luminosity' })));
	}
	return doc.save({ useObjectStreams: true });
}

/**
 * Regrava o PDF sem perder o texto: copia só as páginas para um documento novo
 * (o que deixa para trás metadados, miniaturas, marcadores e objetos órfãos) e
 * salva com os objetos comprimidos. Devolve null se o pdf-lib não conseguir
 * abrir — PDF protegido por senha, por exemplo; aí só resta digitalizar.
 */
export async function otimizarVetor(bytes: Uint8Array): Promise<Uint8Array | null> {
	try {
		const { PDFDocument } = await import('pdf-lib');
		const origem = await PDFDocument.load(bytes, { updateMetadata: false });
		const novo = await PDFDocument.create({ updateMetadata: false });
		const paginas = await novo.copyPages(origem, origem.getPageIndices());
		for (const p of paginas) novo.addPage(p);
		return await novo.save({ useObjectStreams: true, updateFieldAppearances: false });
	} catch {
		return null;
	}
}

// ---- Renderização (navegador) -------------------------------------------

/** Cria a superfície onde o pdf.js desenha a página. */
export type CriarCanvas = (w: number, h: number) => {
	canvas: unknown;
	ctx: CanvasRenderingContext2D;
	liberar?: () => void;
};

const canvasDoNavegador: CriarCanvas = (w, h) => {
	const canvas = document.createElement('canvas');
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new ErroDocumento('O navegador não deixou desenhar o PDF. Tente em outro navegador.');
	// Zerar o tamanho devolve a memória na hora, sem esperar o coletor.
	return { canvas, ctx, liberar: () => ((canvas.width = 0), (canvas.height = 0)) };
};

async function abrirNoNavegador(bytes: Uint8Array): Promise<PDFDocumentProxy> {
	const [pdfjs, worker] = await Promise.all([
		import('pdfjs-dist'),
		import('pdfjs-dist/build/pdf.worker.min.mjs?url')
	]);
	pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
	// slice(): o pdf.js transfere o buffer para o worker e o deixa inutilizável.
	return pdfjs.getDocument({ data: bytes.slice() }).promise;
}

/** Grava o que está no canvas como JPEG, na qualidade pedida (0 a 1). */
export type ParaJpeg = (canvas: unknown, qualidade: number) => Promise<Uint8Array>;

const jpegDoNavegador: ParaJpeg = (canvas, qualidade) =>
	new Promise((ok, falhou) => {
		(canvas as HTMLCanvasElement).toBlob(
			(blob) => {
				if (!blob) return falhou(new ErroDocumento('O navegador não conseguiu gravar a imagem do PDF.'));
				blob.arrayBuffer().then((b) => ok(new Uint8Array(b)), falhou);
			},
			'image/jpeg',
			qualidade
		);
	});

/** O que fazer com cada página desenhada, enquanto o canvas ainda existe. */
type AoDesenhar<T> = (medidas: MedidasDaPagina, ctx: CanvasRenderingContext2D, canvas: unknown) => T | Promise<T>;

/** Desenha cada página na resolução pedida e entrega a `aoDesenhar`. */
async function desenharPaginas<T>(
	pdf: PDFDocumentProxy,
	dpi: number,
	criarCanvas: CriarCanvas,
	aoDesenhar: AoDesenhar<T>
): Promise<T[]> {
	const saida: T[] = [];
	for (let i = 1; i <= pdf.numPages; i++) {
		const page = await pdf.getPage(i);
		const base = page.getViewport({ scale: 1 }); // já considera a rotação
		const escala = Math.min(dpi / 72, Math.sqrt(tetoDePixels(dpi) / (base.width * base.height)));
		const vp = page.getViewport({ scale: escala });
		const w = Math.max(1, Math.round(vp.width));
		const h = Math.max(1, Math.round(vp.height));

		const { canvas, ctx, liberar } = criarCanvas(w, h);
		try {
			ctx.fillStyle = '#ffffff';
			ctx.fillRect(0, 0, w, h);
			await page.render({ canvas: canvas as HTMLCanvasElement, canvasContext: ctx, viewport: vp }).promise;
			saida.push(await aoDesenhar({ larguraPt: base.width, alturaPt: base.height, w, h }, ctx, canvas));
		} finally {
			liberar?.();
			page.cleanup();
		}
	}
	return saida;
}

/** Uma página renderizada e com o fundo limpo, pronta para virar tons de cinza. */
type PaginaLimpa = MedidasDaPagina & { norm: Uint8Array };

function renderizar(pdf: PDFDocumentProxy, dpi: number, criarCanvas: CriarCanvas): Promise<PaginaLimpa[]> {
	return desenharPaginas(pdf, dpi, criarCanvas, (m, ctx) => ({
		...m,
		norm: normalizarFundo(ctx.getImageData(0, 0, m.w, m.h).data, m.w, m.h)
	}));
}

/** Qualidade do JPEG da camada de cor: a luz dela é lisa, então pesa pouco. */
const QUALIDADE_DA_COR = 0.75;

/** Uma página em cor, pronta para qualquer etapa da resolução em que foi desenhada. */
type PaginaEmCor = {
	m: MedidasDaPagina;
	/** A página como foto, um JPEG por qualidade pedida. */
	fotos: Map<number, Uint8Array>;
	/** Para as camadas (só quando pedidas): a luz e o JPEG da cor. */
	luz?: Uint8Array;
	cor?: CamadaDeCor;
};

/**
 * Desenha as páginas em cor numa resolução e já deixa pronto o que as etapas
 * dela vão usar: a foto em cada qualidade e, se pedidas, as camadas. Guarda só
 * os JPEGs e a luz (1 byte por pixel): os pixels de uma página (18 MB a
 * 200 DPI) saem da memória antes de a próxima ser desenhada.
 */
function renderizarCor(
	pdf: PDFDocumentProxy,
	dpi: number,
	qualidades: number[],
	comCamadas: boolean,
	criarCanvas: CriarCanvas,
	paraJpeg: ParaJpeg
): Promise<PaginaEmCor[]> {
	return desenharPaginas(pdf, dpi, criarCanvas, async (m, ctx, canvas) => {
		const img = ctx.getImageData(0, 0, m.w, m.h);
		if (limparPapelCor(img.data, m.w, m.h)) ctx.putImageData(img, 0, 0);
		const pagina: PaginaEmCor = { m, fotos: new Map() };
		for (const q of qualidades) pagina.fotos.set(q, await paraJpeg(canvas, q));
		if (!comCamadas) return pagina;

		const { luz, cor, mascara, cw, ch } = separarLuzECor(img.data, m.w, m.h);
		pagina.luz = luz;
		if (cor && mascara) {
			const pequeno = criarCanvas(cw, ch);
			try {
				const dados = pequeno.ctx.createImageData(cw, ch);
				dados.data.set(cor);
				pequeno.ctx.putImageData(dados, 0, 0);
				pagina.cor = { jpeg: await paraJpeg(pequeno.canvas, QUALIDADE_DA_COR), mascara, w: cw, h: ch };
			} finally {
				pequeno.liberar?.();
			}
		}
		return pagina;
	});
}

export type OpcoesCompactacao = {
	limite?: number;
	/** Para rodar fora do navegador (calibração): outro pdf.js e outro canvas. */
	abrirPdf?: (bytes: Uint8Array) => Promise<PDFDocumentProxy>;
	criarCanvas?: CriarCanvas;
	paraJpeg?: ParaJpeg;
	/** Outra lista de tentativas no lugar de ETAPAS (calibração: forçar uma etapa). */
	etapas?: readonly Etapa[];
	/** Avisa em que etapa está — a digitalização leva alguns segundos. */
	onEtapa?: (etapa: string) => void;
};

/** Deixa o PDF o menor possível, até caber no limite. Ver o topo do arquivo. */
export async function compactarPdf(
	entrada: Uint8Array,
	opcoes: OpcoesCompactacao = {}
): Promise<ResultadoCompactacao> {
	const limite = opcoes.limite ?? LIMITE_DOC;
	const original = entrada.length;

	if (!ehPdf(entrada)) throw new ErroDocumento('O arquivo não é um PDF. Envie a NF ou o recibo em PDF.');
	if (original > MAX_ENTRADA) {
		throw new ErroDocumento(`PDF de ${formatarBytes(original)} é grande demais para uma NF ou recibo.`);
	}

	// 1. Texto preservado: o menor entre o original e o regravado.
	opcoes.onEtapa?.('Compactando…');
	const vetor = await otimizarVetor(entrada);
	const melhorVetor = vetor && vetor.length < original ? vetor : entrada;
	if (melhorVetor.length <= limite) return { bytes: melhorVetor, original, modo: 'vetor' };

	// 2 e 3. Digitalizado, da melhor qualidade que couber (ver ETAPAS).
	opcoes.onEtapa?.('Digitalizando…');
	const pdf = await (opcoes.abrirPdf ?? abrirNoNavegador)(entrada).catch(() => {
		throw new ErroDocumento('Não consegui abrir este PDF. Ele está protegido por senha ou corrompido?');
	});
	try {
		if (pdf.numPages > MAX_PAGINAS) {
			throw new ErroDocumento(
				`O PDF tem ${pdf.numPages} páginas e não cabe em ${formatarBytes(limite)}. Envie só a página da NF ou do recibo.`
			);
		}
		const criarCanvas = opcoes.criarCanvas ?? canvasDoNavegador;
		const paraJpeg = opcoes.paraJpeg ?? jpegDoNavegador;
		// Cada resolução é desenhada uma vez só, e reaproveitada pelas etapas dela.
		// O `as` é para o TypeScript não concluir, pelo valor inicial, que isto é sempre null.
		let emCor = null as { dpi: number; paginas: PaginaEmCor[] } | null;
		const emCinza = new Map<number, PaginaLimpa[]>();
		// A última medida de cada tipo, para não desenhar à toa uma resolução menor
		// que com certeza não cabe (PDF de muitas páginas vai direto ao preto e branco).
		const medida: Partial<Record<Etapa['tipo'], { dpi: number; bytes: number }>> = {};
		let menor = Infinity;

		const etapas = opcoes.etapas ?? ETAPAS;
		for (const etapa of etapas) {
			const { dpi, tipo } = etapa;
			const antes = medida[tipo];
			if (antes && dpi < antes.dpi && tipo !== 'cinza') {
				// Com menos resolução o arquivo encolhe, no máximo, na proporção dos
				// pixels; a foto ainda perde uns 20% ao baixar a qualidade.
				const piso = antes.bytes * (dpi / antes.dpi) ** 2 * (tipo === 'foto' ? 0.65 : 0.85);
				if (piso > limite) continue;
			}

			let paginas: (PaginaBinaria | PaginaJpeg)[];
			if (tipo === 'cinza') {
				emCor = null;
				let limpas = emCinza.get(dpi);
				if (!limpas) {
					limpas = await renderizar(pdf, dpi, criarCanvas);
					emCinza.set(dpi, limpas);
				}
				paginas = limpas.map(({ norm, ...p }) => ({ ...p, bpc: etapa.bpc, bits: quantizar(norm, p.w, p.h, etapa.bpc) }));
			} else {
				if (emCor?.dpi !== dpi) {
					const daResolucao = etapas.filter((e) => e.dpi === dpi);
					const qualidades = daResolucao.flatMap((e) => (e.tipo === 'foto' ? [e.qualidade] : []));
					const comCamadas = daResolucao.some((e) => e.tipo === 'camadas');
					emCor = null; // solta a resolução anterior antes de desenhar a nova
					emCor = { dpi, paginas: await renderizarCor(pdf, dpi, qualidades, comCamadas, criarCanvas, paraJpeg) };
				}
				paginas =
					etapa.tipo === 'foto'
						? emCor.paginas.map((p) => ({ ...p.m, jpeg: p.fotos.get(etapa.qualidade)! }))
						: emCor.paginas.map((p) => ({
								...p.m,
								bpc: etapa.bpc,
								bits: empacotarTons(p.luz!, p.m.w, p.m.h, etapa.bpc),
								cor: p.cor
							}));
			}

			const bytes = await montarPdfDeImagens(paginas);
			if (bytes.length <= limite) {
				return {
					bytes,
					original,
					modo: 'digitalizado',
					tipo,
					dpi,
					...(etapa.tipo === 'foto' ? { qualidade: etapa.qualidade } : { bpc: etapa.bpc })
				};
			}
			medida[tipo] = { dpi, bytes: bytes.length };
			menor = Math.min(menor, bytes.length);
		}
		throw new ErroDocumento(
			`Mesmo compactado o PDF ficou com ${formatarBytes(menor)} (o limite é ${formatarBytes(limite)}). ` +
				(pdf.numPages > 1 ? 'Envie só a página da NF ou do recibo.' : 'Tente uma digitalização mais limpa.')
		);
	} finally {
		// No pdf.js 6 quem encerra o worker é a tarefa de carga, não o documento.
		void pdf.loadingTask.destroy();
	}
}
