<script lang="ts">
	import { pagsup } from '$lib/pagsup/store.svelte';
	import Cronograma from '$lib/components/pagsup/Cronograma.svelte';
	import Prestadores from '$lib/components/pagsup/Prestadores.svelte';
	import Negociacoes from '$lib/components/pagsup/Negociacoes.svelte';
	import PlanilhaMensal from '$lib/components/pagsup/PlanilhaMensal.svelte';
	import ClienteSelector from '$lib/components/pagsup/ClienteSelector.svelte';
	import { Button } from '$lib/components/ui';
	import { mostrarAtiva } from '$lib/components/ui/Tabs.svelte';
	import { Calendar, Users, Briefcase, FileSpreadsheet } from '@lucide/svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	type ModuleId = 'cronograma' | 'mensal' | 'prestadores' | 'negociacoes';

	const NAV = [
		{ id: 'cronograma', label: 'Cronograma', icon: Calendar },
		{ id: 'negociacoes', label: 'Negociações', icon: Briefcase },
		{ id: 'mensal', label: 'Planilha Mensal', icon: FileSpreadsheet },
		{ id: 'prestadores', label: 'Prestadores', icon: Users }
	] as const;

	// A aba sobrevive ao F5 — atualizar a página no meio de um lançamento jogava
	// de volta no Cronograma. Mesmo lugar onde o cliente selecionado é guardado.
	// (Sem SSR nesta rota, dá para ler o localStorage já na inicialização.)
	const K_ABA = 'pagsup_aba';

	function abaSalva(): ModuleId {
		if (typeof localStorage === 'undefined') return 'cronograma';
		const salva = localStorage.getItem(K_ABA);
		return NAV.some((n) => n.id === salva) ? (salva as ModuleId) : 'cronograma';
	}

	let active = $state<ModuleId>(abaSalva());

	function abrir(id: ModuleId) {
		active = id;
		if (typeof localStorage !== 'undefined') localStorage.setItem(K_ABA, id);
	}

	// No celular a faixa de abas rola: a aba aberta é trazida para a vista.
	let faixaAbas = $state<HTMLElement | null>(null);
	$effect(() => {
		void active;
		mostrarAtiva(faixaAbas);
	});

	// Inicializa o store com o cliente Supabase (autenticado) do layout.
	$effect(() => {
		if (data.supabase) pagsup.init(data.supabase);
	});
</script>

<svelte:head>
	<title>Pag's Up | Dunamis Space</title>
</svelte:head>

{#snippet abas()}
	<!-- As abas ficam na MESMA linha das ações de cada módulo (Total, botões...),
	     por isso são passadas como snippet em vez de renderizadas aqui: cada tela
	     as coloca à esquerda da própria barra, no lugar do antigo título.
	     O seletor de cliente vem junto: estava repetido em três telas e faltando
	     justamente na Planilha Mensal, que era onde dava para se perder.
	     Abas e cliente saem como dois itens soltos da barra (sem caixa em volta):
	     assim, quando falta espaço, o que desce de linha é o bloco inteiro, e não
	     o Total separado do botão como acontecia em 1366px.
	     No celular as abas mostram o nome (só o ícone não dizia onde se estava) e
	     a faixa rola de lado dentro de si, trazendo a aba aberta para a vista. -->
	<nav
		bind:this={faixaAbas}
		class="flex min-w-0 max-w-full shrink-0 overflow-x-auto rounded-full bg-bg p-0.5 [scrollbar-width:none] max-md:w-full [&::-webkit-scrollbar]:hidden"
		aria-label="Módulos do Pag's Up"
	>
		{#each NAV as item (item.id)}
			{@const Ico = item.icon}
			<button
				type="button"
				onclick={() => abrir(item.id)}
				aria-current={active === item.id ? 'page' : undefined}
				class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-10 {active ===
				item.id
					? 'bg-surface text-navy shadow-sm'
					: 'text-grey hover:text-navy'}"
			>
				<Ico size={15} class="shrink-0" />
				<span>{item.label}</span>
			</button>
		{/each}
	</nav>
	<ClienteSelector />
{/snippet}

{#if pagsup.loading}
	<div class="flex flex-col items-center justify-center py-24 text-grey">
		<span class="size-8 rounded-full border-2 border-grey-200 border-t-brand animate-spin"></span>
		<p class="mt-3 text-sm">Carregando dados…</p>
	</div>
{:else if pagsup.error}
	<div class="flex flex-col items-center justify-center py-24 text-center">
		<p class="text-brand-danger mb-3">{pagsup.error}</p>
		<Button variant="secondary" onclick={() => pagsup.load()}>Tentar novamente</Button>
	</div>
{:else if active === 'cronograma'}
	<Cronograma {abas} />
{:else if active === 'mensal'}
	<PlanilhaMensal {abas} />
{:else if active === 'prestadores'}
	<Prestadores {abas} />
{:else}
	<Negociacoes {abas} />
{/if}
