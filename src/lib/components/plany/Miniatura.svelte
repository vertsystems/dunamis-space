<script lang="ts">
	// A miniatura do post: a primeira mídia (na prévia, um degradê no lugar da foto) com o
	// ícone do tipo por cima.
	import { ICONE_DO_TIPO } from './icones';
	import type { Post } from '$lib/plany/tipos';

	let { post, tamanho = 32, icone = true }: { post: Pick<Post, 'tipo' | 'midias'>; tamanho?: number; icone?: boolean } = $props();

	const primeira = $derived([...post.midias].sort((a, b) => a.ordem - b.ordem)[0]);
	const Ico = $derived(ICONE_DO_TIPO[post.tipo]);
</script>

<span
	class="relative inline-grid shrink-0 place-items-center overflow-hidden rounded-[6px] bg-bg text-white"
	style:width="{tamanho}px"
	style:height="{tamanho}px"
	style:background={primeira?.url_publica ? undefined : primeira?.cor}
>
	{#if primeira?.url_publica && primeira.tipo === 'imagem'}
		<img src={primeira.url_publica} alt="" class="size-full object-cover" />
	{/if}
	{#if icone}
		<span class="absolute grid place-items-center rounded-full bg-black/35 p-[3px]">
			<Ico size={Math.max(10, Math.round(tamanho / 3))} strokeWidth={2.25} />
		</span>
	{/if}
</span>
