<script lang="ts">
	import { page } from '$app/state';
	import EditorPost from '$lib/components/plany/EditorPost.svelte';

	const data = page.url.searchParams.get('data');
	const cliente = page.url.searchParams.get('cliente');
</script>

<svelte:head>
	<title>Novo post · Plany | Dunamis Space</title>
</svelte:head>

<h2 class="text-base font-semibold text-navy">Novo post</h2>
<EditorPost dataInicial={data && /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null} clienteInicial={cliente} />
