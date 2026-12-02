<script lang="ts">
	// A semana que vem pela frente: o que está marcado em cada dia e, no topo,
	// o que já passou da data. Marcar como feita não sai da tela.
	import { Card, Badge } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
	import { atividadeTipo, formatDataHora, type Agenda, type Atividade } from '$lib/crm';

	let {
		agenda,
		onToggle,
		onAbrirNegocio,
		onAbrirContato,
		/** Abre a lista completa (com filtros e concluídas). */
		onVerTodas
	}: {
		agenda: Agenda;
		onToggle: (id: string, concluida: boolean) => void;
		onAbrirNegocio: (id: string) => void;
		onAbrirContato: (id: string) => void;
		onVerTodas?: () => void;
	} = $props();

	const totalNaSemana = $derived(agenda.dias.reduce((s, d) => s + d.atividades.length, 0));
</script>

{#snippet texto(a: Atividade, atrasada: boolean)}
	{@const t = atividadeTipo(a.tipo)}
	<div class="flex items-baseline gap-1.5">
		<Icon name={t.icon} size={12} />
		<span class="truncate text-sm text-navy">{a.titulo ?? t.label}</span>
	</div>
	<div class="truncate text-xs text-grey">
		{#if a.data_hora}<span class:text-brand-danger={atrasada}>{formatDataHora(a.data_hora)}</span
			>{/if}
		{#if a.negocio_id}
			· <span class="group-hover/linha:text-brand group-hover/linha:underline"
				>{a.negocio_titulo ?? 'negócio'}</span
			>
		{:else if a.contato_id}
			· <span class="group-hover/linha:text-brand group-hover/linha:underline"
				>{a.contato_nome ?? 'contato'}</span
			>
		{/if}
		{#if a.responsavel_nome}· {a.responsavel_nome}{/if}
	</div>
{/snippet}

{#snippet linha(a: Atividade, atrasada: boolean)}
	{@const abrir = a.negocio_id
		? () => onAbrirNegocio(a.negocio_id!)
		: a.contato_id
			? () => onAbrirContato(a.contato_id!)
			: null}
	<div class="flex items-start gap-2.5 px-5 py-2 pointer-coarse:gap-3.5 pointer-coarse:py-2.5">
		<!-- A caixa segue com 16px, mas no toque o botão tem 44px: a margem negativa
		     compensa o tamanho e a linha não cresce. -->
		<button
			type="button"
			class="group/ok mt-0.5 grid size-4 shrink-0 place-items-center pointer-coarse:-m-3.5 pointer-coarse:size-11"
			aria-label="Concluir atividade"
			onclick={() => onToggle(a.id, true)}
		>
			<span
				class="size-4 rounded border-2 border-grey-200 transition-colors group-hover/ok:border-brand"
			></span>
		</button>
		<!-- O texto todo abre o negócio (ou o contato): antes só o nome miúdo na 2ª
		     linha era clicável, um alvo de 16px no celular. -->
		{#if abrir}
			<button
				type="button"
				class="group/linha min-w-0 flex-1 text-left pointer-coarse:-my-1.5 pointer-coarse:py-1.5"
				onclick={abrir}
			>
				{@render texto(a, atrasada)}
			</button>
		{:else}
			<div class="min-w-0 flex-1">{@render texto(a, atrasada)}</div>
		{/if}
	</div>
{/snippet}

<Card padding="none" class="flex flex-col overflow-hidden">
	<div class="flex items-center justify-between gap-2 border-b border-grey-200 px-5 py-3.5">
		<div class="min-w-0">
			<h2 class="text-sm font-semibold text-navy">Agenda</h2>
			<p class="text-xs text-grey">
				Próximos 7 dias
				{#if onVerTodas}
					· <button
						type="button"
						class="font-medium text-brand hover:underline pointer-coarse:-my-3 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
						onclick={onVerTodas}
					>
						ver todas
					</button>
				{/if}
			</p>
		</div>
		{#if agenda.atrasadas.length}
			<Badge tone="danger">{agenda.atrasadas.length} atrasada{agenda.atrasadas.length > 1 ? 's' : ''}</Badge>
		{:else}
			<Badge tone="success">em dia</Badge>
		{/if}
	</div>

	<div class="max-h-96 overflow-y-auto">
		{#if agenda.atrasadas.length}
			<div class="bg-brand-danger/5 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-brand-danger">
				Atrasadas
			</div>
			<div class="divide-y divide-grey-200/60">
				{#each agenda.atrasadas as a (a.id)}
					{@render linha(a, true)}
				{/each}
			</div>
		{/if}

		{#each agenda.dias as d (d.iso)}
			{#if d.atividades.length}
				<div
					class="bg-bg/60 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide"
					class:text-brand={d.hoje}
					class:text-grey={!d.hoje}
				>
					{d.rotulo}
				</div>
				<div class="divide-y divide-grey-200/60">
					{#each d.atividades as a (a.id)}
						{@render linha(a, false)}
					{/each}
				</div>
			{/if}
		{/each}

		{#if !agenda.atrasadas.length && totalNaSemana === 0}
			<p class="px-5 py-8 text-center text-sm text-grey">
				Nada marcado para os próximos dias.
				{#if agenda.sem_data}
					<span class="mt-1 block text-xs">
						{agenda.sem_data} atividade{agenda.sem_data > 1 ? 's' : ''} sem data definida.
					</span>
				{/if}
			</p>
		{/if}
	</div>
</Card>
