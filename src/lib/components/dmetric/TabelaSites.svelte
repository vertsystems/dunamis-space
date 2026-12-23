<script lang="ts">
	// Os sites do DMetric lado a lado, como a tabela do Google Analytics: em
	// ordem de páginas vistas, com o total no topo e a fatia de cada site.
	// Clicar num site abre a página dele (/dtools/dmetric/site/[id]).
	import {
		duracao,
		enderecoDoSite,
		linhasDosSites,
		nomeDoSite,
		numero,
		porcentagem,
		type DMetricSite,
		type NumerosSite
	} from '$lib/dmetric/painel';
	import { ChevronRight } from '@lucide/svelte';

	let {
		sites,
		numeros,
		selecionado,
		onescolher,
		soComVisitas = false
	}: {
		sites: DMetricSite[];
		numeros: NumerosSite[];
		/** Site do filtro, se houver: a linha dele fica marcada. */
		selecionado: string | null;
		onescolher: (id: string) => void;
		/** Com filtro, só os sites que tiveram visita (os outros só não bateram com o filtro). */
		soComVisitas?: boolean;
	} = $props();

	const dados = $derived(linhasDosSites(sites, numeros));
	const linhas = $derived(soComVisitas ? dados.linhas.filter((l) => l.visualizacoes > 0) : dados.linhas);
	// No celular a lista começa com os 10 primeiros: os 42 em cartões davam metros de rolagem.
	const NO_CELULAR = 10;
	let todos = $state(false);
	const fatia = (n: number, t: number) => (t ? porcentagem(n / t) : '');
	const decimal = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

	const th = 'px-3 py-2.5 text-right font-semibold';

	// Faixas do ranking: do 1º ao 5º verde claro, do 6º ao 15º marrom claro. A
	// cor vai cheia no número e, com 15%, no fundo da linha inteira. Site sem
	// visita no período não entra na faixa.
	const VERDE = '#abffca';
	const MARROM = '#c4a484';
	const tomDa = (posicao: number) => (posicao <= 5 ? VERDE : posicao <= 15 ? MARROM : null);
</script>

{#if sites.length === 0}
	<p class="py-6 text-center text-sm text-grey">Nenhum endereço nesta categoria ainda.</p>
{:else if linhas.length === 0}
	<p class="py-6 text-center text-sm text-grey">Nenhuma visita com estes filtros nesta categoria.</p>
{:else}
	<!-- No celular, um cartão por site, com os números embaixo do nome: a tabela tem 760 px e
	     deixava os números escondidos atrás da rolagem, longe do nome. -->
	<div class="md:hidden">
		<p class="flex flex-wrap gap-x-3 gap-y-0.5 border-y border-grey-200 bg-bg/50 px-4 py-2.5 text-xs tabular-nums text-slate">
			<span class="font-bold text-navy-900">Total</span>
			<span><b class="font-semibold text-navy-900">{numero(dados.total.visualizacoes)}</b> páginas vistas</span>
			<span><b class="font-semibold text-navy-900">{numero(dados.total.visitas)}</b> visitas</span>
			{#if dados.total.visitas}<span>{duracao(dados.total.tempoMedio)} por visita</span>{/if}
			<span><b class="font-semibold text-navy-900">{numero(dados.total.cliques)}</b> cliques</span>
		</p>
		<ul class="divide-y divide-grey-200/70">
			{#each todos ? linhas : linhas.slice(0, NO_CELULAR) as l, i (l.site.id)}
				{@const nome = nomeDoSite(l.site)}
				{@const endereco = enderecoDoSite(l.site)}
				{@const tom = l.visualizacoes ? tomDa(i + 1) : null}
				<li
					class="{tom ? 'linha-tom' : ''} {selecionado === l.site.id ? 'shadow-[inset_3px_0_0_var(--color-brand)]' : ''} {l.site.ativo ? '' : 'opacity-60'}"
					style={tom ? `--tom: ${tom}` : undefined}
				>
					<button
						type="button"
						onclick={() => onescolher(l.site.id)}
						aria-label="Abrir a página de {nome}"
						class="flex w-full items-start gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/30"
					>
						{#if tom}
							<span class="mt-0.5 inline-grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.5 text-xs font-bold tabular-nums text-navy-900" style="background: {tom}">{i + 1}</span>
						{:else}
							<span class="mt-0.5 inline-block min-w-6 shrink-0 text-center text-xs tabular-nums text-grey">{i + 1}</span>
						{/if}
						<span class="min-w-0 flex-1">
							<span class="block truncate text-sm font-semibold text-navy">{nome}</span>
							{#if endereco && endereco !== nome}<span class="block truncate text-xs text-grey">{endereco}</span>{/if}
							{#if l.visualizacoes}
								<!-- Duas colunas fixas: os números ficam alinhados de um site para o outro. -->
								<span class="mt-1 grid grid-cols-[auto_auto] justify-start gap-x-4 gap-y-0.5 text-xs whitespace-nowrap tabular-nums text-slate">
									<span><b class="font-semibold text-navy-900">{numero(l.visualizacoes)}</b> páginas vistas</span>
									<span><b class="font-semibold text-navy-900">{numero(l.visitas)}</b> visitas</span>
									<span>{duracao(l.tempoMedio)} por visita</span>
									<span><b class="font-semibold text-navy-900">{numero(l.cliques)}</b> {l.cliques === 1 ? 'clique' : 'cliques'}</span>
								</span>
							{:else}
								<span class="mt-1 block text-xs text-grey">{l.site.ativo ? 'sem visitas neste período' : 'pausado'}</span>
							{/if}
						</span>
						<ChevronRight size={16} class="mt-0.5 shrink-0 text-grey" />
					</button>
				</li>
			{/each}
		</ul>
		{#if linhas.length > NO_CELULAR}
			<button
				type="button"
				onclick={() => (todos = !todos)}
				class="flex min-h-11 w-full items-center justify-center border-t border-grey-200 px-4 text-sm font-medium text-brand"
			>
				{todos ? 'Mostrar menos' : `Ver todos (${linhas.length})`}
			</button>
		{/if}
	</div>

	<div class="overflow-x-auto max-md:hidden">
		<table class="w-full min-w-[760px] border-collapse text-left">
			<thead>
				<tr class="border-b border-grey-200 text-xs uppercase tracking-wider text-grey">
					<th scope="col" class="w-10 py-2.5 pl-5 pr-2 font-semibold">Nº</th>
					<th scope="col" class="px-3 py-2.5 font-semibold">Site</th>
					<th scope="col" class={th}>Páginas vistas</th>
					<th scope="col" class={th}>Visitas</th>
					<th scope="col" class={th}>Páginas por visita</th>
					<th scope="col" class={th}>Tempo médio</th>
					<th scope="col" class="{th} pr-5">Cliques</th>
				</tr>
			</thead>
			<tbody class="divide-y divide-grey-200/70">
				<!-- Total no topo, como no Analytics -->
				<tr class="bg-bg/50 text-xs font-bold text-navy-900">
					<td class="py-2.5 pl-5 pr-2"></td>
					<td class="px-3 py-2.5">Total</td>
					<td class="px-3 py-2.5 text-right tabular-nums">{numero(dados.total.visualizacoes)}</td>
					<td class="px-3 py-2.5 text-right tabular-nums">{numero(dados.total.visitas)}</td>
					<td class="px-3 py-2.5 text-right tabular-nums">{dados.total.visitas ? decimal(dados.total.paginasPorVisita) : '—'}</td>
					<td class="px-3 py-2.5 text-right tabular-nums">{dados.total.visitas ? duracao(dados.total.tempoMedio) : '—'}</td>
					<td class="py-2.5 pl-3 pr-5 text-right tabular-nums">{numero(dados.total.cliques)}</td>
				</tr>
				{#each linhas as l, i (l.site.id)}
					{@const marcado = selecionado === l.site.id}
					{@const nome = nomeDoSite(l.site)}
					{@const endereco = enderecoDoSite(l.site)}
					{@const tom = l.visualizacoes ? tomDa(i + 1) : null}
					<!-- O site do filtro ganha uma barra azul à esquerda (o fundo é o da faixa). -->
					<tr
						class="cursor-pointer text-xs transition-colors {tom ? 'linha-tom' : 'hover:bg-bg/60'} {marcado
							? 'shadow-[inset_3px_0_0_var(--color-brand)]'
							: ''} {l.site.ativo ? '' : 'opacity-60'}"
						style={tom ? `--tom: ${tom}` : undefined}
						onclick={() => onescolher(l.site.id)}
					>
						<td class="py-2 pl-5 pr-2">
							{#if tom}
								<span class="inline-grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold tabular-nums text-navy-900" style="background: {tom}">{i + 1}</span>
							{:else}
								<span class="inline-block min-w-6 text-center tabular-nums text-grey">{i + 1}</span>
							{/if}
						</td>
						<td class="px-3 py-2">
							<button
								type="button"
								onclick={(e) => {
									e.stopPropagation();
									onescolher(l.site.id);
								}}
								aria-label="Abrir a página de {nome}"
								class="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 rounded-[var(--radius-sm)] pointer-coarse:min-h-11"
							>
								<span class="block font-semibold text-navy">{nome}</span>
								{#if endereco && endereco !== nome}
									<span class="block text-xs text-grey">{endereco}</span>
								{/if}
							</button>
						</td>
						{#if l.visualizacoes}
							<td class="px-3 py-2 text-right tabular-nums text-navy-900">
								{numero(l.visualizacoes)} <span class="text-grey">({fatia(l.visualizacoes, dados.total.visualizacoes)})</span>
							</td>
							<td class="px-3 py-2 text-right tabular-nums text-navy-900">
								{numero(l.visitas)} <span class="text-grey">({fatia(l.visitas, dados.total.visitas)})</span>
							</td>
							<td class="px-3 py-2 text-right tabular-nums text-slate">{decimal(l.paginasPorVisita)}</td>
							<td class="px-3 py-2 text-right tabular-nums text-slate">{duracao(l.tempoMedio)}</td>
							<td class="py-2 pl-3 pr-5 text-right tabular-nums text-navy-900">
								{numero(l.cliques)}
								{#if l.cliques}<span class="text-grey">({fatia(l.cliques, dados.total.cliques)})</span>{/if}
							</td>
						{:else}
							<td colspan="5" class="py-2 pl-3 pr-5 text-right text-xs text-grey">
								{l.site.ativo ? 'sem visitas neste período' : 'pausado'}
							</td>
						{/if}
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{/if}

<style>
	/* A linha inteira com a cor da faixa a 15%; passando o mouse, um pouco mais forte. */
	.linha-tom {
		background: color-mix(in srgb, var(--tom) 15%, transparent);
	}
	.linha-tom:hover {
		background: color-mix(in srgb, var(--tom) 32%, transparent);
	}
</style>
