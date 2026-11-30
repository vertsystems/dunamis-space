<script lang="ts">
	import { page } from '$app/state';
	import { plany } from '$lib/plany/estado.svelte';
	import { TIPO } from '$lib/plany/regras';
	import { EmptyState } from '$lib/components/ui';
	import EditorPost from '$lib/components/plany/EditorPost.svelte';

	const post = $derived(plany.post(page.params.id ?? ''));
</script>

<svelte:head>
	<title>Editar post · Plany | Dunamis Space</title>
</svelte:head>

{#if post}
	<h2 class="text-base font-semibold text-navy">
		{TIPO[post.tipo].rotulo} · @{plany.conta(post.conta_id)?.usuario}
	</h2>
	{#key post.id}
		<EditorPost postId={post.id} />
	{/key}
{:else}
	<EmptyState icon="calendar" title="Post não encontrado" description="Na prévia os posts somem ao recarregar a página. Volte ao calendário.">
		<a href="/dtools/plany" class="text-sm font-semibold text-brand">Ir para o calendário</a>
	</EmptyState>
{/if}
