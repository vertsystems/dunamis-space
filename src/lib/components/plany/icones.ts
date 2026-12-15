// O ícone de cada tipo de post do Plany (cartões do calendário, fila e editor).
import { CircleDashed, Clapperboard, Film, Image, Images } from '@lucide/svelte';
import type { Formato } from '$lib/plany/regras';
import type { TipoPost } from '$lib/plany/tipos';

export const ICONE_DO_TIPO: Record<TipoPost, typeof Image> = {
	feed_foto: Image,
	carrossel: Images,
	reels: Clapperboard,
	story_foto: CircleDashed,
	story_video: Film
};

/** O ícone de cada formato, nos botões do editor. */
export const ICONE_DO_FORMATO: Record<Formato, typeof Image> = {
	feed: Images,
	reels: Clapperboard,
	story: CircleDashed
};
