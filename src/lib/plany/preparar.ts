// Plany — preparo das mídias no navegador, antes de subir (roteiro, "O que o painel faz
// sozinho no upload"). Só roda no navegador (canvas, vídeo, XHR); as contas de medida
// estão em armazenamento.ts, com teste.
//
//   Foto: PNG, WebP, HEIC e JPEG viram JPEG em sRGB, recortados pelo centro quando a
//   pessoa escolheu um recorte, e reduzidos (feed até 1440 de largura; story até 1080 x
//   1920). Sobem com nome aleatório e simples (<uuid>.jpg). HEIC só abre onde o navegador
//   sabe ler (Safari): nos outros, a tela pede JPEG ou PNG.
//   Vídeo: sobe como está (MP4 ou MOV), e um quadro dele vira a miniatura do calendário.
//   Toda mídia sobe com uma miniatura: é o que fica quando a faxina apaga o original.
//   Envio: direto do navegador para o Storage, com a sessão de quem está logado (a Vercel
//   não aceita arquivo acima de 4,5 MB passando por ela). O bucket só aceita JPEG, MP4 e
//   MOV, e só de quem tem "editar" no Plany.

import { BUCKET, FOTO_MAX_BYTES, medidasDaFoto } from './armazenamento';
import type { TipoPost } from './tipos';

export type FotoPronta = { arquivo: Blob; largura: number; altura: number };

function canvas(largura: number, altura: number) {
	const c = document.createElement('canvas');
	c.width = largura;
	c.height = altura;
	const ctx = c.getContext('2d', { colorSpace: 'srgb' } as CanvasRenderingContext2DSettings);
	if (!ctx) throw new Error('Este navegador não conseguiu preparar a imagem.');
	ctx.imageSmoothingEnabled = true;
	ctx.imageSmoothingQuality = 'high';
	return { c, ctx };
}

const paraJpeg = (c: HTMLCanvasElement, qualidade: number) =>
	new Promise<Blob>((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('Não deu para converter a imagem.'))), 'image/jpeg', qualidade));

/** Converte a foto para o JPEG que sobe. recorte = largura/altura (4/5, 1, 1.91) ou null. */
export async function prepararFoto(arquivo: Blob, tipo: TipoPost | 'capa', recorte: number | null): Promise<FotoPronta> {
	let bmp: ImageBitmap;
	try {
		bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
	} catch {
		throw new Error('Este navegador não abre esta foto. Exporte como JPEG ou PNG e envie de novo.');
	}
	try {
		const { corte, saida } = medidasDaFoto(bmp.width, bmp.height, tipo, recorte);
		const { c, ctx } = canvas(saida.largura, saida.altura);
		// fundo branco: PNG com transparência não vira preto no JPEG
		ctx.fillStyle = '#fff';
		ctx.fillRect(0, 0, saida.largura, saida.altura);
		ctx.drawImage(bmp, corte.x, corte.y, corte.largura, corte.altura, 0, 0, saida.largura, saida.altura);
		for (const q of [0.9, 0.82, 0.72, 0.6]) {
			const jpeg = await paraJpeg(c, q);
			if (jpeg.size <= FOTO_MAX_BYTES) return { arquivo: jpeg, largura: saida.largura, altura: saida.altura };
		}
		throw new Error('A foto ficou acima de 8 MB mesmo comprimida. Envie uma versão menor.');
	} finally {
		bmp.close();
	}
}

/** Largura da miniatura, da foto e do vídeo. */
const LARGURA_DA_MINIATURA = 480;

/**
 * A foto em JPEG pequeno (480 de largura), para o calendário e a fila. É o que fica do
 * post depois que a faxina apaga o arquivo original (limpeza.ts). null se não der: a foto
 * sobe sem miniatura, e aí o original não é apagado.
 */
export async function miniaturaDaFoto(foto: Blob): Promise<Blob | null> {
	try {
		const bmp = await createImageBitmap(foto);
		try {
			const l = Math.min(LARGURA_DA_MINIATURA, bmp.width);
			const { c, ctx } = canvas(l, Math.max(1, Math.round((bmp.height / bmp.width) * l)));
			ctx.drawImage(bmp, 0, 0, c.width, c.height);
			return await paraJpeg(c, 0.8);
		} finally {
			bmp.close();
		}
	} catch {
		return null;
	}
}

export type MedidaDoVideo = { largura: number; altura: number; duracao: number };

/** Abre o vídeo só para ler as medidas e a duração. */
export function medirVideo(url: string): Promise<MedidaDoVideo> {
	return new Promise((ok, falha) => {
		const v = document.createElement('video');
		v.preload = 'metadata';
		v.muted = true;
		v.playsInline = true;
		v.onloadedmetadata = () => ok({ largura: v.videoWidth, altura: v.videoHeight, duracao: Math.round(v.duration * 10) / 10 });
		v.onerror = () => falha(new Error('não abriu'));
		v.src = url;
	});
}

/**
 * Um quadro do vídeo em JPEG pequeno (480 de largura), para o calendário e a fila. Se o
 * navegador não conseguir (codec que ele não toca), devolve null: o post sobe sem miniatura.
 */
export function quadroDoVideo(url: string, segundo = 1): Promise<Blob | null> {
	return new Promise((ok) => {
		const v = document.createElement('video');
		let feito = false;
		const fim = (b: Blob | null) => {
			if (feito) return;
			feito = true;
			clearTimeout(relogio);
			v.removeAttribute('src');
			v.load();
			ok(b);
		};
		const relogio = setTimeout(() => fim(null), 15_000);
		v.preload = 'auto';
		v.muted = true;
		v.playsInline = true;
		v.crossOrigin = 'anonymous';
		v.onloadedmetadata = () => {
			v.currentTime = Math.min(Math.max(0, segundo), Math.max(0, v.duration - 0.1));
		};
		v.onseeked = async () => {
			try {
				const l = LARGURA_DA_MINIATURA;
				const a = Math.max(1, Math.round((v.videoHeight / v.videoWidth) * l));
				const { c, ctx } = canvas(l, a);
				ctx.drawImage(v, 0, 0, l, a);
				fim(await paraJpeg(c, 0.8));
			} catch {
				fim(null);
			}
		};
		v.onerror = () => fim(null);
		v.src = url;
	});
}

export type Envio = {
	urlDoSupabase: string;
	chavePublica: string;
	/** access_token da sessão de quem está logado: o RLS do bucket confere o "editar". */
	token: string;
};

/**
 * Sobe um arquivo para o bucket do Plany, com o andamento (0 a 1). XHR em vez do
 * supabase-js porque ele não informa o andamento, e vídeo de Reels pode ter 300 MB.
 */
export function enviarArquivo(envio: Envio, caminho: string, arquivo: Blob, tipo: string, andamento?: (fracao: number) => void): Promise<void> {
	return new Promise((ok, falha) => {
		const xhr = new XMLHttpRequest();
		xhr.open('POST', `${envio.urlDoSupabase.replace(/\/+$/, '')}/storage/v1/object/${BUCKET}/${caminho}`);
		xhr.setRequestHeader('authorization', `Bearer ${envio.token}`);
		xhr.setRequestHeader('apikey', envio.chavePublica);
		xhr.setRequestHeader('content-type', tipo);
		xhr.setRequestHeader('x-upsert', 'false');
		xhr.setRequestHeader('cache-control', 'max-age=31536000');
		xhr.upload.onprogress = (e) => e.lengthComputable && andamento?.(e.loaded / e.total);
		xhr.onload = () => {
			if (xhr.status >= 200 && xhr.status < 300) return ok();
			let motivo = '';
			try {
				motivo = JSON.parse(xhr.responseText)?.message ?? '';
			} catch {
				/* resposta sem JSON */
			}
			if (xhr.status === 413 || /maximum allowed size|too large/i.test(motivo))
				return falha(new Error('O arquivo passa do limite que o armazenamento aceita. Exporte uma versão mais leve.'));
			if (xhr.status === 403 || /row-level security/i.test(motivo)) return falha(new Error('Você não tem permissão para enviar mídias no Plany.'));
			if (/mime type/i.test(motivo)) return falha(new Error('Formato que o armazenamento não aceita (só JPEG, MP4 e MOV).'));
			falha(new Error(`O envio falhou${motivo ? `: ${motivo}` : ''}. Tente de novo.`));
		};
		xhr.onerror = () => falha(new Error('A conexão caiu durante o envio. Tente de novo.'));
		xhr.send(arquivo);
	});
}
