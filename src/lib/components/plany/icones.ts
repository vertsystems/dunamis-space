// O ícone de cada tipo de post do Plany (cartões do calendário, fila e editor).
import { CircleDashed, Clapperboard, Film, Image, Images } from '@lucide/svelte';
import type { TipoPost } from '$lib/plany/tipos';

export const ICONE_DO_TIPO: Record<TipoPost, typeof Image> = {
	feed_foto: Image,
	carrossel: Images,
	reels: Clapperboard,
	story_foto: CircleDashed,
	story_video: Film
};
