<script lang="ts">
	// O funil desenhado como funil: cada etapa com a largura proporcional ao
	// número de negócios, para a estrangulada aparecer de relance.
	import { Card } from '$lib/components/ui';
	import { formatBRL, stageDot, type ForecastStage } from '$lib/crm';

	let { etapas }: { etapas: ForecastStage[] } = $props();

	const maxQtd = $derived(Math.max(1, ...etapas.map((e) => e.qtd)));
	const total = $derived(etapas.reduce((s, e) => s + e.qtd, 0));
</script>

<Card>
	<div class="mb-3 flex items-baseline justify-between gap-2">
		<div class="min-w-0">
			<h2 class="text-sm font-semibold text-navy">Funil</h2>
			<p class="text-xs text-grey">Negócios abertos em cada etapa</p>
		</div>
		<span class="text-xs text-grey tabular-nums">{total} em aberto</span>
	</div>

	{#if total === 0}
		<p class="py-6 text-center text-sm text-grey">Nenhum negócio em aberto neste funil.</p>
	{:else}
		<!-- Celular: nome e valor em cima, a barra embaixo com a largura toda. A partir
		     do sm, a linha única de sempre. -->
		<div class="space-y-2 sm:space-y-1.5">
			{#each etapas as e (e.stage_id)}
				{@const largura = Math.max(6, Math.round((e.qtd / maxQtd) * 100))}
				<div
					class="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-[var(--radius-sm)] px-1 py-1 sm:flex"
				>
					<span class="flex min-w-0 items-center gap-1.5 text-xs text-slate sm:w-32 sm:shrink-0" title={e.nome}>
						<span class="size-2 shrink-0 rounded-full {stageDot(e.cor)}"></span>
						<span class="truncate">{e.nome}</span>
					</span>
					<span class="col-span-2 row-start-2 flex h-6 items-center sm:min-w-8 sm:flex-1">
						<span
							class="flex h-6 min-w-7 items-center justify-end rounded-[var(--radius-sm)] px-2 text-xs font-semibold text-white {stageDot(
								e.cor
							)}"
							style="width: {largura}%"
						>
							{e.qtd}
						</span>
					</span>
					<span
						class="col-start-2 row-start-1 whitespace-nowrap text-right text-xs tabular-nums text-navy sm:min-w-24 sm:shrink-0"
					>
						{formatBRL(e.valor)}
					</span>
				</div>
			{/each}
		</div>
	{/if}
</Card>
