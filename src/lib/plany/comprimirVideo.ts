// Plany — compressão do vídeo no navegador, antes de subir (pedido do Bruno, 15/12/2026:
// ocupar menos espaço). O vídeo é regravado em MP4 (H.264 + AAC), no máximo em 1080 x 1920,
// com o peso que a conta abaixo define. Um Reels de 60 s exportado do editor de vídeo com
// 80 a 150 MB sai com uns 38 MB, e passa a caber no teto de 50 MB do armazenamento.
//
// Quem converte é o codificador de vídeo do próprio navegador (WebCodecs), pela biblioteca
// mediabunny: usa a placa de vídeo, e por isso leva segundos, não minutos. Nada passa pelo
// servidor. A biblioteca só é carregada quando há vídeo para comprimir.
//
// A compressão nunca impede o envio: se o navegador não tem o codificador, se o vídeo é
// HDR (regravar sem tratar a cor deixa a imagem lavada), se alguma faixa não pôde ser
// convertida ou se o resultado não ficou menor, o vídeo sobe como veio.
//
// O Instagram regrava todo vídeo que recebe, com uns 3,5 Mbps em 1080p. Por isso o alvo
// daqui fica acima disso (5 Mbps): comprimir mais do que ele vai comprimir seria perder
// qualidade duas vezes.
//
// As contas (alvoDoVideo) são puras e têm teste; a conversão só roda no navegador.

import { TETO_DO_BUCKET } from './armazenamento';

/** O vídeo que sobe cabe em 1080 x 1920 (ou 1920 x 1080, deitado). */
const LADO_MENOR = 1080;
const LADO_MAIOR = 1920;
/** Imagem: 5 Mbps num quadro de 1080 x 1920, na proporção dos pixels para quadros menores. */
const BITS_POR_PIXEL = 5_000_000 / (LADO_MENOR * LADO_MAIOR);
/** Abaixo disto a imagem em 1080p fica ruim: melhor reduzir para 720p. */
const MINIMO_1080 = 2_500_000;
/** Abaixo disto nem em 720p fica bom: o vídeo é longo demais para o teto. */
const MINIMO_720 = 1_000_000;
/** Som: o que o navegador grava em AAC (ou o que já vinha, copiado). */
const BITS_DO_SOM = 128_000;
/** Folga do teto: o codificador não acerta o peso na mosca. */
const FOLGA = 0.92;
/** Só vale regravar se o vídeo encolher ao menos isto. */
const GANHO_MINIMO = 0.9;

export type MedidasDoVideo = { largura: number; altura: number; duracaoSeg: number; tamanhoBytes: number };

export type AlvoDoVideo =
	| {
			comprimir: true;
			/** Tamanho do quadro que sai, já com a rotação aplicada. Sempre par. */
			largura: number;
			altura: number;
			/** Bits por segundo da imagem. */
			bitrate: number;
			/** Peso aproximado do arquivo que sai, em bytes. */
			estimativa: number;
	  }
	| {
			comprimir: false;
			/** leve = já pesa o que pesaria comprimido; nao-cabe = longo demais para o teto, mesmo em 720p. */
			motivo: 'leve' | 'nao-cabe';
	  };

const par = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** O quadro reduzido para caber em `menor` x `maior`, sem nunca ampliar. */
function caber(largura: number, altura: number, menor: number, maior: number) {
	const escala = Math.min(1, menor / Math.min(largura, altura), maior / Math.max(largura, altura));
	return { largura: par(largura * escala), altura: par(altura * escala) };
}

/**
 * Como o vídeo deve sair: o quadro, o peso da imagem e o tamanho aproximado do arquivo.
 * O peso segue os pixels (5 Mbps em 1080 x 1920) e nunca passa do que cabe no teto do
 * armazenamento. Vídeo longo, em que isso deixaria o 1080p ruim, desce para 720p.
 */
export function alvoDoVideo(v: MedidasDoVideo, teto = TETO_DO_BUCKET): AlvoDoVideo {
	if (!(v.largura > 0 && v.altura > 0 && v.duracaoSeg > 0)) return { comprimir: false, motivo: 'leve' };
	const cabe = Math.floor((teto * FOLGA * 8) / v.duracaoSeg) - BITS_DO_SOM;

	let quadro = caber(v.largura, v.altura, LADO_MENOR, LADO_MAIOR);
	let bitrate = Math.round(quadro.largura * quadro.altura * BITS_POR_PIXEL);
	if (bitrate > cabe) {
		// Não cabe com a qualidade cheia: aperta até o teto e, se apertar demais, reduz o quadro.
		const cheio = quadro.largura * quadro.altura >= 720 * 1280 * 1.2;
		if (cheio && cabe < MINIMO_1080) {
			quadro = caber(v.largura, v.altura, 720, 1280);
			bitrate = Math.round(quadro.largura * quadro.altura * BITS_POR_PIXEL);
		}
		bitrate = Math.min(bitrate, cabe);
		if (bitrate < MINIMO_720 * Math.min(1, (quadro.largura * quadro.altura) / (720 * 1280))) return { comprimir: false, motivo: 'nao-cabe' };
	}

	const estimativa = Math.round(((bitrate + BITS_DO_SOM) * v.duracaoSeg) / 8);
	const mesmoQuadro = quadro.largura >= par(v.largura) && quadro.altura >= par(v.altura);
	if (mesmoQuadro && v.tamanhoBytes > 0 && estimativa > v.tamanhoBytes * GANHO_MINIMO) return { comprimir: false, motivo: 'leve' };
	return { comprimir: true, ...quadro, bitrate, estimativa };
}

// ------------------------------------------------------------------ navegador

let suporte: Promise<boolean> | null = null;

/** Este navegador sabe gravar H.264? (Chrome, Edge e Safari recentes sabem.) */
export function podeComprimirVideo(): Promise<boolean> {
	suporte ??= (async () => {
		if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return false;
		try {
			const { canEncode } = await import('mediabunny');
			return await canEncode('avc');
		} catch {
			return false;
		}
	})();
	return suporte;
}

export type VideoComprimido = { arquivo: Blob; largura: number; altura: number };

/** Sem avançar por este tempo, a conversão travou: desiste e o vídeo sobe como veio. */
const PARADO_MS = 45_000;

/**
 * Regrava o vídeo conforme o alvo. Devolve null quando não deu ou não valeu a pena (ver o
 * topo do arquivo): quem chama sobe o original.
 * @param andamento recebe de 0 a 1
 */
export async function comprimirVideo(
	arquivo: Blob,
	alvo: Extract<AlvoDoVideo, { comprimir: true }>,
	andamento?: (fracao: number) => void
): Promise<VideoComprimido | null> {
	if (!(await podeComprimirVideo())) return null;
	const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, Quality } = await import('mediabunny');
	const input = new Input({ source: new BlobSource(arquivo), formats: ALL_FORMATS });
	let relogio: ReturnType<typeof setTimeout> | undefined;
	try {
		const imagem = await input.getPrimaryVideoTrack();
		if (!imagem || (await imagem.hasHighDynamicRange())) return null;

		const destino = new BufferTarget();
		// fastStart: o índice vai no começo do arquivo, como o Instagram pede.
		const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: destino });
		const conversao = await Conversion.init({
			input,
			output,
			tracks: 'primary',
			video: {
				width: alvo.largura,
				height: alvo.altura,
				fit: 'fill',
				codec: 'avc',
				quality: new Quality({ bitrate: alvo.bitrate }),
				forceTranscode: true,
				// A rotação vai aplicada na imagem, e não num aviso do arquivo que o leitor pode ignorar.
				allowTransformationMetadata: false
			},
			// Som em AAC: o que já é AAC é copiado como está; o resto é regravado.
			audio: { codec: 'aac' }
		});
		// Faixa que não pôde ser convertida (som num formato que o navegador não grava, por
		// exemplo) sairia do arquivo: melhor subir o original inteiro.
		if (!conversao.isValid || conversao.discardedTracks.length) return null;

		const vigiar = () => {
			clearTimeout(relogio);
			relogio = setTimeout(() => void conversao.cancel(), PARADO_MS);
		};
		conversao.onProgress = (p) => {
			vigiar();
			andamento?.(Math.min(1, Math.max(0, p)));
		};
		vigiar();
		await conversao.execute();

		if (!destino.buffer) return null;
		const saida = new Blob([destino.buffer], { type: 'video/mp4' });
		if (saida.size >= arquivo.size * GANHO_MINIMO) return null;
		return { arquivo: saida, largura: alvo.largura, altura: alvo.altura };
	} catch (e) {
		console.warn('[plany] o vídeo não foi comprimido e sobe como veio:', e);
		return null;
	} finally {
		clearTimeout(relogio);
		input.dispose();
	}
}
