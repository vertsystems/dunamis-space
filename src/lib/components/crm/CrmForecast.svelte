<script lang="ts">
	import { Card } from '$lib/components/ui';
	import { formatBRL, stageDot, type Forecast } from '$lib/crm';

	let { forecast }: { forecast: Forecast } = $props();

	const maxPond = $derived(Math.max(1, ...forecast.por_stage.map((s) => s.ponderado)));
	const temNegocios = $derived(forecast.por_stage.some((s) => s.qtd > 0));
</script>

<Card>
	<!-- No celular o valor desce para baixo do título (flex-wrap) em vez de espremer
	     a descrição em três linhas; a partir do sm volta para a direita. sm:ml-auto:
	     se quebrar de linha num card estreito (computador compacto), o valor encosta
	     na borda direita em vez de ficar solto no meio. -->
	<div class="mb-3 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
		<div class="min-w-0">
			<h2 class="text-sm font-semibold text-navy">Previsão de receita</h2>
			<p class="text-xs text-grey">Ponderada pela probabilidade das etapas</p>
		</div>
		<div class="min-w-0 sm:ml-auto sm:text-right">
			<div class="text-xl font-bold text-brand tabular-nums [overflow-wrap:anywhere] sm:text-2xl">
				{formatBRL(forecast.total_ponderado)}
			</div>
			<div class="text-xs text-grey">de {formatBRL(forecast.total_aberto)} em aberto</div>
		</div>
	</div>

	{#if forecast.mes_valor > 0}
		<div class="mb-3 rounded-[var(--radius)] bg-bg px-3 py-2 text-xs text-slate">
			Previsto fechar este mês:
			<span class="font-semibold text-navy">{formatBRL(forecast.mes_valor)}</span>
			<span class="text-grey">(ponderado {formatBRL(forecast.mes_ponderado)})</span>
		</div>
	{/if}

	{#if temNegocios}
		<!-- Celular: nome e valor numa linha, a barra embaixo com a largura toda (em
		     três colunas o nome sobrava com 5 letras). A partir do sm, a linha única. -->
		<div class="space-y-2.5 sm:space-y-2">
			{#each forecast.por_stage as s (s.stage_id)}
				<div class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-xs sm:flex">
					<span class="flex min-w-0 items-center gap-1.5 text-slate sm:w-32 sm:shrink-0" title={s.nome}>
						<span class="size-2 shrink-0 rounded-full {stageDot(s.cor)}"></span>
						<span class="truncate">{s.nome}</span>
						<span class="shrink-0 text-grey">{s.prob}%</span>
					</span>
					<div
						class="col-span-2 row-start-2 h-2 overflow-hidden rounded-[var(--radius-sm)] bg-bg sm:h-3 sm:min-w-6 sm:flex-1"
					>
						<div
							class="h-full {stageDot(s.cor)}"
							style="width: {Math.round((s.ponderado / maxPond) * 100)}%"
						></div>
					</div>
					<!-- min-w em vez de w fixo: "R$ 1.250.000,00" não cabe em 6rem e vazava. -->
					<span
						class="col-start-2 row-start-1 whitespace-nowrap text-right text-navy tabular-nums sm:min-w-24 sm:shrink-0"
						>{formatBRL(s.ponderado)}</span
					>
				</div>
			{/each}
		</div>
	{:else}
		<p class="py-4 text-center text-sm text-grey">Nenhum negócio em aberto neste funil.</p>
	{/if}
</Card>
