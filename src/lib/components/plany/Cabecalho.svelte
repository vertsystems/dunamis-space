<script lang="ts">
	// Topo do Plany: nome, as abas (pílulas, no jeito do Organyze e do Pag's Up) e o
	// "Novo post". O aviso amarelo diz que é prévia: nada é gravado nem publicado.
	import { CalendarDays, ListOrdered, CircleUser, Plus, Info } from '@lucide/svelte';
	import { plany } from '$lib/plany/estado.svelte';

	let { atual, base = '/dtools/plany', previa = true }: { atual: 'calendario' | 'fila' | 'contas' | 'post'; base?: string; previa?: boolean } = $props();

	const NAV = $derived([
		{ id: 'calendario', href: base, label: 'Calendário', icon: CalendarDays },
		{ id: 'fila', href: `${base}/fila`, label: 'Fila', icon: ListOrdered },
		{ id: 'contas', href: `${base}/contas`, label: 'Contas', icon: CircleUser }
	]);
</script>

<div class="space-y-3">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div class="flex items-center gap-3">
			<div>
				<h1 class="text-xl font-bold leading-none text-navy">Plany</h1>
				<p class="mt-1 text-xs text-grey">Agendamento de posts do Instagram</p>
			</div>
			<nav class="ml-2 inline-flex shrink-0 rounded-full bg-bg p-0.5" aria-label="Telas do Plany">
				{#each NAV as item (item.id)}
					{@const Ico = item.icon}
					{@const ativo = atual === item.id}
					<a
						href={item.href}
						aria-current={ativo ? 'page' : undefined}
						class="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium no-underline transition-colors {ativo
							? 'bg-surface text-navy shadow-sm'
							: 'text-grey hover:text-navy'}"
					>
						<Ico size={15} />
						<span class="hidden sm:inline">{item.label}</span>
						{#if item.id === 'fila' && plany.comErro}
							<span
								class="grid min-w-[18px] place-items-center rounded-full bg-brand-danger px-1 text-[10px] font-bold leading-[18px] text-white"
								title="{plany.comErro} com erro">{plany.comErro}</span
							>
						{/if}
					</a>
				{/each}
			</nav>
		</div>
		<a
			href="{base}/novo"
			class="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius)] bg-[color:color-mix(in_srgb,var(--color-brand)_90%,black)] px-3.5 text-sm font-semibold text-white no-underline shadow-[0_2px_10px_-2px_color-mix(in_srgb,var(--color-brand)_55%,transparent)] transition-all hover:brightness-[1.07]"
		>
			<Plus size={16} /> Novo post
		</a>
	</div>

	{#if previa}
		<div class="flex items-start gap-2 rounded-[var(--radius)] border border-brand-amber/30 bg-brand-amber/10 px-3 py-2 text-xs text-[#7a5310]">
			<Info size={15} class="mt-px shrink-0" />
			<p>
				<strong>Prévia do painel.</strong> As contas e os posts são de exemplo, presos aos clientes de verdade. Dá para clicar em
				tudo, mas nada é gravado nem publicado, e recarregar a página volta ao começo.
			</p>
		</div>
	{/if}
</div>
