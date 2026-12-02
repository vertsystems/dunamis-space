// Plany — onde as mídias ficam (bucket público plany-midias, migration 0114) e as contas
// de medida do preparo das fotos. Tudo puro, sem navegador: o preparo em si (canvas, vídeo)
// está em preparar.ts, e o servidor usa este arquivo para conferir o que a tela mandou.
//
// O Instagram baixa a mídia por um link público, e nome com acento ou espaço dá erro. Por
// isso cada arquivo sobe com um nome aleatório e simples: <uuid>.jpg, <uuid>.mp4 ou .mov.
// A miniatura de vídeo é <uuid>-mini.jpg; a capa própria do Reels, <uuid>-capa.jpg.

import type { TipoPost } from './tipos';

export const BUCKET = 'plany-midias';

/**
 * Teto por arquivo: 50 MB, o máximo do plano atual do Supabase (medido em 02/12/2026: 49 MB
 * sobe, 60 MB volta "EntityTooLarge"). O Instagram aceita mais (Story 100 MB, Reels 300 MB);
 * as regras dele estão em regras.ts. Subir este teto pede o plano pago do Supabase, e o
 * file_size_limit do bucket (migration 0114) muda junto.
 */
export const TETO_DO_BUCKET = 50 * 1024 * 1024;

/** null se o arquivo cabe no armazenamento; senão o motivo. */
export function problemaDoTeto(tamanhoBytes: number | null | undefined): string | null {
	if (!tamanhoBytes || tamanhoBytes <= TETO_DO_BUCKET) return null;
	const mb = Math.ceil(tamanhoBytes / 1024 / 1024);
	return `O arquivo tem ${mb} MB, e o armazenamento do dspace aceita até ${TETO_DO_BUCKET / 1024 / 1024} MB por arquivo. Exporte uma versão mais leve.`;
}
/** Foto que sobe: o Instagram aceita até 8 MB. */
export const FOTO_MAX_BYTES = 8 * 1024 * 1024;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const CAMINHO = new RegExp(`^${UUID}(?:-mini|-capa)?\\.(?:jpg|mp4|mov)$`);

/** Só nomes que a própria tela gera: nada de pasta, ponto-ponto ou nome escolhido à mão. */
export const caminhoValido = (caminho: unknown): caminho is string => typeof caminho === 'string' && CAMINHO.test(caminho);

/** O link público do arquivo (o servidor recalcula; não confia no que vem da tela). */
export function urlPublica(urlDoSupabase: string, caminho: string) {
	return `${urlDoSupabase.replace(/\/+$/, '')}/storage/v1/object/public/${BUCKET}/${caminho}`;
}

export const caminhoDaMiniatura = (id: string) => `${id}-mini.jpg`;
export const caminhoDaCapa = (id: string) => `${id}-capa.jpg`;

// ------------------------------------------------------------------ medidas da foto

/** Largura máxima da foto de feed e de carrossel (o Instagram aceita de 320 a 1440 px). */
export const LARGURA_MAX_FEED = 1440;
/** Story e capa do Reels: cabem em 1080 x 1920 (9:16). */
export const CAIXA_VERTICAL = { largura: 1080, altura: 1920 } as const;

export type Retangulo = { x: number; y: number; largura: number; altura: number };

/**
 * Onde cortar e de que tamanho sai a foto.
 * - recorte (largura/altura, ex.: 4/5): corta pelo centro nessa proporção
 * - feed e carrossel: reduz até 1440 de largura; story e capa: até caber em 1080 x 1920
 * - nunca amplia: foto pequena continua pequena (e a regra dos 320 px avisa)
 */
export function medidasDaFoto(largura: number, altura: number, tipo: TipoPost | 'capa', recorte: number | null = null) {
	let corte: Retangulo = { x: 0, y: 0, largura, altura };
	if (recorte && largura > 0 && altura > 0) {
		const atual = largura / altura;
		if (atual > recorte) {
			const l = Math.round(altura * recorte);
			corte = { x: Math.floor((largura - l) / 2), y: 0, largura: l, altura };
		} else if (atual < recorte) {
			const a = Math.round(largura / recorte);
			corte = { x: 0, y: Math.floor((altura - a) / 2), largura, altura: a };
		}
	}
	const vertical = tipo === 'story_foto' || tipo === 'capa';
	const escala = vertical
		? Math.min(1, CAIXA_VERTICAL.largura / corte.largura, CAIXA_VERTICAL.altura / corte.altura)
		: Math.min(1, LARGURA_MAX_FEED / corte.largura);
	return {
		corte,
		saida: { largura: Math.max(1, Math.round(corte.largura * escala)), altura: Math.max(1, Math.round(corte.altura * escala)) }
	};
}
