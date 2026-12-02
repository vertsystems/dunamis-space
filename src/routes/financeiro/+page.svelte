<script lang="ts">
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import {
		TRANSACAO_TIPO,
		TRANSACAO_STATUS,
		statusTone,
		statusLabel,
		formatBRL
	} from '$lib/financeiro';
	import { Card, Badge, Button, Select, EmptyState, DataTable, Modal } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
	import TransacaoForm from '$lib/components/TransacaoForm.svelte';
	import { toast } from '$lib/toast.svelte';
	import { page } from '$app/state';
	import { podeEditar } from '$lib/permissoes';

	let { data, form } = $props();
	const perms = $derived(page.data.permissoes);

	// Paginação — preserva os filtros da URL ao trocar de página.
	const primeiraLinha = $derived((data.paginacao.pagina - 1) * data.paginacao.porPagina + 1);
	const ultimaLinha = $derived(
		Math.min(data.paginacao.pagina * data.paginacao.porPagina, data.paginacao.total)
	);
	function irPara(pagina: number) {
		const params = new URLSearchParams(page.url.searchParams);
		params.set('pagina', String(pagina));
		goto(`?${params}`, { keepFocus: true, noScroll: false });
	}
	// O form vem de actions de outras rotas (/financeiro/novo, /[id]?/update) → tipagem solta.
	const res = $derived(form as { values?: Record<string, any>; error?: string } | null);

	type Transacao = (typeof data.transacoes)[number];
	const columns: ColumnDef<Transacao>[] = [
		{ id: 'competencia', accessorFn: (t) => t.data_competencia ?? '', meta: { label: 'Competência' } },
		{ id: 'descricao', accessorFn: (t) => t.descricao ?? '', meta: { label: 'Descrição' } },
		// Entre 768 e 1279px a coluna some e a categoria vai para baixo da descrição:
		// com as 7 colunas a tabela não cabia em 720-950px e rolava de lado.
		{ id: 'categoria', accessorFn: (t) => t.categoria ?? '', meta: { label: 'Categoria', thClass: 'md:max-xl:hidden' } },
		{ id: 'cliente', accessorFn: (t) => t.cliente?.nome ?? '', meta: { label: 'Cliente' } },
		{ id: 'status', accessorFn: (t) => statusLabel(t.status), meta: { label: 'Status' } },
		{
			id: 'valor',
			accessorFn: (t) => (t.tipo === 'receita' ? 1 : -1) * Number(t.valor ?? 0),
			meta: { label: 'Valor', thClass: 'text-right' }
		},
		// Sem ordenação: a coluna só tem o link "Abrir" (o cabeçalho ganhava um "↕" solto).
		{ id: 'acoes', accessorFn: () => '', enableSorting: false, meta: { label: '' } }
	];
	let tipo = $state(untrack(() => data.tipo));
	let status = $state(untrack(() => data.status));
	// Re-sincroniza os filtros com a URL (back/forward do navegador).
	$effect(() => {
		tipo = data.tipo;
		status = data.status;
	});

	let novoAberto = $state(false);
	let editando = $state<Transacao | null>(null);

	function aposCriar() {
		novoAberto = false;
		toast.success('Transação criada');
		invalidateAll();
	}
	function aposEditar() {
		editando = null;
		toast.success('Transação salva');
		invalidateAll();
	}

	function fmtData(d: string | null) {
		return d ? new Date(d + 'T00:00:00').toLocaleDateString('pt-BR') : '—';
	}
</script>

<!-- As ações ficam no cabeçalho: no celular "Nova transação" aparece logo no
     topo, em vez de depois dos totais e dos filtros. -->
<header class="mb-4 flex flex-wrap items-start justify-between gap-3">
	<div class="min-w-0">
		<h1 class="text-base font-semibold text-navy">Financeiro</h1>
		<p class="text-sm text-grey">Receitas, despesas e saldo do período.</p>
	</div>
	<div class="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
		<Button variant="secondary" onclick={() => goto('/financeiro/lucro')}>Lucro por cliente</Button>
		{#if podeEditar(perms, 'financeiro')}
			<Button onclick={() => (novoAberto = true)}>+ Nova transação</Button>
		{/if}
	</div>
</header>

<!-- Totais: no celular cada um vira uma faixa baixa (rótulo à esquerda, valor à
     direita) em vez de três cartões altos. O valor só cresce no xl: em text-3xl,
     "R$ 1.234.567,89" estourava o cartão no tablet e no 1024. -->
{#snippet total(rotulo: string, valor: number, cor: string)}
	<Card class="max-md:flex max-md:items-baseline max-md:justify-between max-md:gap-3 max-md:py-3.5">
		<div class="text-xs font-semibold uppercase tracking-wide text-grey">{rotulo}</div>
		<div
			class="mt-1 min-w-0 text-xl font-bold tabular-nums [overflow-wrap:anywhere] max-md:mt-0 max-md:text-right xl:text-3xl {cor}"
		>
			{formatBRL(valor)}
		</div>
	</Card>
{/snippet}
<div class="mb-4 grid grid-cols-1 gap-2 md:grid-cols-3 md:gap-3">
	{@render total('Receitas', data.receitas, 'text-brand-green')}
	{@render total('Despesas', data.despesas, 'text-brand-danger')}
	{@render total('Saldo', data.saldo, data.saldo >= 0 ? 'text-brand-green' : 'text-brand-danger')}
</div>

<form class="mb-4 flex flex-wrap items-end gap-2" method="GET">
	<Select name="tipo" bind:value={tipo} aria-label="Filtrar por tipo" wrapperClass="w-full sm:w-44">
		<option value="">Todos os tipos</option>
		{#each TRANSACAO_TIPO as t (t.value)}
			<option value={t.value}>{t.label}</option>
		{/each}
	</Select>
	<Select name="status" bind:value={status} aria-label="Filtrar por status" wrapperClass="w-full sm:w-44">
		<option value="">Todos os status</option>
		{#each TRANSACAO_STATUS as s (s.value)}
			<option value={s.value}>{s.label}</option>
		{/each}
	</Select>
	<Button variant="secondary" type="submit" class="max-sm:w-full">Filtrar</Button>
</form>

{#if data.loadError}
	<div class="mb-4 rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">Erro ao carregar: {data.loadError}</div>
{/if}

<Card padding="none" class="overflow-hidden">
	<DataTable {columns} data={data.transacoes} initialSort={[{ id: 'competencia', desc: true }]}>
		{#snippet row(r)}
			{@const t = r.original}
			{@const receita = t.tipo === 'receita'}
			<!-- No celular (cartões da DataTable) a 1ª célula é o título. Aqui o título
			     certo é a descrição: ela sobe para o topo com `order-first` (a linha é
			     uma coluna flex) e a data fica logo abaixo, pequena. No tablet e no
			     computador a ordem das colunas não muda. -->
			<tr class="cursor-pointer border-b border-grey-200/60 last:border-0 hover:bg-bg" onclick={() => podeEditar(perms, 'financeiro') && (editando = t)}>
				<td class="px-4 py-3 whitespace-nowrap">
					<span class="max-md:text-xs max-md:text-grey"><span class="md:hidden">Competência</span> {fmtData(t.data_competencia)}</span>
				</td>
				<td class="px-4 py-3 font-medium text-navy max-md:order-first" data-celular="cheio">
					<span class="max-md:text-[0.9375rem]">{t.descricao ?? '—'}</span>
					{#if t.categoria}
						<span class="mt-0.5 hidden text-xs font-normal text-grey md:max-xl:line-clamp-1" title={t.categoria}>{t.categoria}</span>
					{/if}
				</td>
				<!-- Categoria e cliente: até 2 linhas na tabela, com o nome inteiro no
				     title (no tablet um nome comprido virava uma coluna de 6 linhas). -->
				<td class="px-4 py-3 md:max-xl:hidden">
					<span class="md:line-clamp-2" title={t.categoria ?? undefined}>{t.categoria ?? '—'}</span>
				</td>
				<td class="px-4 py-3">
					<span class="md:line-clamp-2" title={t.cliente?.nome ?? undefined}>{t.cliente?.nome ?? '—'}</span>
				</td>
				<td class="px-4 py-3"><Badge tone={statusTone(t.status)}>{statusLabel(t.status)}</Badge></td>
				<td class="px-4 py-3 text-right whitespace-nowrap tabular-nums font-medium {receita ? 'text-brand-green' : 'text-brand-danger'}">
					{receita ? '+' : '−'}{formatBRL(t.valor)}
				</td>
				<td class="px-4 py-3 text-right">
					<a
						class="inline-flex items-center text-sm text-brand hover:underline pointer-coarse:-mr-2 pointer-coarse:min-h-11 pointer-coarse:px-2"
						href={`/financeiro/${t.id}`}
						onclick={(e) => e.stopPropagation()}>Abrir</a
					>
				</td>
			</tr>
		{/snippet}
		{#snippet empty()}
			<tr><td colspan="7" class="px-2"><EmptyState icon="dollar" title="Nenhuma transação ainda" description="Registre receitas e despesas para acompanhar o caixa." /></td></tr>
		{/snippet}
	</DataTable>
</Card>

<!-- Paginação: a listagem passou a carregar 100 por vez (antes vinha tudo, e ao
     passar do teto de linhas do PostgREST as transações antigas sumiam sem aviso
     e os totais do topo somavam um subconjunto). Ver migration 0041. -->
{#if data.paginacao.paginas > 1}
	<nav class="mt-3 flex flex-wrap items-center justify-between gap-3" aria-label="Paginação das transações">
		<p class="text-sm text-grey">
			Mostrando <strong class="text-navy tabular-nums">{primeiraLinha}–{ultimaLinha}</strong>
			de <strong class="text-navy tabular-nums">{data.paginacao.total}</strong> transações
		</p>
		<div class="flex items-center gap-2">
			<Button
				variant="secondary"
				size="sm"
				disabled={data.paginacao.pagina <= 1}
				onclick={() => irPara(data.paginacao.pagina - 1)}
			>
				Anterior
			</Button>
			<span class="text-sm tabular-nums text-slate">
				{data.paginacao.pagina} / {data.paginacao.paginas}
			</span>
			<Button
				variant="secondary"
				size="sm"
				disabled={data.paginacao.pagina >= data.paginacao.paginas}
				onclick={() => irPara(data.paginacao.pagina + 1)}
			>
				Próxima
			</Button>
		</div>
	</nav>
{/if}

<Modal open={novoAberto} title="Nova transação" size="lg" onClose={() => (novoAberto = false)}>
	<TransacaoForm
		action="/financeiro/novo"
		submitLabel="Criar transação"
		clientes={data.clientes}
		transacao={res?.values ?? null}
		error={res?.error ?? null}
		onCancel={() => (novoAberto = false)}
		onDone={aposCriar}
	/>
</Modal>

<Modal open={!!editando} title="Editar transação" size="lg" onClose={() => (editando = null)}>
	{#if editando}
		<TransacaoForm
			action={`/financeiro/${editando.id}?/update`}
			submitLabel="Salvar alterações"
			clientes={data.clientes}
			transacao={res?.values ?? editando}
			error={res?.error ?? null}
			onCancel={() => (editando = null)}
			onDone={aposEditar}
		/>
	{/if}
</Modal>
