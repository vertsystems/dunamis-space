<script lang="ts">
	// Modo Semana: sete cartões (um por dia), cada um com as tarefas separadas
	// por lado. Clicar no cabeçalho do dia abre aquele dia no modo Dia.
	import { organyze, toISODate, inicioSemana } from '$lib/organyze/store.svelte';
	import { CATEGORIAS, CATEGORIA_COR, CATEGORIA_LABEL, horaOrdem, prazoOrdem } from '$lib/organyze/types';
	import type { Tarefa } from '$lib/organyze/types';
	import { fmtDiaMes } from '$lib/organyze/ui';
	import LinhaTarefa from './LinhaTarefa.svelte';

	let {
		hoje,
		onAbrir,
		onAbrirDia
	}: { hoje: string; onAbrir: (t: Tarefa) => void; onAbrirDia: (iso: string) => void } = $props();

	// Hora marcada manda no dia: 09:00 antes de 14:00, e quem não marcou hora vai
	// depois, aí sim por prazo e pela ordem manual.
	const ordAtivas = (arr: Tarefa[]) =>
		[...arr].sort(
			(a, b) => horaOrdem(a) - horaOrdem(b) || prazoOrdem(a) - prazoOrdem(b) || a.posicao - b.posicao
		);

	const dias = $derived.by(() => {
		const [y, m, d] = inicioSemana(organyze.dia).split('-').map(Number);
		return Array.from({ length: 7 }, (_, i) => {
			const dt = new Date(y, m - 1, d + i);
			const iso = toISODate(dt);
			return { iso, dt, tarefas: ordAtivas(organyze.tarefas.filter((t) => t.data === iso)) };
		});
	});
</script>

<div class="space-y-2">
	{#each dias as d (d.iso)}
		<div class="overflow-hidden rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
			<button
				class="flex w-full items-center justify-between px-4 py-2.5 hover:bg-bg transition-colors pointer-coarse:min-h-11"
				onclick={() => onAbrirDia(d.iso)}
			>
				<span class="flex items-baseline gap-2">
					<span
						class="text-sm font-semibold capitalize"
						class:text-brand={d.iso === hoje}
						class:text-navy={d.iso !== hoje}
					>
						{d.dt.toLocaleDateString('pt-BR', { weekday: 'long' })}
					</span>
					<span class="text-xs text-grey">{fmtDiaMes(d.iso)}</span>
				</span>
				<span class="text-xs text-grey tabular-nums">
					{d.tarefas.filter((t) => t.status === 'concluida').length}/{d.tarefas.length}
				</span>
			</button>
			{#if d.tarefas.length}
				<div class="border-t border-grey-200">
					{#each CATEGORIAS as cat (cat)}
						{@const lista = d.tarefas.filter((t) => t.categoria === cat)}
						{#if lista.length}
							<div class="flex items-center gap-1.5 bg-bg/40 px-4 pb-1 pt-2">
								<span class="size-1.5 rounded-full" style:background={CATEGORIA_COR[cat]}></span>
								<span class="text-xs font-bold uppercase tracking-wide" style:color={CATEGORIA_COR[cat]}>
									{CATEGORIA_LABEL[cat]}
								</span>
							</div>
							<ul class="divide-y divide-grey-200">
								{#each lista as t (t.id)}
									<LinhaTarefa tarefa={t} {hoje} {onAbrir} />
								{/each}
							</ul>
						{/if}
					{/each}
				</div>
			{:else}
				<div class="border-t border-grey-200 px-4 py-3 text-xs text-grey">Sem tarefas</div>
			{/if}
		</div>
	{/each}
</div>
