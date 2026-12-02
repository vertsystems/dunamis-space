<script lang="ts">
	// Erro dentro do app (sem permissão, página que não existe, falha do servidor).
	// Sem este arquivo saía a página crua do SvelteKit: "403" e "Sem permissão."
	// colados no topo, sem cartão e sem saída; no celular só restava abrir o menu.
	// /aprovar e /pagamentos têm o próprio +error, no visual do portal do cliente.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Button, Card, EmptyState } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';

	const titulo = $derived(
		page.status === 403
			? 'Sem permissão'
			: page.status === 404
				? 'Página não encontrada'
				: 'Algo deu errado'
	);
	const icone = $derived(page.status === 403 ? 'shield' : page.status === 404 ? 'search' : 'lifebuoy');
	// A mensagem padrão do SvelteKit vem em inglês ("Not Found", "Internal Error"):
	// só a dos outros códigos, escrita pelo próprio sistema, aparece como veio. Se ela
	// só repete o título ("Sem permissão."), vai a explicação no lugar.
	const mensagem = $derived((page.error?.message ?? '').trim());
	const repeteTitulo = $derived(mensagem.replace(/\.$/, '').toLowerCase() === titulo.toLowerCase());
	const descricao = $derived(
		page.status === 404
			? 'O endereço não existe ou foi removido. Confira o link ou volte ao início.'
			: page.status >= 500
				? 'Não foi possível abrir esta tela agora. Tente de novo em alguns instantes.'
				: mensagem && !repeteTitulo
					? mensagem
					: page.status === 403
						? 'Seu acesso não inclui esta tela. Se precisar dela, fale com quem administra o sistema.'
						: ''
	);
	const logado = $derived(!!page.data.session);
</script>

<svelte:head>
	<title>{titulo} · Dunamis Space</title>
</svelte:head>

<div class="mx-auto w-full max-w-xl pt-4 md:pt-10">
	<Card padding="none">
		<EmptyState icon={icone} title={titulo} description={descricao}>
			{#if logado}
				<Button onclick={() => goto('/')}><Icon name="home" size={16} /> Voltar ao início</Button>
			{/if}
		</EmptyState>
	</Card>
	<p class="mt-3 text-center text-xs text-grey">Código {page.status}</p>
</div>
