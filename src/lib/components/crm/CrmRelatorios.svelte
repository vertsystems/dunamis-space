<script lang="ts">
	import { Card, DataTable } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
	import { formatBRL, type MotivoPerdaLinha, type OrigemLinha } from '$lib/crm';

	let { motivos, origens }: { motivos: MotivoPerdaLinha[]; origens: OrigemLinha[] } = $props();

	// Números que se comparam por coluna: no celular a tabela continua tabela e
	// rola de lado dentro do cartão (modo "rolar"), com a origem presa à esquerda.
	const colunas: ColumnDef<OrigemLinha>[] = [
		{
			id: 'origem',
			accessorFn: (o) => o.origem,
			sortingFn: (a, b) => a.original.origem.localeCompare(b.original.origem, 'pt-BR'),
			meta: { label: 'Origem' }
		},
		{ id: 'leads', accessorFn: (o) => o.leads, meta: { label: 'Leads', thClass: 'text-right' } },
		{ id: 'negocios', accessorFn: (o) => o.negocios, meta: { label: 'Neg.', thClass: 'text-right' } },
		{ id: 'ganhos', accessorFn: (o) => o.ganhos, meta: { label: 'Ganhos', thClass: 'text-right' } },
		{ id: 'valor', accessorFn: (o) => o.valor_ganho, meta: { label: 'Valor', thClass: 'text-right' } },
		{ id: 'conversao', accessorFn: (o) => o.conversao, meta: { label: 'Conv.', thClass: 'text-right' } }
	];

	const maxMotivo = $derived(Math.max(1, ...motivos.map((m) => m.qtd)));
	const totalPerdidos = $derived(motivos.reduce((s, m) => s + m.qtd, 0));
</script>

<div class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
	<!-- Motivos de perda -->
	<Card>
		<div class="mb-4 flex items-center justify-between gap-2">
			<h2 class="text-sm font-semibold text-navy">Por que perdemos</h2>
			<span class="shrink-0 text-xs text-grey">{totalPerdidos} perdido{totalPerdidos === 1 ? '' : 's'}</span>
		</div>
		{#if motivos.length}
			<div class="space-y-3">
				{#each motivos as m (m.motivo)}
					<div>
						<div class="mb-1 flex items-center justify-between gap-2 text-sm">
							<span class="truncate text-navy" title={m.motivo}>{m.motivo}</span>
							<span class="shrink-0 text-grey tabular-nums">{m.qtd} · {formatBRL(m.valor)}</span>
						</div>
						<div class="h-2.5 overflow-hidden rounded-full bg-bg">
							<div
								class="h-full rounded-full bg-brand-danger"
								style="width: {Math.round((m.qtd / maxMotivo) * 100)}%"
							></div>
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<p class="py-6 text-center text-sm text-grey">Nenhum negócio perdido ainda. 🎯</p>
		{/if}
	</Card>

	<!-- Origem dos leads -->
	<Card padding="none" class="overflow-hidden">
		<div class="border-b border-grey-200 px-5 py-4">
			<h2 class="text-sm font-semibold text-navy">Origem dos leads</h2>
			<p class="text-xs text-grey">Conversão por canal de entrada</p>
		</div>
		{#if origens.length}
			<DataTable columns={colunas} data={origens} celular="rolar">
				{#snippet row(r)}
					{@const o = r.original}
					<!-- px-4 em todas: casa com o cabeçalho da DataTable (números alinhados). -->
					<tr class="border-b border-grey-200/60 last:border-0">
						<td class="px-4 py-2.5 text-navy">{o.origem}</td>
						<td class="px-4 py-2.5 text-right text-slate tabular-nums">{o.leads}</td>
						<td class="px-4 py-2.5 text-right text-slate tabular-nums">{o.negocios}</td>
						<td class="px-4 py-2.5 text-right text-brand-green tabular-nums">{o.ganhos}</td>
						<td class="px-4 py-2.5 text-right text-navy tabular-nums whitespace-nowrap">{formatBRL(o.valor_ganho)}</td>
						<td
							class="px-4 py-2.5 text-right font-semibold tabular-nums {o.conversao >= 50
								? 'text-brand-green'
								: 'text-slate'}">{o.conversao}%</td
						>
					</tr>
				{/snippet}
			</DataTable>
		{:else}
			<p class="py-6 text-center text-sm text-grey">Sem dados de origem ainda.</p>
		{/if}
	</Card>
</div>
