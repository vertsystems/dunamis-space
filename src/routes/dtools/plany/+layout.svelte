<script lang="ts">
	import { page } from '$app/state';
	import { plany } from '$lib/plany/estado.svelte';
	import Cabecalho from '$lib/components/plany/Cabecalho.svelte';
	import Historico from '$lib/components/plany/Historico.svelte';

	let { data, children } = $props();

	$effect.pre(() => plany.iniciar(data.clientes, data.usuario));

	const atual = $derived.by(() => {
		const p = page.url.pathname.replace(/\/$/, '');
		if (p.endsWith('/fila')) return 'fila';
		if (p.endsWith('/contas')) return 'contas';
		if (p.endsWith('/plany')) return 'calendario';
		return 'post';
	});
</script>

<svelte:head>
	<title>Plany | Dunamis Space</title>
</svelte:head>

<div class="space-y-4">
	<Cabecalho {atual} />
	{#if plany.iniciado}
		{@render children()}
	{/if}
</div>
<Historico />
