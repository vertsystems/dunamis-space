<script lang="ts">
	import { tick } from 'svelte';
	import { conteudoTipoLabel } from '$lib/conteudo';
	import { Card, Badge, Button, Textarea } from '$lib/components/ui';

	let { data, form } = $props();
	const a = $derived(data.aprovacao);
	const respondida = $derived(!!a.data_resposta || !!form?.done);
	const statusFinal = $derived(form?.status ?? a.status);
	let pedindoAlteracao = $state(false);
	// No celular os botões Aprovar / Pedir alteração ficam presos no pé da tela
	// (o cliente não precisa rolar a legenda inteira para achá-los).
	const barraNoPe = $derived(!respondida && !pedindoAlteracao);
	let formAlteracao = $state<HTMLFormElement | null>(null);

	function fmt(d: string | null) {
		return d ? new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '';
	}

	// O campo aparece no fim da página, abaixo da arte e da legenda: sem isto, no
	// celular o toque em "Pedir alteração" parecia não fazer nada.
	async function pedirAlteracao() {
		pedindoAlteracao = true;
		await tick();
		formAlteracao?.querySelector('textarea')?.focus({ preventScroll: true });
		formAlteracao?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	}
</script>

<!-- min-h-dvh: no celular desconta as barras do navegador. Os recuos somam a área
     segura do iPhone (entalhe em cima, barra de gestos embaixo). -->
<section
	class="flex min-h-dvh items-center justify-center bg-bg px-4 pt-[calc(1rem+var(--ds-safe-top))] pb-[calc(1rem+var(--ds-safe-bottom))] {barraNoPe
		? 'max-md:pb-[calc(6rem+var(--ds-safe-bottom))]'
		: ''}"
>
	<div class="w-full min-w-0 max-w-135">
		<h1 class="text-2xl font-bold text-center text-navy mb-1">
			Dunamis<span class="text-brand">.</span>Space
		</h1>
		<p class="text-center text-grey mb-4 break-words">
			Aprovação de conteúdo{a.cliente_nome ? ` — ${a.cliente_nome}` : ''}
		</p>

		<!-- A resposta (e o erro do envio) vem antes da arte: depois de enviar a
		     página recarrega no topo, e no celular o aviso no pé ficava fora da tela. -->
		{#if respondida}
			{#if statusFinal === 'aprovado'}
				<div role="status" class="mb-4 rounded-[var(--radius)] bg-brand-green/10 px-4 py-3 text-center text-brand-green">
					<strong>Conteúdo aprovado ✓</strong><br />Obrigado! A agência foi avisada.
				</div>
			{:else}
				<div role="status" class="mb-4 rounded-[var(--radius)] bg-brand-amber/15 px-4 py-3 text-center text-brand-brown">
					<strong>Alteração solicitada</strong><br />Seu comentário foi enviado para a agência.
				</div>
			{/if}
			{#if a.comentario_cliente}
				<Card class="mb-4">
					<strong>Seu comentário:</strong>
					<p class="mb-0 whitespace-pre-wrap break-words text-slate">{a.comentario_cliente}</p>
				</Card>
			{/if}
		{:else if form?.error}
			<div role="alert" class="mb-4 rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">
				{form.error}
			</div>
		{/if}

		<Card>
			{#if a.arte_url}
				<!-- A arte inteira cabe na tela (story 9:16 não passa de 75% da altura);
				     o toque abre o arquivo em tamanho real para ver os detalhes. -->
				<a
					href={a.arte_url}
					target="_blank"
					rel="noopener noreferrer"
					class="mb-4 block"
					title="Abrir a arte em tamanho real"
				>
					<img
						src={a.arte_url}
						alt="Arte do conteúdo"
						loading="lazy"
						decoding="async"
						class="mx-auto block h-auto max-h-[75dvh] w-auto max-w-full rounded-[var(--radius)]"
					/>
				</a>
			{/if}
			<p class="flex flex-wrap items-center gap-2 mb-2">
				<Badge tone="neutral">{conteudoTipoLabel(a.tipo)}</Badge>
				{#if a.data_publicacao}<span class="text-grey text-sm">📅 {fmt(a.data_publicacao)}</span>{/if}
			</p>
			{#if a.titulo}<h2 class="mb-1 text-base font-semibold text-navy break-words">{a.titulo}</h2>{/if}
			{#if a.legenda}<p class="whitespace-pre-wrap break-words text-slate">{a.legenda}</p>{/if}
		</Card>

		{#if !respondida}
			{#if !pedindoAlteracao}
				<!-- Celular: barra presa no pé, botões dividindo a largura. Tablet e
				     computador: os dois botões centralizados abaixo do conteúdo. -->
				<div
					class="mt-4 flex justify-center gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:mt-0 max-md:border-t max-md:border-grey-200 max-md:bg-surface/95 max-md:px-4 max-md:pt-3 max-md:pb-[calc(0.75rem+var(--ds-safe-bottom))] max-md:shadow-[0_-4px_16px_-8px_rgba(16,24,40,0.18)] max-md:backdrop-blur max-md:*:flex-1"
				>
					<form method="POST" action="?/responder" class="flex">
						<input type="hidden" name="status" value="aprovado" />
						<Button variant="success" size="lg" type="submit" class="max-md:w-full">✓ Aprovar</Button>
					</form>
					<Button variant="secondary" size="lg" onclick={pedirAlteracao}>Pedir alteração</Button>
				</div>
			{:else}
				<form method="POST" action="?/responder" bind:this={formAlteracao}>
					<Card class="mt-4">
						<input type="hidden" name="status" value="alteracao_solicitada" />
						<Textarea label="O que precisa mudar?" name="comentario" rows={4} required wrapperClass="mb-3" />
						<div class="flex flex-wrap gap-2 max-sm:*:flex-1">
							<Button type="submit">Enviar solicitação</Button>
							<Button variant="secondary" onclick={() => (pedindoAlteracao = false)}>Voltar</Button>
						</div>
					</Card>
				</form>
			{/if}
		{/if}
	</div>
</section>
