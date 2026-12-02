<script lang="ts" module>
	import type { ColumnDef, Row } from '@tanstack/table-core';
	/**
	 * Meta por coluna: rótulo do cabeçalho + classe do <th> (ex.: alinhamento).
	 * `rotuloCelular` troca o rótulo só nos cartões do celular. Ex.: a coluna de
	 * ações com `label: 'Ações', rotuloCelular: ''` mantém o cabeçalho no
	 * computador e, no cartão, fica sem rótulo e encostada à direita.
	 */
	export type ColMeta = { label: string; thClass?: string; rotuloCelular?: string };
	/**
	 * Como a tabela aparece no celular (até 767px):
	 * - 'cartoes' (padrão): cada linha vira um cartão; a 1ª célula é o título e as
	 *   outras viram "RÓTULO ........ valor", com o rótulo tirado do cabeçalho.
	 * - 'rolar': a tabela continua tabela e rola de lado dentro do próprio quadro,
	 *   com a 1ª coluna presa à esquerda e uma sombra indicando que há mais.
	 */
	export type ModoCelular = 'cartoes' | 'rolar';
	export type { ColumnDef, Row };
</script>

<script lang="ts" generics="T">
	// Tabela com ordenação client-side (motor do TanStack Table). As linhas são
	// renderizadas pelo caller via snippet `row` → mantém estilo/links/badges do DS.
	//
	// No celular as telas não precisam reescrever nada: os rótulos dos cartões são
	// postos nas células (data-rotulo) a partir dos cabeçalhos das colunas. Ajustes
	// finos por célula, só no modo cartões:
	//   <td data-celular="oculto">  some no celular (ex.: coluna redundante)
	//   <td data-celular="cheio">   ocupa a largura toda, sem rótulo (ex.: descrição)
	import type { Snippet } from 'svelte';
	import { untrack } from 'svelte';
	import {
		createTable,
		getCoreRowModel,
		getSortedRowModel,
		type SortingState,
		type Updater
	} from '@tanstack/table-core';
	import { manterVivos } from './tabelaViva';

	let {
		columns,
		data,
		row,
		empty,
		initialSort = [],
		celular = 'cartoes',
		class: extra = ''
	}: {
		columns: ColumnDef<T, unknown>[];
		data: T[];
		/** Renderiza um <tr> por linha. Use r.original para acessar o dado. */
		row: Snippet<[Row<T>]>;
		/** Conteúdo quando não há linhas (ex.: <tr><td colspan><EmptyState/></td></tr>). */
		empty?: Snippet;
		initialSort?: SortingState;
		/** Forma no celular (até 767px). Veja ModoCelular. */
		celular?: ModoCelular;
		class?: string;
	} = $props();

	const uid = $props.id();

	let sorting = $state<SortingState>(untrack(() => initialSort));

	const table = createTable<T>({
		get data() {
			return data;
		},
		get columns() {
			return columns;
		},
		state: {
			get sorting() {
				return sorting;
			},
			// createTable() usa exatamente o objeto passado aqui, sem preencher
			// defaults das outras features — getHeaderGroups() sempre lê
			// columnPinning.left/right internamente, então sem isso quebra em
			// TODA tabela (mesmo sem nenhuma coluna fixada).
			columnPinning: { left: [], right: [] }
		},
		onSortingChange: (updater: Updater<SortingState>) => {
			sorting = typeof updater === 'function' ? updater(sorting) : updater;
		},
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		onStateChange() {},
		renderFallbackValue: null
	});
	// O createTable lê os getters acima uma vez só; sem isto a tabela não acompanhava a troca
	// de aba, o filtro nem a recarga (ver tabelaViva.ts).
	manterVivos(table, { data: () => data, columns: () => columns });

	const headerGroups = $derived(table.getHeaderGroups());
	const rows = $derived(table.getRowModel().rows);

	const rotuloDe = (c: { columnDef: ColumnDef<T, unknown> }) =>
		(c.columnDef.meta as ColMeta | undefined)?.label ?? '';
	const rotuloCelularDe = (c: { columnDef: ColumnDef<T, unknown> }) =>
		(c.columnDef.meta as ColMeta | undefined)?.rotuloCelular ?? rotuloDe(c);
	// Coluna sem rótulo (a de ações) não ganha botão de ordenar: sobrava um "↕"
	// solto no cabeçalho, com 7px de largura.
	const ordenavel = (c: { columnDef: ColumnDef<T, unknown>; getCanSort: () => boolean }) =>
		c.getCanSort() && rotuloDe(c) !== '';

	// Rótulo de cada coluna, na ordem das células (o colspan do cabeçalho conta).
	const rotulos = $derived.by(() => {
		const ultimo = headerGroups[headerGroups.length - 1];
		if (!ultimo) return [] as string[];
		return ultimo.headers.flatMap((h) => Array(h.colSpan || 1).fill(rotuloCelularDe(h.column)) as string[]);
	});

	// Ordenação no celular: o cabeçalho some no modo cartões, então a escolha vai
	// para um seletor em cima da lista.
	const ordenaveis = $derived(
		table
			.getAllLeafColumns()
			.filter((c) => c.getCanSort() && rotuloDe(c))
			.map((c) => ({ id: c.id, label: rotuloDe(c) }))
	);
	const ordemAtual = $derived(sorting[0] ? `${sorting[0].id}:${sorting[0].desc ? 'desc' : 'asc'}` : '');

	function ordenarPor(valor: string) {
		if (!valor) {
			sorting = [];
			return;
		}
		const [id, dir] = valor.split(':');
		sorting = [{ id, desc: dir === 'desc' }];
	}

	let corpo = $state<HTMLTableSectionElement | null>(null);

	/** Põe em cada célula o rótulo da sua coluna (lido pelo CSS do modo cartões). */
	function rotular(tbody: HTMLTableSectionElement, lista: string[]) {
		for (const tr of tbody.rows) {
			let col = 0;
			for (const td of tr.cells) {
				const span = td.colSpan || 1;
				const rot = span > 1 ? '' : (lista[col] ?? '');
				if (td.dataset.rotulo !== rot) td.dataset.rotulo = rot;
				col += span;
			}
		}
	}

	// Rotula ao montar e sempre que linhas ou células mudam (ordenar, filtrar, um
	// badge que aparece). Mudar atributo não dispara childList, então não há laço.
	$effect(() => {
		const tbody = corpo;
		const lista = rotulos;
		if (!tbody || celular !== 'cartoes') return;
		rotular(tbody, lista);
		const obs = new MutationObserver(() => rotular(tbody, lista));
		obs.observe(tbody, { childList: true, subtree: true });
		return () => obs.disconnect();
	});
</script>

<!-- relative: sem ele, um filho absoluto numa célula (ex.: um sr-only no cabeçalho) escapa do
     corte da rolagem, alarga o documento e a página inteira rola de lado no celular. -->
<div class="dt relative overflow-x-auto {celular === 'cartoes' ? 'dt-cartoes' : 'dt-rolar'} {extra}">
	{#if celular === 'cartoes' && ordenaveis.length > 0 && rows.length > 1}
		<div class="dt-ordem flex items-center justify-end gap-2 border-b border-grey-200 px-4 py-2.5 md:hidden">
			<label for="{uid}-ordem" class="text-xs font-medium text-grey">Ordenar por</label>
			<select
				id="{uid}-ordem"
				class="h-9 min-w-0 max-w-[60%] rounded-[var(--radius)] border border-grey-200 bg-surface px-2.5 text-sm text-navy pointer-coarse:h-11"
				value={ordemAtual}
				onchange={(e) => ordenarPor(e.currentTarget.value)}
			>
				{#if !ordemAtual}<option value="">—</option>{/if}
				{#each ordenaveis as c (c.id)}
					<option value="{c.id}:asc">{c.label} ↑</option>
					<option value="{c.id}:desc">{c.label} ↓</option>
				{/each}
			</select>
		</div>
	{/if}
	<table class="w-full text-sm">
		<thead>
			{#each headerGroups as hg (hg.id)}
				<tr class="border-b border-grey-200 text-left text-xs uppercase tracking-wide text-grey">
					{#each hg.headers as header (header.id)}
						{@const meta = header.column.columnDef.meta as ColMeta | undefined}
						{@const dir = header.column.getIsSorted()}
						<th
							scope="col"
							class="px-4 py-3 font-semibold {meta?.thClass ?? ''}"
							aria-sort={ordenavel(header.column)
								? dir === 'asc'
									? 'ascending'
									: dir === 'desc'
										? 'descending'
										: 'none'
								: undefined}
						>
							{#if ordenavel(header.column)}
								<!-- uppercase: o preflight zera o text-transform do botão, e as colunas
								     ordenáveis saíam em minúsculas ao lado das outras em maiúsculas. -->
								<button
									type="button"
									class="inline-flex select-none items-center gap-1 rounded-[var(--radius-sm)] uppercase transition-colors hover:text-navy focus-visible:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 pointer-coarse:-my-3 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
									onclick={header.column.getToggleSortingHandler()}
								>
									{meta?.label ?? ''}
									<!-- Glifo é decorativo: a direção já vai no aria-sort do <th>. -->
									<span aria-hidden="true" class="text-xs leading-none {dir ? 'text-brand' : 'text-grey'}"
										>{dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : '↕'}</span
									>
								</button>
							{:else}
								{meta?.label ?? ''}
							{/if}
						</th>
					{/each}
				</tr>
			{/each}
		</thead>
		<tbody bind:this={corpo}>
			{#each rows as r (r.id)}
				{@render row(r)}
			{:else}
				{#if empty}{@render empty()}{/if}
			{/each}
		</tbody>
	</table>
</div>

<style>
	/* Tabela mais larga que o quadro (tablet, computador estreito, modo rolar):
	   sombra na borda direita enquanto há mais tabela para a direita. O degradê
	   "local" anda com o conteúdo e cobre a sombra quando se chega ao fim; sem
	   transbordo ele fica parado em cima dela e nada aparece. */
	.dt {
		background:
			linear-gradient(to left, var(--color-surface) 35%, transparent) right center / 2.5rem 100% no-repeat local,
			radial-gradient(farthest-side at 100% 50%, rgba(16, 24, 40, 0.16), transparent) right center / 0.9rem 100%
				no-repeat scroll;
		overscroll-behavior-x: contain;
	}

	/* Regras sem camada (o Svelte não põe o CSS do componente em @layer): vencem
	   as classes do Tailwind das células (px-4 py-3, text-right…) só no celular. */
	@media (max-width: 767.98px) {
		/* ---------- Modo cartões ---------- */
		.dt-cartoes {
			overflow: visible;
			background: none;
		}

		.dt-cartoes table,
		.dt-cartoes tbody {
			display: block;
			width: 100%;
		}

		.dt-cartoes thead {
			display: none;
		}

		.dt-cartoes :global(tbody > tr) {
			display: flex;
			flex-direction: column;
			gap: 0.4rem;
			padding: 0.9rem 1rem;
		}

		.dt-cartoes :global(tbody > tr > td) {
			display: flex;
			align-items: baseline;
			justify-content: space-between;
			gap: 0.75rem;
			min-width: 0;
			padding: 0;
			text-align: right;
			overflow-wrap: anywhere;
		}

		/* Rótulo da coluna à esquerda do valor. */
		.dt-cartoes :global(tbody > tr > td::before) {
			content: attr(data-rotulo);
			flex-shrink: 0;
			max-width: 45%;
			text-align: left;
			font-size: 0.75rem;
			font-weight: 600;
			letter-spacing: 0.03em;
			text-transform: uppercase;
			color: var(--color-grey);
		}

		/* 1ª célula: título do cartão, sem rótulo. */
		.dt-cartoes :global(tbody > tr > td:first-child) {
			justify-content: flex-start;
			text-align: left;
			font-size: 0.9375rem;
			padding-bottom: 0.15rem;
		}

		.dt-cartoes :global(tbody > tr > td:first-child::before),
		.dt-cartoes :global(tbody > tr > td[data-rotulo='']::before),
		.dt-cartoes :global(tbody > tr > td[data-celular='cheio']::before) {
			display: none;
		}

		/* Coluna sem rótulo (ações): encostada à direita. */
		.dt-cartoes :global(tbody > tr > td[data-rotulo='']:not(:first-child)) {
			justify-content: flex-end;
		}

		.dt-cartoes :global(tbody > tr > td[data-celular='cheio']) {
			display: block;
			text-align: left;
		}

		.dt-cartoes :global(tbody > tr > td[data-celular='oculto']),
		.dt-cartoes :global(tbody > tr > td.hidden) {
			display: none;
		}

		/* Linha de estado vazio (colspan): bloco centralizado. */
		.dt-cartoes :global(tbody > tr > td[colspan]) {
			display: block;
			text-align: center;
		}

		/* ---------- Modo rolar ---------- */
		/* Sem quebra de linha: cada coluna fica com a largura do seu conteúdo e a
		   tabela rola. Só o nome (1ª coluna) pode quebrar, com um mínimo legível. */
		.dt-rolar :global(th),
		.dt-rolar :global(td) {
			white-space: nowrap;
		}

		.dt-rolar :global(td:first-child) {
			min-width: 10rem;
			white-space: normal;
		}

		/* 1ª coluna presa: o nome da linha continua à vista ao rolar. */
		.dt-rolar :global(th:first-child),
		.dt-rolar :global(td:first-child) {
			position: sticky;
			left: 0;
			z-index: 1;
			background: var(--color-surface);
			box-shadow: 1px 0 0 var(--color-grey-200);
		}
	}
</style>
