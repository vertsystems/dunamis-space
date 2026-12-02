<script lang="ts">
	// Faixa de identificação do Organyze: quem está usando, as abas e o botão de
	// trocar de perfil. Igual em Tarefas e em Metas — só muda a legenda.
	import { organyze } from '$lib/organyze/store.svelte';
	import { Button } from '$lib/components/ui';
	import CargoBadge from '$lib/components/CargoBadge.svelte';
	import Abas from './Abas.svelte';
	import Avatar from './Avatar.svelte';
	import { LogOut } from '@lucide/svelte';

	let { legenda }: { legenda: string } = $props();

	const c = $derived(organyze.colaborador);
</script>

<!-- No celular as abas descem para uma linha só delas, com o nome escrito: lado a
     lado com o perfil e o "Trocar" sobravam só os ícones, e o nome quebrava em
     duas linhas. Do tablet para cima segue tudo numa linha. -->
<div class="flex flex-wrap items-center gap-x-3 gap-y-3">
	<span class="relative inline-block shrink-0">
		{#if c}
			<Avatar id={c.id} nome={c.nome} avatarUrl={c.avatarUrl} size="size-11" />
			<span class="absolute -bottom-1.5 left-1/2 -translate-x-1/2">
				<CargoBadge funcao={c.funcao} />
			</span>
		{/if}
	</span>
	<div class="min-w-0 flex-1">
		<div class="truncate text-lg font-bold leading-tight text-navy" title={c?.nome}>{c?.nome}</div>
		<div class="text-xs text-grey">{legenda}</div>
	</div>
	<div class="min-w-0 max-md:order-last max-md:w-full">
		<Abas />
	</div>
	<Button variant="secondary" size="sm" class="shrink-0" onclick={() => organyze.sair()}>
		<LogOut size={15} /> Trocar
	</Button>
</div>
