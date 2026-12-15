<script lang="ts" module>
	export type MidiaDaPrevia = {
		id: string;
		tipo: 'imagem' | 'video';
		largura: number | null;
		altura: number | null;
		cor?: string;
		/** endereço local (URL.createObjectURL) do arquivo escolhido */
		urlLocal?: string | null;
		/** a miniatura, para quando o arquivo original já saiu do dspace */
		miniatura?: string | null;
	};
</script>

<script lang="ts">
	// Prévia do post como ele aparece no Instagram (roteiro, tela 3, item 7). Não é pixel a
	// pixel: mostra o enquadramento, a ordem do carrossel e onde a legenda corta no "mais".
	// No Story com várias mídias cada uma é um story: as setas passam de um para o outro.
	import { Bookmark, Heart, MessageCircle, Play, SendHorizontal, Music2, Images } from '@lucide/svelte';
	import type { TipoPost } from '$lib/plany/tipos';

	let {
		usuario,
		foto = null,
		tipo,
		midias,
		legenda,
		colaboradores = [],
		mostrarNoFeed = true
	}: {
		usuario: string;
		foto?: string | null;
		tipo: TipoPost;
		midias: MidiaDaPrevia[];
		legenda: string;
		colaboradores?: string[];
		mostrarNoFeed?: boolean;
	} = $props();

	let indice = $state(0);
	const atual = $derived(midias[Math.min(indice, Math.max(midias.length - 1, 0))]);
	const story = $derived(tipo === 'story_foto' || tipo === 'story_video');
	const vertical = $derived(story || tipo === 'reels');

	// O feed mostra entre 4:5 e 1,91:1; o carrossel inteiro segue a proporção do primeiro item.
	const proporcao = $derived.by(() => {
		if (vertical) return 9 / 16;
		const m = midias[0];
		if (!m?.largura || !m.altura) return 1;
		return Math.min(1.91, Math.max(0.8, m.largura / m.altura));
	});

	const colabs = $derived(colaboradores.map((c) => c.trim().replace(/^@/, '')).filter(Boolean));
	// hashtags e @ em azul, como no app
	const partes = $derived(legenda.split(/((?:^|\s)[#@][\p{L}\p{N}_.]+)/u).filter((p) => p !== ''));

	$effect(() => {
		if (indice > midias.length - 1) indice = 0;
	});
</script>

{#snippet midia(m: MidiaDaPrevia | undefined)}
	{#if m?.urlLocal && m.tipo === 'imagem'}
		<img src={m.urlLocal} alt="" class="size-full object-cover" />
	{:else if m?.urlLocal && m.tipo === 'video'}
		<!-- svelte-ignore a11y_media_has_caption -->
		<video src={m.urlLocal} class="size-full object-cover" muted autoplay loop playsinline></video>
	{:else if m?.miniatura}
		<img src={m.miniatura} alt="" class="size-full object-cover" />
	{:else}
		<div class="grid size-full place-items-center text-white/80" style:background={m?.cor ?? '#e4e7ec'}>
			{#if !m}<span class="text-xs text-grey">sem mídia</span>{/if}
		</div>
	{/if}
{/snippet}

{#snippet avatar(tam: string)}
	{#if foto}
		<img src={foto} alt="" class="{tam} shrink-0 rounded-full bg-white object-contain p-px ring-2 ring-[#e1306c]/70" />
	{:else}
		<span class="{tam} shrink-0 rounded-full bg-gradient-to-br from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] p-[2px]">
			<span class="grid size-full place-items-center rounded-full bg-white text-[9px] font-bold uppercase text-navy">{usuario[0] ?? '?'}</span>
		</span>
	{/if}
{/snippet}

<div class="mx-auto w-full max-w-[300px] overflow-hidden rounded-[22px] border-[6px] border-navy bg-white shadow-lg">
	{#if story}
		<div class="relative" style:aspect-ratio="9 / 16">
			{@render midia(atual)}
			<div class="absolute inset-x-0 top-0 bg-gradient-to-b from-black/45 to-transparent p-2.5">
				<!-- um traço por story, como no app: os anteriores cheios, o atual pela metade -->
				<div class="mb-2 flex gap-[3px]">
					{#each midias.length ? midias : [null] as m, i (m?.id ?? i)}
						<div class="h-[2px] flex-1 overflow-hidden rounded-full bg-white/40"><div class="h-full bg-white {i < indice ? 'w-full' : i === indice ? 'w-1/2' : 'w-0'}"></div></div>
					{/each}
				</div>
				<div class="flex items-center gap-2 text-white">
					{@render avatar('size-7')}
					<span class="text-xs font-semibold">{usuario}</span>
					<span class="text-[11px] text-white/80">agora</span>
				</div>
			</div>
			{#if atual?.tipo === 'video'}<Play size={34} class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/85" fill="currentColor" />{/if}
			{#if midias.length > 1}
				<span class="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">{indice + 1}/{midias.length}</span>
				{#if indice > 0}
					<button class="absolute left-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-white/85 pointer-coarse:size-10 text-navy shadow" onclick={() => indice--} aria-label="Story anterior">‹</button>
				{/if}
				{#if indice < midias.length - 1}
					<button class="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-white/85 pointer-coarse:size-10 text-navy shadow" onclick={() => indice++} aria-label="Próximo story">›</button>
				{/if}
			{/if}
		</div>
	{:else}
		<div class="flex items-center gap-2 px-2.5 py-2">
			{@render avatar('size-7')}
			<p class="min-w-0 flex-1 truncate text-[12px] leading-tight text-[#262626]">
				<strong>{usuario}</strong>{#if colabs.length}<span> e <strong>{colabs.length === 1 ? colabs[0] : `${colabs.length} outros`}</strong></span>{/if}
				{#if tipo === 'reels'}<span class="flex items-center gap-1 text-[10px] text-[#737373]"><Music2 size={10} /> Áudio original</span>{/if}
			</p>
			<span class="text-[#262626]">···</span>
		</div>
		<div class="relative bg-bg" style:aspect-ratio={proporcao}>
			{@render midia(atual)}
			{#if tipo === 'reels'}
				<Play size={38} class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/85" fill="currentColor" />
			{/if}
			{#if tipo === 'carrossel' && midias.length > 1}
				<span class="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">{indice + 1}/{midias.length}</span>
				{#if indice > 0}
					<button class="absolute left-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-white/85 pointer-coarse:size-10 text-navy shadow" onclick={() => indice--} aria-label="Anterior">‹</button>
				{/if}
				{#if indice < midias.length - 1}
					<button class="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-white/85 pointer-coarse:size-10 text-navy shadow" onclick={() => indice++} aria-label="Próxima">›</button>
				{/if}
			{/if}
		</div>
		<div class="flex items-center gap-3 px-2.5 pt-2 text-[#262626]">
			<Heart size={20} /><MessageCircle size={20} /><SendHorizontal size={20} />
			<span class="flex flex-1 justify-center gap-1">
				{#if tipo === 'carrossel' && midias.length > 1}
					{#each midias as m, i (m.id)}
						<span class="size-1.5 rounded-full {i === indice ? 'bg-[#0095f6]' : 'bg-[#c7c7c7]'}"></span>
					{/each}
				{/if}
			</span>
			<Bookmark size={20} />
		</div>
		<p class="line-clamp-3 px-2.5 pb-3 pt-1.5 text-[12px] leading-snug whitespace-pre-line text-[#262626]">
			<strong>{usuario}</strong>
			{#each partes as p, i (i)}{#if /^\s?[#@]/.test(p)}<span class="text-[#00376b]">{p}</span>{:else}{p}{/if}{/each}
			{#if !legenda}<span class="text-[#737373]">sem legenda</span>{/if}
		</p>
		{#if tipo === 'reels' && !mostrarNoFeed}
			<p class="flex items-center gap-1 border-t border-grey-200 px-2.5 py-1.5 text-[10px] text-grey"><Images size={11} /> Só na aba Reels, fora do feed</p>
		{/if}
	{/if}
</div>
