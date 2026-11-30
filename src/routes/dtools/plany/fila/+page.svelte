<script lang="ts">
	import { page } from '$app/state';
	import Fila from '$lib/components/plany/Fila.svelte';
</script>

<svelte:head>
	<title>Fila · Plany | Dunamis Space</title>
</svelte:head>

<Fila abaInicial={page.url.searchParams.get('aba') === 'erro' ? 'erro' : 'proximos'} />
