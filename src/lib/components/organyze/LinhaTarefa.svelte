<script lang="ts">
	// Uma tarefa em linha (modo Semana e a lista do mês no celular): concluir,
	// prioridade, hora, título e o aviso de prazo. Clicar no título abre o modal.
	// Saiu do VisaoSemana para a lista do mês no celular usar a mesma linha.
	import { organyze } from '$lib/organyze/store.svelte';
	import { corPrioridadeEfetiva, urgencia } from '$lib/organyze/types';
	import type { Tarefa } from '$lib/organyze/types';
	import { Check } from '@lucide/svelte';

	let { tarefa: t, hoje, onAbrir }: { tarefa: Tarefa; hoje: string; onAbrir: (t: Tarefa) => void } = $props();

	const u = $derived(urgencia(t.prazo, hoje));
</script>

<!-- No toque a linha tem 44px de altura e o quadradinho de concluir ganha um alvo
     de 44px (margem negativa nas laterais: o desenho continua do mesmo tamanho). -->
<li class="flex items-center gap-2.5 px-4 py-2 hover:bg-bg transition-colors pointer-coarse:min-h-11 pointer-coarse:py-0">
	<!-- Bolinha de concluído -->
	<button
		class="grid size-4 shrink-0 place-items-center pointer-coarse:-mx-3.5 pointer-coarse:size-11"
		aria-label={t.status === 'concluida' ? 'Reabrir tarefa' : 'Concluir tarefa'}
		onclick={() => organyze.toggle(t.id)}
	>
		<span
			class="grid size-4 place-items-center rounded-md border-2 transition-colors"
			class:border-grey-200={t.status !== 'concluida'}
			class:border-brand={t.status === 'concluida'}
			class:bg-brand={t.status === 'concluida'}
			class:text-white={t.status === 'concluida'}
		>
			{#if t.status === 'concluida'}<Check size={11} strokeWidth={3} />{/if}
		</span>
	</button>
	<button class="flex min-w-0 flex-1 items-center gap-2.5 text-left pointer-coarse:self-stretch" onclick={() => onAbrir(t)}>
		<span
			class="size-2 shrink-0 rounded-full"
			style="background: {corPrioridadeEfetiva(t.prioridade, t.prazo, hoje)}"
		></span>
		{#if t.hora}
			<span class="shrink-0 text-xs font-semibold tabular-nums text-brand">{t.hora}</span>
		{/if}
		<span
			class="flex-1 truncate text-sm"
			class:text-grey={t.status === 'concluida'}
			class:line-through={t.status === 'concluida'}
			class:text-navy={t.status !== 'concluida'}
			title={t.titulo}>{t.titulo}</span
		>
		{#if u && u.status !== 'futura'}
			<span class="shrink-0 text-xs font-semibold" style="color: {u.cor}">{u.label}</span>
		{/if}
	</button>
</li>
