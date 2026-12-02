<script lang="ts">
	// A carteira em lista. Na DataTable: no computador é a tabela de sempre (com
	// ordenação pelo cabeçalho); no celular cada negócio vira um cartão, com o
	// "Ordenar por" em cima — a tabela crua de 7 colunas espremia tudo em 358px.
	import { Badge, Card, DataTable, Input, Select, toneClasses, EmptyState } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
	import {
		formatBRL,
		formatData,
		stageTone,
		negocioStatusTone,
		negocioStatusLabel,
		type Negocio,
		type Stage,
		type Colaborador
	} from '$lib/crm';

	let {
		negocios = [],
		stages = [],
		colaboradores = [],
		onOpen
	}: {
		negocios?: Negocio[];
		stages?: Stage[];
		colaboradores?: Colaborador[];
		onOpen: (id: string) => void;
	} = $props();

	const stageMap = $derived(new Map(stages.map((s) => [s.id, s])));

	let busca = $state('');
	let statusFiltro = $state('aberto');
	let respFiltro = $state('');

	// Sem coluna escolhida, a lista fica na ordem de antes: os mais novos primeiro.
	const filtrados = $derived.by(() => {
		const q = busca.trim().toLowerCase();
		return negocios
			.filter((n) => {
				if (statusFiltro !== 'todos' && n.status !== statusFiltro) return false;
				if (respFiltro && n.responsavel_id !== respFiltro) return false;
				if (q) {
					const alvo = `${n.titulo} ${n.contato_nome ?? ''} ${n.contato_empresa ?? ''}`.toLowerCase();
					if (!alvo.includes(q)) return false;
				}
				return true;
			})
			.sort((a, b) => b.created_at.localeCompare(a.created_at));
	});

	/** Texto em pt-BR (acentos no lugar certo), igual à ordenação antiga. */
	const porTexto =
		(f: (n: Negocio) => string) =>
		(a: { original: Negocio }, b: { original: Negocio }) =>
			f(a.original).localeCompare(f(b.original), 'pt-BR');

	const contatoDe = (n: Negocio) => n.contato_nome ?? n.contato_empresa ?? '';

	const columns: ColumnDef<Negocio>[] = [
		{
			id: 'titulo',
			accessorFn: (n) => n.titulo,
			sortingFn: porTexto((n) => n.titulo),
			meta: { label: 'Negócio' }
		},
		{
			id: 'contato',
			accessorFn: contatoDe,
			sortingFn: porTexto(contatoDe),
			meta: { label: 'Contato' }
		},
		{
			id: 'etapa',
			// Ordena pela posição da etapa no funil, não pelo nome.
			accessorFn: (n) => (n.stage_id ? (stageMap.get(n.stage_id)?.ordem ?? 999) : 999),
			meta: { label: 'Etapa' }
		},
		{ id: 'valor', accessorFn: (n) => n.valor, meta: { label: 'Valor', thClass: 'text-right' } },
		{
			id: 'responsavel',
			accessorFn: (n) => n.responsavel_nome ?? '',
			sortingFn: porTexto((n) => n.responsavel_nome ?? ''),
			meta: { label: 'Responsável' }
		},
		{
			id: 'previsao',
			accessorFn: (n) => n.previsao_fechamento ?? '',
			sortingFn: porTexto((n) => n.previsao_fechamento ?? ''),
			meta: { label: 'Previsão', thClass: 'whitespace-nowrap' }
		},
		{ id: 'status', accessorFn: (n) => n.status, enableSorting: false, meta: { label: 'Status' } }
	];
</script>

<!-- Celular: a busca em cima, os dois filtros lado a lado e a contagem embaixo. O status
     (opções curtas) tem largura fixa e o responsável fica com o resto: meio a meio, o
     texto saía cortado ("Todos responsáv…"). -->
<div class="mb-3 flex flex-wrap items-end gap-2">
	<Input
		type="search"
		placeholder="Buscar negócio ou contato"
		aria-label="Buscar negócio ou contato"
		bind:value={busca}
		wrapperClass="w-full sm:w-64"
	/>
	<Select bind:value={statusFiltro} wrapperClass="w-30 shrink-0 sm:w-36" aria-label="Status">
		<option value="aberto">Abertos</option>
		<option value="ganho">Ganhos</option>
		<option value="perdido">Perdidos</option>
		<option value="todos">Todos</option>
	</Select>
	<Select bind:value={respFiltro} wrapperClass="min-w-0 flex-1 sm:w-48 sm:flex-none" aria-label="Responsável">
		<option value="">Todos responsáveis</option>
		{#each colaboradores as col (col.id)}
			<option value={col.id}>{col.nome}</option>
		{/each}
	</Select>
	<!-- No celular a contagem desce: os dois filtros ficam com a linha toda. -->
	<span class="ml-auto text-sm text-grey max-sm:w-full max-sm:text-right">{filtrados.length} negócio(s)</span>
</div>

<Card padding="none" class="overflow-hidden">
	<DataTable {columns} data={filtrados}>
		{#snippet row(r)}
			{@const n = r.original}
			{@const st = n.stage_id ? stageMap.get(n.stage_id) : null}
			<tr
				class="cursor-pointer border-b border-grey-200/60 last:border-0 hover:bg-bg"
				onclick={() => onOpen(n.id)}
			>
				<!-- md:min-w: o título não vira uma coluna estreita de seis linhas quando a
				     etapa e o valor (que não quebram) pegam a largura. -->
				<td class="px-4 py-3 md:min-w-48">
					<!-- Botão na 1ª célula: dá acesso por teclado à linha (a linha inteira
					     segue clicável no mouse). stopPropagation evita abrir duas vezes. -->
					<button
						type="button"
						class="rounded-[var(--radius-sm)] text-left font-medium text-navy [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
						onclick={(e) => {
							e.stopPropagation();
							onOpen(n.id);
						}}
					>
						{n.titulo}
					</button>
				</td>
				<td class="px-4 py-3 text-slate">
					{n.contato_nome ?? n.contato_empresa ?? '—'}
				</td>
				<td class="px-4 py-3">
					{#if st}
						<!-- Nome comprido da etapa trunca (com title) em vez de virar uma
						     pílula de três linhas. -->
						<span
							class="inline-block max-w-44 truncate align-middle text-xs {toneClasses[stageTone(st.cor)]} rounded-full px-2 py-0.5 font-semibold"
							title={st.nome}
						>
							{st.nome}
						</span>
					{:else}
						<span class="text-grey">—</span>
					{/if}
				</td>
				<td class="px-4 py-3 text-right tabular-nums text-navy whitespace-nowrap">{formatBRL(n.valor)}</td>
				<td class="px-4 py-3 text-slate md:min-w-28">{n.responsavel_nome ?? '—'}</td>
				<td class="px-4 py-3 whitespace-nowrap text-slate">{formatData(n.previsao_fechamento)}</td>
				<!-- Com um status só no filtro, a linha de status no cartão é repetida. -->
				<td class="px-4 py-3" data-celular={statusFiltro === 'todos' ? undefined : 'oculto'}>
					<Badge tone={negocioStatusTone(n.status)}>{negocioStatusLabel(n.status)}</Badge>
				</td>
			</tr>
		{/snippet}
		{#snippet empty()}
			<tr>
				<td colspan="7" class="px-2">
					<EmptyState icon="funnel" title="Nenhum negócio" description="Ajuste os filtros ou crie um novo negócio." />
				</td>
			</tr>
		{/snippet}
	</DataTable>
</Card>
