<script lang="ts">
	// A miniatura do post: a primeira mídia (a foto reduzida, ou o quadro do vídeo) com o
	// ícone do tipo por cima. Foto antiga, sem miniatura, mostra o próprio arquivo. Sem imagem
	// (vídeo que o navegador não conseguiu fotografar), um degradê.
	import { ICONE_DO_TIPO } from './icones';
	import type { Post } from '$lib/plany/tipos';

	let { post, tamanho = 32, icone = true }: { post: Pick<Post, 'tipo' | 'midias'>; tamanho?: number; icone?: boolean } = $props();

	const primeira = $derived([...post.midias].sort((a, b) => a.ordem - b.ordem)[0]);
	const imagem = $derived(
		primeira ? (primeira.miniatura_url ?? (primeira.tipo === 'imagem' && !primeira.arquivo_apagado_em ? primeira.url_publica : null)) : null
	);
	const Ico = $derived(ICONE_DO_TIPO[post.tipo]);
</script>

<span
	class="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[6px] bg-bg text-white"
	style:width="{tamanho}px"
	style:height="{tamanho}px"
	style:background={imagem ? undefined : 'linear-gradient(135deg,#c4b5fd,#1e3a8a)'}
>
	{#if imagem}
		<img src={imagem} alt="" loading="lazy" class="size-full object-cover" />
	{/if}
	{#if icone}
		<span class="absolute grid place-items-center rounded-full bg-black/35 p-[3px]">
			<Ico size={Math.max(10, Math.round(tamanho / 3))} strokeWidth={2.25} />
		</span>
	{/if}
</span>
