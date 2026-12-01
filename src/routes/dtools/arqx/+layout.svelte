<script lang="ts">
	// ARQx: o topo (nome, ferramentas e o selo de privacidade) fica fixo e cada ferramenta é uma
	// rota filha. Trocar de ferramenta desmonta a tela anterior, e com ela some tudo o que ela
	// tinha na memória (a sessão de cada tela chama destruir()).
	import { page } from '$app/state';
	import Cabecalho from '$lib/components/arqx/Cabecalho.svelte';
	import { ferramentaDaRota } from '$lib/components/arqx/telas/comum';

	let { children } = $props();

	const atual = $derived(ferramentaDaRota(page.url.pathname, '/dtools/arqx'));
</script>

<svelte:head>
	<title>ARQx | Dunamis Space</title>
</svelte:head>

<div class="space-y-5">
	<Cabecalho {atual} />
	{@render children()}
</div>
