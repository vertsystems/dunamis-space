<script lang="ts">
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { CONTRATO_STATUS, contratoStatusTone, contratoStatusLabel } from '$lib/contratos';
	import { valorBRL } from '$lib/valores';
	import { Card, Badge, Button, Select, EmptyState, DataTable, Modal } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
	import ContratoForm from '$lib/components/ContratoForm.svelte';
	import { toast } from '$lib/toast.svelte';
	import { page } from '$app/state';
	import { podeEditar } from '$lib/permissoes';

	let { data, form } = $props();
	const perms = $derived(page.data.permissoes);
	const editor = $derived(podeEditar(perms, 'contratos'));
	// O form vem de actions de outras rotas (/contratos/novo, /[id]?/update) → tipagem solta.
	const res = $derived(form as { values?: Record<string, any>; error?: string } | null);
	let status = $state(untrack(() => data.status));
	// Re-sincroniza o filtro com a URL (back/forward do navegador).
	$effect(() => {
		status = data.status;
	});

	function fmtData(d: string | null) {
		return d ? new Date(d + 'T00:00:00').toLocaleDateString('pt-BR') : '—';
	}

	type Contrato = (typeof data.contratos)[number];
	const columns: ColumnDef<Contrato>[] = [
		{ id: 'cliente', accessorFn: (c) => c.cliente?.nome ?? '', meta: { label: 'Cliente' } },
		{ id: 'plano', accessorFn: (c) => c.plano?.nome ?? '', meta: { label: 'Plano' } },
		{
			id: 'valor',
			accessorFn: (c) => c.valor_mensal ?? 0,
			meta: { label: 'Valor mensal', thClass: 'text-right' }
		},
		{ id: 'vigencia', accessorFn: (c) => c.data_inicio ?? '', meta: { label: 'Vigência' } },
		{
			id: 'renovacao',
			accessorFn: (c) => (c.renovacao_automatica ? 'Automática' : 'Manual'),
			// Tablet e computador compacto (768–1279): a tabela não cabe com as 7
			// colunas e o nome do cliente ficava uma palavra por linha. A renovação
			// sai da tabela só nessa faixa; segue no cartão do celular, no computador
			// largo e no formulário do contrato.
			meta: { label: 'Renovação', thClass: 'md:max-xl:hidden' }
		},
		{ id: 'status', accessorFn: (c) => c.status ?? '', meta: { label: 'Status' } },
		// Coluna do link "Abrir": nada para ordenar (o cabeçalho mostrava só um "↕").
		{ id: 'acoes', accessorFn: () => '', enableSorting: false, meta: { label: '' } }
	];

	let novoAberto = $state(false);
	let editando = $state<Contrato | null>(null);

	function aposCriar() {
		novoAberto = false;
		toast.success('Contrato criado');
		invalidateAll();
	}
	function aposEditar() {
		editando = null;
		toast.success('Contrato salvo');
		invalidateAll();
	}
</script>

<header class="mb-5 flex flex-wrap items-start justify-between gap-3">
	<div class="min-w-0">
		<h1 class="text-base font-semibold text-navy">Contratos</h1>
		<p class="text-sm text-grey">Contratos ativos, suspensos e encerrados dos clientes.</p>
	</div>
	<!-- No celular os botões dividem a largura: a ação principal fica à mão. -->
	<div class="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
		<Button variant="secondary" onclick={() => goto('/contratos/planos')}>Gerenciar planos</Button>
		{#if editor}
			<Button onclick={() => (novoAberto = true)}>+ Novo contrato</Button>
		{/if}
	</div>
</header>

<!-- Filtro: no celular o seletor ocupa o que sobra ao lado do botão. -->
<form class="mb-4 flex items-end gap-2" method="GET">
	<Select
		name="status"
		bind:value={status}
		aria-label="Filtrar por status"
		wrapperClass="min-w-0 flex-1 sm:w-48 sm:flex-none"
	>
		<option value="">Todos os status</option>
		{#each CONTRATO_STATUS as s (s.value)}
			<option value={s.value}>{s.label}</option>
		{/each}
	</Select>
	<Button variant="secondary" type="submit">Filtrar</Button>
</form>

{#if data.loadError}
	<div class="mb-4 rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">
		Erro ao carregar: {data.loadError}
	</div>
{/if}

<Card padding="none" class="overflow-hidden">
	<DataTable {columns} data={data.contratos} initialSort={[{ id: 'cliente', desc: false }]}>
		{#snippet row(r)}
			{@const c = r.original}
			<tr
				class="border-b border-grey-200/60 last:border-0 hover:bg-bg {editor ? 'cursor-pointer' : ''}"
				onclick={() => editor && (editando = c)}
			>
				<td class="px-4 py-3 font-medium text-navy">{c.cliente?.nome ?? '—'}</td>
				<td class="px-4 py-3">{c.plano?.nome ?? '—'}</td>
				<td class="px-4 py-3 text-right tabular-nums whitespace-nowrap">{valorBRL(c.valor_mensal, data.podeValores)}</td>
				<!-- Cada data presa em si: na tabela estreita a vigência quebra entre as
				     duas, nunca no meio de uma data; do xl em diante, numa linha só, como
				     antes. Um <span> só por fora: no cartão do celular a célula é flex e
				     cada filho viraria uma coluna. -->
				<td class="px-4 py-3">
					{#if c.data_inicio || c.data_fim}
						<span class="xl:whitespace-nowrap">
							<span class="whitespace-nowrap">{fmtData(c.data_inicio)} →</span>
							<span class="whitespace-nowrap">{fmtData(c.data_fim)}</span>
						</span>
					{:else}
						—
					{/if}
				</td>
				<td class="px-4 py-3 md:max-xl:hidden">{c.renovacao_automatica ? 'Automática' : 'Manual'}</td>
				<td class="px-4 py-3"><Badge tone={contratoStatusTone(c.status)}>{contratoStatusLabel(c.status)}</Badge></td>
				<td class="px-4 py-3 text-right">
					<a
						class="text-sm text-brand hover:underline pointer-coarse:-my-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2"
						href={`/contratos/${c.id}`}
						onclick={(e) => e.stopPropagation()}>Abrir</a
					>
				</td>
			</tr>
		{/snippet}
		{#snippet empty()}
			<tr>
				<td colspan="7" class="px-2">
					{#if data.status}
						<EmptyState
							icon="file"
							title="Nenhum contrato com este status"
							description="Escolha outro status ou veja todos."
						>
							<Button variant="secondary" onclick={() => goto('/contratos')}>Ver todos</Button>
						</EmptyState>
					{:else}
						<EmptyState icon="file" title="Nenhum contrato ainda" description="Cadastre os contratos dos clientes.">
							{#if editor}<Button onclick={() => (novoAberto = true)}>+ Novo contrato</Button>{/if}
						</EmptyState>
					{/if}
				</td>
			</tr>
		{/snippet}
	</DataTable>
</Card>

<Modal open={novoAberto} title="Novo contrato" size="lg" onClose={() => (novoAberto = false)}>
	<ContratoForm
		action="/contratos/novo"
		submitLabel="Criar contrato"
		clientes={data.clientes}
		planos={data.planos}
		contrato={res?.values ?? null}
		error={res?.error ?? null}
		onCancel={() => (novoAberto = false)}
		onDone={aposCriar}
	/>
</Modal>

<Modal open={!!editando} title="Editar contrato" size="lg" onClose={() => (editando = null)}>
	{#if editando}
		<ContratoForm
			action={`/contratos/${editando.id}?/update`}
			submitLabel="Salvar alterações"
			clientes={data.clientes}
			planos={data.planos}
			contrato={res?.values ?? editando}
			error={res?.error ?? null}
			onCancel={() => (editando = null)}
			onDone={aposEditar}
		/>
	{/if}
</Modal>
