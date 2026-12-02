<script lang="ts">
	import { page } from '$app/state';
	import { Card, Button, Textarea } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';

	let { entidadeTipo, entidadeId }: { entidadeTipo: string; entidadeId: string } = $props();

	let comentarios = $state<any[]>([]);
	let texto = $state('');
	let saving = $state(false);
	let meuId = $state<string | null>(null);
	// Sem estes dois, uma falha de rede era indistinguível de "não há comentários",
	// e o estado vazio piscava antes do fetch terminar.
	let carregando = $state(true);
	let erro = $state<string | null>(null);

	const supabase = $derived(page.data.supabase);
	const user = $derived(page.data.user);

	async function carregar() {
		erro = null;
		const { data, error } = await supabase
			.from('comentarios')
			.select('id, texto, created_at, colaborador:colaboradores(nome)')
			.eq('entidade_tipo', entidadeTipo)
			.eq('entidade_id', entidadeId)
			.order('created_at', { ascending: true });
		carregando = false;
		if (error) {
			erro = 'Não foi possível carregar os comentários.';
			return;
		}
		comentarios = data ?? [];
	}

	$effect(() => {
		if (entidadeId && supabase) carregar();
	});

	$effect(() => {
		if (user && supabase) {
			supabase
				.from('colaboradores')
				.select('id')
				.eq('auth_user_id', user.id)
				.maybeSingle()
				.then(({ data }: { data: { id: string } | null }) => (meuId = data?.id ?? null));
		}
	});

	async function enviar(e: Event) {
		e.preventDefault();
		if (!texto.trim()) return;
		saving = true;
		const { error } = await supabase.from('comentarios').insert({
			entidade_tipo: entidadeTipo,
			entidade_id: entidadeId,
			colaborador_id: meuId,
			texto: texto.trim()
		});
		saving = false;
		if (error) {
			toast.error('Não foi possível enviar o comentário.');
			return; // mantém o texto para reenvio
		}
		texto = '';
		await carregar();
	}

	function fmt(d: string) {
		return new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
	}
</script>

<Card class="mt-6">
	<h2 class="text-sm font-semibold text-navy mb-3">Comentários</h2>

	{#each comentarios as c (c.id)}
		<div class="mb-3 pl-3 border-l-2 border-grey-200">
			<!-- flex-wrap + break-words: nome comprido ou link colado não vazam do cartão no celular. -->
			<div class="flex flex-wrap items-baseline justify-between gap-x-2">
				<strong class="min-w-0 truncate text-navy">{c.colaborador?.nome ?? 'Equipe'}</strong>
				<small class="shrink-0 text-xs text-grey">{fmt(c.created_at)}</small>
			</div>
			<p class="mb-0 whitespace-pre-wrap break-words text-slate">{c.texto}</p>
		</div>
	{:else}
		{#if carregando}
			<p class="mb-3 text-grey">Carregando comentários…</p>
		{:else if erro}
			<p class="mb-3 text-brand-danger">{erro}</p>
		{:else}
			<p class="mb-3 text-grey">Nenhum comentário ainda.</p>
		{/if}
	{/each}

	<form onsubmit={enviar}>
		<Textarea
			rows={2}
			placeholder="Escreva um comentário…"
			aria-label="Novo comentário"
			bind:value={texto}
			wrapperClass="mb-2"
		/>
		<Button size="sm" type="submit" loading={saving}>Comentar</Button>
	</form>
</Card>
