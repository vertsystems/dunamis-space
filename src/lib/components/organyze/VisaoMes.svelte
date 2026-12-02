<script lang="ts">
	// Modo Mês: grade de segunda a domingo cobrindo o mês, com até quatro
	// tarefas por dia e um "+N mais" que leva ao dia.
	// No celular a grade não cabe com títulos (sobrava "P.." em cada célula):
	// lá ela vira um calendário compacto, com um ponto por tarefa e o dia inteiro
	// como botão, e as tarefas do mês aparecem em lista logo abaixo.
	import { organyze, toISODate, inicioSemana, inicioMes } from '$lib/organyze/store.svelte';
	import { CATEGORIAS, CATEGORIA_COR, CATEGORIA_LABEL, horaOrdem } from '$lib/organyze/types';
	import type { Tarefa } from '$lib/organyze/types';
	import { DOW, pontosDoDia } from '$lib/organyze/ui';
	import LinhaTarefa from './LinhaTarefa.svelte';
	import { Check } from '@lucide/svelte';

	let {
		hoje,
		onAbrir,
		onAbrirDia
	}: { hoje: string; onAbrir: (t: Tarefa) => void; onAbrirDia: (iso: string) => void } = $props();

	const semanas = $derived.by(() => {
		const mesFoco = Number(organyze.dia.split('-')[1]);
		const [y, m, d] = inicioSemana(inicioMes(organyze.dia)).split('-').map(Number);
		const cells = Array.from({ length: 42 }, (_, i) => {
			const dt = new Date(y, m - 1, d + i);
			const iso = toISODate(dt);
			return {
				iso,
				dt,
				dia: dt.getDate(),
				noMes: dt.getMonth() + 1 === mesFoco,
				// Com hora marcada primeiro, na ordem do relógio: a célula do mês
				// mostra só as quatro primeiras, e compromisso tem de estar entre elas.
				tarefas: organyze.tarefas
					.filter((t) => t.data === iso)
					.sort((a, b) => horaOrdem(a) - horaOrdem(b) || a.posicao - b.posicao)
			};
		});
		const semanas = [];
		for (let i = 0; i < 42; i += 7) semanas.push(cells.slice(i, i + 7));
		return semanas.filter((w) => w.some((c) => c.noMes));
	});

	/** Lista do celular: só os dias do mês em foco que têm tarefa. */
	const diasComTarefa = $derived(semanas.flat().filter((c) => c.noMes && c.tarefas.length));
</script>

<!-- Computador e tablet: a grade com os títulos. -->
<div class="overflow-hidden rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs max-md:hidden">
	<div class="grid grid-cols-7 border-b border-grey-200 bg-bg">
		{#each DOW as d (d)}
			<div class="px-1 py-2 text-center text-xs font-semibold uppercase text-grey">{d}</div>
		{/each}
	</div>
	{#each semanas as semana, i (i)}
		<div class="grid grid-cols-7">
			{#each semana as cell (cell.iso)}
				<div
					class="flex min-h-[132px] min-w-0 flex-col gap-1 border-b border-grey-200 p-1.5 [&:not(:nth-child(7n))]:border-r"
					class:bg-bg={!cell.noMes}
				>
					<div class="flex items-center justify-between">
						<!-- No tablet (toque) os alvos crescem para 40px; com mouse, igual. -->
						<button
							class="text-xs font-semibold pointer-coarse:min-h-10 pointer-coarse:min-w-10"
							class:grid={cell.iso === hoje}
							class:size-5={cell.iso === hoje}
							class:place-items-center={cell.iso === hoje}
							class:rounded-full={cell.iso === hoje}
							class:bg-brand={cell.iso === hoje}
							class:text-white={cell.iso === hoje}
							class:text-navy={cell.iso !== hoje && cell.noMes}
							class:text-grey={cell.iso !== hoje && !cell.noMes}
							title="Abrir dia"
							onclick={() => onAbrirDia(cell.iso)}
						>
							{cell.dia}
						</button>
					</div>
					<div class="flex min-w-0 flex-col gap-0.5">
						{#each cell.tarefas.slice(0, 4) as t (t.id)}
							<div
								class="flex min-w-0 items-center gap-1 rounded border-l-2 pl-1 pr-1 py-0.5 transition-colors hover:bg-surface"
								style:border-left-color={CATEGORIA_COR[t.categoria]}
								title={CATEGORIA_LABEL[t.categoria]}
							>
								<!-- Bolinha de concluído. No toque some: 12px não é alvo de dedo,
								     e o modal da tarefa (toque no título) tem a Situação. -->
								<button
									class="grid size-3 shrink-0 place-items-center rounded-[4px] border transition-colors pointer-coarse:hidden"
									class:border-grey-200={t.status !== 'concluida'}
									class:border-brand={t.status === 'concluida'}
									class:bg-brand={t.status === 'concluida'}
									class:text-white={t.status === 'concluida'}
									aria-label={t.status === 'concluida' ? 'Reabrir tarefa' : 'Concluir tarefa'}
									onclick={() => organyze.toggle(t.id)}
								>
									{#if t.status === 'concluida'}<Check size={8} strokeWidth={3} />{/if}
								</button>
								<button
									class="flex min-w-0 flex-1 items-center gap-1 text-left pointer-coarse:min-h-10"
									title={t.hora ? `${t.hora} · ${t.titulo}` : t.titulo}
									onclick={() => onAbrir(t)}
								>
									{#if t.hora}
										<span class="shrink-0 text-xs font-semibold tabular-nums text-brand">{t.hora}</span>
									{/if}
									<span
										class="truncate text-xs leading-tight"
										class:text-grey={t.status === 'concluida'}
										class:line-through={t.status === 'concluida'}
										class:text-navy={t.status !== 'concluida'}>{t.titulo}</span
									>
								</button>
							</div>
						{/each}
						{#if cell.tarefas.length > 4}
							<button
								class="px-1 text-left text-xs font-medium text-grey hover:text-brand pointer-coarse:min-h-10"
								onclick={() => onAbrirDia(cell.iso)}
							>
								+{cell.tarefas.length - 4} mais
							</button>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	{/each}
</div>

<!-- Celular: calendário compacto (o dia inteiro abre o modo Dia) + lista. -->
<div class="space-y-3 md:hidden">
	<div class="overflow-hidden rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
		<div class="grid grid-cols-7 border-b border-grey-200 bg-bg">
			{#each DOW as d (d)}
				<div class="py-2 text-center text-xs font-semibold uppercase text-grey">{d}</div>
			{/each}
		</div>
		{#each semanas as semana, i (i)}
			<div class="grid grid-cols-7">
				{#each semana as cell (cell.iso)}
					{@const resumo = pontosDoDia(cell.tarefas)}
					<button
						class="flex min-h-14 min-w-0 flex-col items-center gap-1 border-b border-grey-200 pt-1.5 pb-1 transition-colors active:bg-brand-50 [&:not(:nth-child(7n))]:border-r"
						class:bg-bg={!cell.noMes}
						aria-label="Abrir {cell.dt.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}{cell.tarefas.length
							? `, ${cell.tarefas.length} ${cell.tarefas.length === 1 ? 'tarefa' : 'tarefas'}`
							: ''}"
						onclick={() => onAbrirDia(cell.iso)}
					>
						<span
							class="grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums"
							class:bg-brand={cell.iso === hoje}
							class:text-white={cell.iso === hoje}
							class:text-navy={cell.iso !== hoje && cell.noMes}
							class:text-grey={cell.iso !== hoje && !cell.noMes}
						>
							{cell.dia}
						</span>
						{#if cell.tarefas.length}
							<span class="flex items-center gap-0.5" aria-hidden="true">
								{#each resumo.pontos as t (t.id)}
									<span
										class="size-1.5 rounded-full"
										class:opacity-40={t.status === 'concluida'}
										style:background={CATEGORIA_COR[t.categoria]}
									></span>
								{/each}
								{#if resumo.resto}
									<span class="text-xs font-semibold leading-none text-grey">+{resumo.resto}</span>
								{/if}
							</span>
						{/if}
					</button>
				{/each}
			</div>
		{/each}
	</div>

	{#if diasComTarefa.length === 0}
		<p class="rounded-[var(--radius-lg)] border border-dashed border-grey-200 px-4 py-6 text-center text-sm text-grey">
			Nenhuma tarefa neste mês.
		</p>
	{:else}
		{#each diasComTarefa as d (d.iso)}
			<div class="overflow-hidden rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
				<button
					class="flex min-h-11 w-full items-center justify-between px-4 py-2.5 transition-colors hover:bg-bg"
					onclick={() => onAbrirDia(d.iso)}
				>
					<span class="flex items-baseline gap-2">
						<span
							class="text-sm font-semibold first-letter:uppercase"
							class:text-brand={d.iso === hoje}
							class:text-navy={d.iso !== hoje}
						>
							{d.dt.toLocaleDateString('pt-BR', { weekday: 'long' })}
						</span>
						<span class="text-xs text-grey">{d.dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>
					</span>
					<span class="text-xs text-grey tabular-nums">
						{d.tarefas.filter((t) => t.status === 'concluida').length}/{d.tarefas.length}
					</span>
				</button>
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
			</div>
		{/each}
	{/if}
</div>
