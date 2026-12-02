<script lang="ts" module>
	export type Tab = { value: string; label: string };
	/** Rola a faixa só o necessário para a aba ativa ficar inteira à vista. */
	export function mostrarAtiva(faixa: HTMLElement | null) {
		const ativa = faixa?.querySelector<HTMLElement>('[data-state="active"], [aria-current="page"]');
		if (!faixa || !ativa) return;
		const f = faixa.getBoundingClientRect();
		const a = ativa.getBoundingClientRect();
		if (a.left < f.left) faixa.scrollLeft -= f.left - a.left + 8;
		else if (a.right > f.right) faixa.scrollLeft += a.right - f.right + 8;
	}
</script>

<script lang="ts">
	// Segmented control acessível (teclado + roving focus) sobre Bits UI.
	//
	// Celular: com muitas abas a faixa não quebra a linha nem empurra a página —
	// ela rola de lado dentro de si mesma, e a aba ativa é trazida para a vista.
	import { Tabs } from 'bits-ui';

	let {
		items,
		value = $bindable(),
		class: extra = ''
	}: { items: Tab[]; value: string; class?: string } = $props();

	let faixa = $state<HTMLElement | null>(null);

	$effect(() => {
		void value;
		mostrarAtiva(faixa);
	});
</script>

<Tabs.Root bind:value class="inline-block min-w-0 max-w-full {extra}">
	<div
		bind:this={faixa}
		class="max-w-full overflow-x-auto rounded-[var(--radius)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
	>
		<Tabs.List class="inline-flex gap-0.5 rounded-[var(--radius)] bg-bg p-1">
			{#each items as it (it.value)}
				<Tabs.Trigger
					value={it.value}
					class="shrink-0 cursor-pointer whitespace-nowrap rounded-[var(--radius-sm)] px-3.5 py-1.5 text-sm font-medium text-slate transition-all duration-150 hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/35 data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-navy data-[state=active]:shadow-sm pointer-coarse:min-h-10"
				>
					{it.label}
				</Tabs.Trigger>
			{/each}
		</Tabs.List>
	</div>
</Tabs.Root>
