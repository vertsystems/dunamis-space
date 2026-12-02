<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { podeEditar } from '$lib/permissoes';
	import { funcaoLabel, funcoesDe } from '$lib/equipe';
	import { formatBRL } from '$lib/clientes';
	import { Card, Badge, Button, EmptyState, DataTable, Modal } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
	import ColaboradorForm from '$lib/components/ColaboradorForm.svelte';
	import CargoBadge from '$lib/components/CargoBadge.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { toast } from '$lib/toast.svelte';

	let { data, form } = $props();
	const perms = $derived(page.data.permissoes);
	// O form vem de actions de outras rotas (/equipe/novo, /[id]?/update) → tipagem solta.
	const res = $derived(form as { values?: Record<string, any>; error?: string } | null);

	type Colaborador = (typeof data.colaboradores)[number];
	const columns: ColumnDef<Colaborador>[] = [
		{ id: 'nome', accessorFn: (c) => c.nome ?? '', meta: { label: 'Nome' } },
		{ id: 'email', accessorFn: (c) => c.email ?? '', meta: { label: 'E-mail' } },
		{ id: 'funcao', accessorFn: (c) => funcaoLabel(c.funcao), meta: { label: 'Função' } },
		// Tablet e computador compacto (768–1279): sem a coluna Custo/hora, para a tabela caber no
		// quadro sem rolar ("Abrir" saía cortado). O valor segue no cartão do celular, no
		// computador largo e no Editar (a linha inteira abre).
		{ id: 'custo_hora', accessorFn: (c) => c.custo_hora ?? 0, meta: { label: 'Custo/hora', thClass: 'text-right md:max-xl:hidden' } },
		{ id: 'status', accessorFn: (c) => (c.ativo ? 'Ativo' : 'Inativo'), meta: { label: 'Status' } },
		// Coluna de ações não ordena: o ↕ num cabeçalho vazio não dizia nada.
		{ id: 'acoes', accessorFn: () => '', enableSorting: false, meta: { label: '' } }
	];

	let novoAberto = $state(false);
	let editando = $state<Colaborador | null>(null);

	function aposCriar() {
		novoAberto = false;
		toast.success('Colaborador criado');
		invalidateAll();
	}
	function aposEditar() {
		editando = null;
		toast.success('Colaborador salvo');
		invalidateAll();
	}
</script>

<header class="mb-4 flex flex-wrap items-end justify-between gap-3">
	<div class="min-w-0">
		<h1 class="text-base font-semibold text-navy">Equipe</h1>
		<p class="text-sm text-grey">Time da agência e custos por hora.</p>
	</div>
	{#if podeEditar(perms, 'equipe')}
		<div class="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
			<Button onclick={() => (novoAberto = true)}><Icon name="plus" size={16} /> Novo colaborador</Button>
		</div>
	{/if}
</header>

{#if data.loadError}<div class="mb-4 rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">Erro ao carregar: {data.loadError}</div>{/if}

<Card padding="none" class="overflow-hidden">
	<DataTable {columns} data={data.colaboradores} initialSort={[{ id: 'nome', desc: false }]}>
		{#snippet row(r)}
			{@const c = r.original}
			<tr class="cursor-pointer border-b border-grey-200/60 last:border-0 hover:bg-bg" onclick={() => (editando = c)}>
				<!-- md:min-w-40: no tablet o nome ficava com ~90px e cada selo descia para uma linha. -->
				<td class="px-4 py-3 font-medium text-navy"><span class="inline-flex min-w-0 flex-wrap items-center gap-1.5 md:min-w-40"><span class="break-words">{c.nome}</span>{#each funcoesDe(c) as f (f)}<CargoBadge funcao={f} />{/each}</span></td>
				<!-- E-mail sem quebra tomava a largura da tabela: a partir do tablet, corta com reticências. -->
				<td class="px-4 py-3"><span class="md:block md:max-w-48 md:truncate" title={c.email}>{c.email}</span></td>
				<td class="px-4 py-3">{funcaoLabel(c.funcao)}</td>
				<td class="px-4 py-3 text-right tabular-nums md:max-xl:hidden">{c.custo_hora != null ? formatBRL(c.custo_hora) : '—'}</td>
				<td class="px-4 py-3"><Badge tone={c.ativo ? 'success' : 'neutral'}>{c.ativo ? 'Ativo' : 'Inativo'}</Badge></td>
				<td class="px-4 py-3 text-right md:w-px md:whitespace-nowrap">
					<!-- No toque o link ganha 44px de altura (no cartão do celular ele fica sozinho no pé). -->
					<a
						class="text-sm text-brand hover:underline pointer-coarse:-mr-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2"
						href={`/equipe/${c.id}`}
						onclick={(e) => e.stopPropagation()}>Abrir</a
					>
				</td>
			</tr>
		{/snippet}
		{#snippet empty()}
			<tr><td colspan="6" class="px-2"><EmptyState icon="users" title="Nenhum colaborador ainda" description="Cadastre o time da agência." /></td></tr>
		{/snippet}
	</DataTable>
</Card>

<Modal open={novoAberto} title="Novo colaborador" size="lg" onClose={() => (novoAberto = false)}>
	<ColaboradorForm
		action="/equipe/novo"
		submitLabel="Criar colaborador"
		colaborador={res?.values ?? null}
		error={res?.error ?? null}
		onCancel={() => (novoAberto = false)}
		onDone={aposCriar}
	/>
</Modal>

<Modal open={!!editando} title="Editar colaborador" size="lg" onClose={() => (editando = null)}>
	{#if editando}
		{#if podeEditar(perms, 'equipe')}
			<ColaboradorForm
				action={`/equipe/${editando.id}?/update`}
				submitLabel="Salvar alterações"
				colaborador={res?.values ?? editando}
				error={res?.error ?? null}
				onCancel={() => (editando = null)}
				onDone={aposEditar}
			/>
		{:else}
			<p class="text-sm text-grey">Você não tem permissão para editar colaboradores.</p>
		{/if}
	{/if}
</Modal>
