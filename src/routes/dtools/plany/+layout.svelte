<script lang="ts">
	import { page } from '$app/state';
	import { onMount, untrack } from 'svelte';
	import { plany } from '$lib/plany/estado.svelte';
	import Cabecalho from '$lib/components/plany/Cabecalho.svelte';
	import Historico from '$lib/components/plany/Historico.svelte';

	let { data, children } = $props();

	// Lê os dados aqui (o efeito roda de novo a cada recarga) e grava no estado sem rastrear:
	// carregar() lê e escreve o próprio estado, e rastreado viraria um laço sem fim.
	$effect.pre(() => {
		const dados = { clientes: data.clientes, contas: data.contas, posts: data.posts, usuario: data.usuario, podeEditar: data.podeEditar };
		const supabase = data.supabase ?? null;
		untrack(() => plany.carregar(dados, supabase));
	});

	const atual = $derived.by(() => {
		const p = page.url.pathname.replace(/\/$/, '');
		if (p.endsWith('/fila')) return 'fila';
		if (p.endsWith('/contas')) return 'contas';
		if (p.endsWith('/plany')) return 'calendario';
		return 'post';
	});

	// O robô roda no servidor, a cada minuto. Enquanto houver post chegando na hora ou em
	// "Publicando", a tela relê a cada 15 s para mostrar o resultado sem recarregar.
	let agora = $state(Date.now());
	onMount(() => {
		const t = setInterval(() => (agora = Date.now()), 15_000);
		return () => clearInterval(t);
	});
	const esperando = $derived(
		plany.posts.some(
			(p) =>
				p.status === 'publicando' ||
				(p.status === 'agendado' && new Date(p.proxima_tentativa_em ?? p.agendado_para ?? 0).getTime() <= agora + 60_000)
		)
	);
	$effect(() => {
		if (!esperando) return;
		const t = setInterval(() => {
			if (document.visibilityState === 'visible') plany.atualizar();
		}, 15_000);
		return () => clearInterval(t);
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
