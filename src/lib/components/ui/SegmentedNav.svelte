<script lang="ts" module>
	export type Segment = { label: string; href: string };
</script>

<script lang="ts">
	// Abas que são links (uma rota por aba). Mesmo comportamento das Tabs no
	// celular: a faixa rola de lado dentro de si e a aba atual fica à vista.
	import { mostrarAtiva } from './Tabs.svelte';

	let { items, current }: { items: Segment[]; current: string } = $props();

	let faixa = $state<HTMLElement | null>(null);

	$effect(() => {
		void current;
		mostrarAtiva(faixa);
	});
</script>

<div
	bind:this={faixa}
	class="inline-block min-w-0 max-w-full overflow-x-auto rounded-[var(--radius)] align-middle [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
>
	<div class="inline-flex gap-0.5 rounded-[var(--radius)] bg-bg p-1">
		{#each items as it (it.href)}
			{#if it.label === current}
				<span
					aria-current="page"
					class="inline-flex shrink-0 items-center whitespace-nowrap rounded-[var(--radius-sm)] bg-surface px-3.5 py-1.5 text-sm font-semibold text-navy shadow-sm pointer-coarse:min-h-10"
					>{it.label}</span
				>
			{:else}
				<a
					href={it.href}
					class="inline-flex shrink-0 items-center whitespace-nowrap rounded-[var(--radius-sm)] px-3.5 py-1.5 text-sm font-medium text-slate transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/35 pointer-coarse:min-h-10"
					>{it.label}</a
				>
			{/if}
		{/each}
	</div>
</div>
