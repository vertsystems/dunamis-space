<script lang="ts">
	// Link de aprovação errado ou expirado. Quem abre é o cliente, quase sempre no
	// celular: sem isto caía na página de erro crua do SvelteKit ("404" e uma
	// linha no canto). Sem o app shell (rota pública), no visual da página de
	// aprovação.
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>Link indisponível · Dunamis Space</title>
</svelte:head>

<main
	class="grid min-h-dvh place-items-center bg-bg px-4 pt-[calc(1rem+var(--ds-safe-top))] pb-[calc(1rem+var(--ds-safe-bottom))]"
>
	<div class="w-full max-w-md text-center">
		<p class="mb-6 text-2xl font-bold text-navy">Dunamis<span class="text-brand">.</span>Space</p>
		<h1 class="mb-2 text-xl font-bold text-navy">
			{page.status === 404 ? 'Link indisponível' : 'Algo deu errado'}
		</h1>
		<p class="text-sm text-slate">
			{page.status === 404
				? 'Este link de aprovação é inválido ou expirou.'
				: 'Não foi possível abrir a aprovação. Tente de novo em alguns minutos.'}
		</p>
		{#if page.status === 404}
			<p class="mt-1 text-sm text-slate">Peça um novo link à Dunamis Company.</p>
		{/if}
	</div>
</main>
