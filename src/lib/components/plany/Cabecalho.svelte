<script lang="ts">
	// Topo do Plany: nome, as abas (pílulas, no jeito do Organyze e do Pag's Up) e o
	// "Novo post" (só para quem pode editar). O aviso diz que é a Fase 1: tudo é gravado, mas
	// o robô publica de mentira, e nada sai no Instagram.
	import { CalendarDays, ListOrdered, CircleUser, Plus, Info } from '@lucide/svelte';
	import { plany } from '$lib/plany/estado.svelte';

	let { atual, base = '/dtools/plany', faseUm = true }: { atual: 'calendario' | 'fila' | 'contas' | 'post'; base?: string; faseUm?: boolean } = $props();

	const NAV = $derived([
		{ id: 'calendario', href: base, label: 'Calendário', icon: CalendarDays },
		{ id: 'fila', href: `${base}/fila`, label: 'Fila', icon: ListOrdered },
		{ id: 'contas', href: `${base}/contas`, label: 'Contas', icon: CircleUser }
	]);
</script>

<div class="space-y-3">
	<!-- No celular: título e "Novo post" em cima; as abas embaixo, dividindo a largura e com o
	     nome (só os ícones não diziam o que era cada uma). Do tablet em diante, como antes. -->
	<div class="flex flex-wrap items-center gap-3 sm:justify-between">
		<div class="order-1 min-w-0 flex-1 sm:flex-none">
			<h1 class="text-xl font-bold leading-none text-navy">Plany</h1>
			<p class="mt-1 text-xs text-grey">Agendamento de posts do Instagram</p>
		</div>
		<nav class="order-3 grid w-full grid-cols-3 rounded-full bg-bg p-0.5 sm:order-2 sm:ml-2 sm:mr-auto sm:inline-flex sm:w-auto sm:shrink-0" aria-label="Telas do Plany">
			{#each NAV as item (item.id)}
				{@const Ico = item.icon}
				{@const ativo = atual === item.id}
				<a
					href={item.href}
					aria-current={ativo ? 'page' : undefined}
					class="inline-flex min-w-0 items-center justify-center gap-1.5 rounded-full px-1 py-1.5 text-sm sm:px-3 font-medium no-underline transition-colors pointer-coarse:min-h-11 {ativo
						? 'bg-surface text-navy shadow-sm'
						: 'text-grey hover:text-navy'}"
				>
					<Ico size={15} class="shrink-0" />
					<span>{item.label}</span>
					{#if item.id === 'fila' && plany.comErro}
						<span
							class="grid min-w-[18px] place-items-center rounded-full bg-brand-danger px-1 text-[11px] font-bold leading-[18px] text-white"
							title="{plany.comErro} com erro">{plany.comErro}</span
						>
					{/if}
				</a>
			{/each}
		</nav>
		{#if plany.podeEditar}
		<a
			href="{base}/novo"
			class="order-2 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius)] bg-[color:color-mix(in_srgb,var(--color-brand)_90%,black)] px-3.5 text-sm font-semibold text-white no-underline shadow-[0_2px_10px_-2px_color-mix(in_srgb,var(--color-brand)_55%,transparent)] transition-all hover:brightness-[1.07] pointer-coarse:h-11 sm:order-3"
		>
			<Plus size={16} /> Novo post
		</a>
		{/if}
	</div>

	{#if faseUm}
		<div class="flex items-start gap-2 rounded-[var(--radius)] border border-brand-amber/30 bg-brand-amber/10 px-3 py-2 text-xs text-[#7a5310]">
			<Info size={15} class="mt-px shrink-0" />
			<p>
				<strong>Fase 1, em simulação.</strong> Contas, posts e mídias ficam gravados, e o robô publica na hora marcada, mas de
				mentira: nada sai no Instagram. A conexão de verdade chega na Fase 2.
			</p>
		</div>
	{/if}
</div>
