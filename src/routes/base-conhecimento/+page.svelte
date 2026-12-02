<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { Card, Badge, Button, Input, EmptyState, DataTable, Modal } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
	import KbForm from '$lib/components/KbForm.svelte';
	import { toast } from '$lib/toast.svelte';
	import { podeEditar } from '$lib/permissoes';

	let { data, form } = $props();

	const perms = $derived(page.data.permissoes);
	// O form vem de actions de outras rotas (/base-conhecimento/novo, /[id]?/update) → tipagem solta.
	const res = $derived(form as { values?: Record<string, any>; error?: string } | null);
	let q = $state(untrack(() => data.q));
	// Re-sincroniza o campo com a URL (ex.: back/forward do navegador).
	$effect(() => {
		q = data.q;
	});

	type Artigo = (typeof data.artigos)[number];
	const columns: ColumnDef<Artigo>[] = [
		{ id: 'titulo', accessorFn: (a) => a.titulo ?? '', meta: { label: 'Título' } },
		{ id: 'categoria', accessorFn: (a) => a.categoria ?? '', meta: { label: 'Categoria' } },
		{ id: 'cliente', accessorFn: (a) => a.cliente?.nome ?? 'Geral', meta: { label: 'Cliente' } },
		{ id: 'tags', accessorFn: (a) => (a.tags ?? []).join(', '), meta: { label: 'Tags' } },
		// Ações não ordena: sem isso o cabeçalho vazio virava um botão "↕" de 7px.
		{ id: 'acoes', accessorFn: () => '', enableSorting: false, meta: { label: '', thClass: 'text-right' } }
	];

	// No toque o Abrir vira um alvo de 44px; com mouse continua link de texto.
	const alvoToque =
		'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2 pointer-coarse:-mr-2';

	let novoAberto = $state(false);
	let editando = $state<Artigo | null>(null);

	function aposCriar() {
		novoAberto = false;
		toast.success('Artigo criado');
		invalidateAll();
	}
	function aposEditar() {
		editando = null;
		toast.success('Artigo salvo');
		invalidateAll();
	}
</script>

<header class="mb-4 flex flex-wrap items-start justify-between gap-3">
	<div class="min-w-0">
		<h1 class="text-base font-semibold text-navy">Base de Conhecimento</h1>
		<p class="text-sm text-grey">Processos e padrões da agência.</p>
	</div>
	{#if podeEditar(perms, 'base_conhecimento')}
		<!-- No celular a ação principal ocupa a largura toda, logo abaixo do título. -->
		<div class="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
			<Button onclick={() => (novoAberto = true)}>+ Novo artigo</Button>
		</div>
	{/if}
</header>

<!-- Busca: no celular o campo estica e o botão fica ao lado (antes os 256px
     fixos do campo + o botão passavam dos 328px úteis de uma tela de 360). -->
<form class="mb-4 flex items-end gap-2" method="GET">
	<Input
		type="search"
		name="q"
		placeholder="Buscar por título"
		aria-label="Buscar artigo por título"
		bind:value={q}
		wrapperClass="min-w-0 flex-1 sm:w-64 sm:flex-none"
	/>
	<Button variant="secondary" type="submit">Buscar</Button>
</form>

{#if data.loadError}<div class="mb-4 rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">Erro ao carregar: {data.loadError}</div>{/if}

<Card padding="none" class="overflow-hidden">
	<DataTable {columns} data={data.artigos} initialSort={[{ id: 'titulo', desc: false }]}>
		{#snippet row(r)}
			{@const a = r.original}
			<tr class="cursor-pointer border-b border-grey-200/60 last:border-0 hover:bg-bg" onclick={() => podeEditar(perms, 'base_conhecimento') && (editando = a)}>
				<td class="px-4 py-3 font-medium text-navy break-words">{a.titulo}</td>
				<td class="px-4 py-3">{a.categoria ?? '—'}</td>
				<td class="px-4 py-3">{a.cliente?.nome ?? 'Geral'}</td>
				<td class="px-4 py-3">
					<div class="flex flex-wrap gap-1 max-md:justify-end">
						{#each a.tags ?? [] as t (t)}<Badge tone="neutral">{t}</Badge>{:else}<span class="text-grey">—</span>{/each}
					</div>
				</td>
				<td class="px-4 py-3 text-right">
					<a class="text-sm text-brand hover:underline {alvoToque}" href={`/base-conhecimento/${a.id}`} onclick={(e) => e.stopPropagation()}>Abrir</a>
				</td>
			</tr>
		{/snippet}
		{#snippet empty()}
			<tr><td colspan="5" class="px-2"><EmptyState icon="book" title="Base de conhecimento vazia" description="Documente processos e padrões da agência aqui." /></td></tr>
		{/snippet}
	</DataTable>
</Card>

<Modal open={novoAberto} title="Novo artigo" size="lg" onClose={() => (novoAberto = false)}>
	<KbForm
		action="/base-conhecimento/novo"
		submitLabel="Criar artigo"
		clientes={data.clientes}
		artigo={res?.values ?? null}
		error={res?.error ?? null}
		onCancel={() => (novoAberto = false)}
		onDone={aposCriar}
	/>
</Modal>

<Modal open={!!editando} title="Editar artigo" size="lg" onClose={() => (editando = null)}>
	{#if editando}
		<KbForm
			action={`/base-conhecimento/${editando.id}?/update`}
			submitLabel="Salvar alterações"
			clientes={data.clientes}
			artigo={res?.values ?? editando}
			error={res?.error ?? null}
			onCancel={() => (editando = null)}
			onDone={aposEditar}
		/>
	{/if}
</Modal>
