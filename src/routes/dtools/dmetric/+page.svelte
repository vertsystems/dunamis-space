<script lang="ts">
	// DMetric — acessos dos sites da Dunamis e dos clientes.
	import { goto, invalidateAll } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { Card, Tabs } from '$lib/components/ui';
	import MapaMundi from '$lib/components/dmetric/MapaMundi.svelte';
	import RankingPaises from '$lib/components/dmetric/RankingPaises.svelte';
	import RankingCidades from '$lib/components/dmetric/RankingCidades.svelte';
	import TabelaSites from '$lib/components/dmetric/TabelaSites.svelte';
	import HorariosPico from '$lib/components/dmetric/HorariosPico.svelte';
	import BaixoAcesso from '$lib/components/dmetric/BaixoAcesso.svelte';
	import AgoraNoSite from '$lib/components/dmetric/AgoraNoSite.svelte';
	import LinhaDoTempo from '$lib/components/dmetric/LinhaDoTempo.svelte';
	import EscolhaPeriodo from '$lib/components/dmetric/EscolhaPeriodo.svelte';
	import ListaDimensao from '$lib/components/dmetric/ListaDimensao.svelte';
	import Sites from '$lib/components/dmetric/Sites.svelte';
	import Saude from '$lib/components/dmetric/Saude.svelte';
	import BotoesPeriodo from '$lib/components/dmetric/BotoesPeriodo.svelte';
	import FiltrosAtivos from '$lib/components/dmetric/FiltrosAtivos.svelte';
	import Variacao from '$lib/components/dmetric/Variacao.svelte';
	import Resultados from '$lib/components/dmetric/Resultados.svelte';
	import RelatoriosMensais from '$lib/components/dmetric/RelatoriosMensais.svelte';
	import { podeEditar, podeExcluir } from '$lib/permissoes';
	import {
		CATEGORIAS,
		RECENTES,
		bandeira,
		categoriaDoSite,
		dataBr,
		duracao,
		enderecoDaPagina,
		nomeDoSite,
		nomePais,
		numero,
		paginasComBaixoAcesso,
		porcentagem,
		serieDoPeriodo,
		serieRecente,
		visitasPorPais,
		type Categoria,
		type ItemDimensao
	} from '$lib/dmetric/painel';
	import {
		buscaCom,
		buscaParaSite,
		comSerieAnterior,
		lerPagina,
		semFiltros,
		valorDaPagina,
		type Comparacao,
		type DimensaoFiltro
	} from '$lib/dmetric/recorte';
	import { ChartSpline, Globe, Eye, Users, MapPinned, Info, Timer, HeartPulse, Tv, MessageCircle } from '@lucide/svelte';

	let { data } = $props();

	// ---- Abas -----------------------------------------------------------------
	type Aba = 'painel' | 'saude' | 'sites' | 'relatorios';
	const K_ABA = 'dmetric_aba';
	function abaSalva(): Aba {
		try {
			const a = localStorage.getItem(K_ABA);
			return a === 'sites' || a === 'saude' || a === 'relatorios' ? a : 'painel';
		} catch {
			return 'painel';
		}
	}
	let aba = $state<Aba>('painel');
	$effect(() => {
		aba = abaSalva();
	});
	function abrir(a: Aba) {
		aba = a;
		try {
			localStorage.setItem(K_ABA, a);
		} catch {
			/* sem armazenamento: só não lembra a aba */
		}
	}

	// ---- Barra presa no topo ----------------------------------------------------
	// A faixa "Filtrando" também prende: fica logo abaixo, pela altura da barra.
	// Com `contents` (abaixo de 1280 px) a barra mede 0 e vale a altura dos filtros.
	let alturaBarra = $state(0);
	let alturaFiltros = $state(0);

	// ---- Categoria do ranking (Sites, PageLinks, Web Apps) ---------------------
	const K_CATEGORIA = 'dmetric_categoria';
	let categoria = $state<Categoria>('sites');
	$effect(() => {
		try {
			const salva = CATEGORIAS.find((c) => c.id === localStorage.getItem(K_CATEGORIA));
			if (salva) categoria = salva.id;
		} catch {
			/* sem armazenamento: abre em Sites */
		}
	});
	function escolherCategoria(v: string) {
		categoria = v as Categoria;
		try {
			localStorage.setItem(K_CATEGORIA, v);
		} catch {
			/* sem armazenamento: só não lembra a categoria */
		}
	}
	// Escolher um site no topo abre a aba em que ele está.
	const categoriaDoFiltro = $derived.by(() => {
		const s = data.site ? data.sites.find((x) => x.id === data.site) : null;
		return s ? categoriaDoSite(s) : null;
	});
	$effect(() => {
		if (categoriaDoFiltro) categoria = categoriaDoFiltro;
	});
	const porCategoria = $derived({
		sites: data.sites.filter((s) => categoriaDoSite(s) === 'sites'),
		pagelinks: data.sites.filter((s) => categoriaDoSite(s) === 'pagelinks'),
		apps: data.sites.filter((s) => categoriaDoSite(s) === 'apps')
	});
	const sitesDoRanking = $derived(porCategoria[categoria]);
	// Total, fatias e posição são só da categoria aberta.
	const numerosDoRanking = $derived.by(() => {
		const ids = new Set(sitesDoRanking.map((s) => s.id));
		return data.porSite.filter((n) => ids.has(n.site_id));
	});
	const abasDoRanking = $derived(
		CATEGORIAS.map((c) => ({ value: c.id, label: `${c.rotulo} (${porCategoria[c.id].length})` }))
	);

	// ---- Filtros (na URL: o link do painel abre no mesmo recorte) -------------
	// O resto do endereço fica: trocar o período mantém os filtros e a comparação.
	function filtrar(chave: 'site' | 'periodo' | 'grafico' | 'comparar', valor: string) {
		const mudancas: Record<string, string | null> = {
			// O mês de hoje (no gráfico) e o período anterior (na comparação) são o padrão: não vão na URL.
			[chave]: (chave === 'grafico' && valor === data.hoje.slice(0, 7)) || (chave === 'comparar' && valor === 'anterior') ? null : valor
		};
		// A página do filtro é de um site: escolher outro site no topo tira esse filtro.
		if (chave === 'site' && valor && data.filtros.pagina && lerPagina(data.filtros.pagina).site !== valor) mudancas.pagina = null;
		goto(buscaCom(page.url.searchParams, mudancas), { keepFocus: true, noScroll: true, replaceState: true });
	}

	// Clicar num item de uma lista filtra a tela toda; clicar no item do filtro ligado tira o filtro.
	const linkFiltro = (d: DimensaoFiltro, valor: string) =>
		buscaCom(page.url.searchParams, { [d]: data.filtros[d] === valor ? null : valor });
	const linkDo = (d: DimensaoFiltro) => (i: ItemDimensao) => linkFiltro(d, i.valor);
	const ativoEm = (d: DimensaoFiltro) => (i: ItemDimensao) => data.filtros[d] === i.valor;
	const linkPagina = (i: ItemDimensao) => linkFiltro('pagina', valorDaPagina(i.site_id, i.valor));
	const paginaAtiva = (i: ItemDimensao) => data.filtros.pagina === valorDaPagina(i.site_id, i.valor);
	/** Como o valor do filtro aparece na etiqueta. */
	function rotularFiltro(d: DimensaoFiltro, v: string): string {
		if (d === 'pais') return `${bandeira(v)} ${nomePais(v)}`;
		if (d === 'pagina') {
			const pg = lerPagina(v);
			return tituloDaPagina(pg.caminho, { site_id: pg.site });
		}
		return v;
	}
	/** Enquanto o painel novo carrega (um filtro, outro período), o atual fica esmaecido. */
	const carregando = $derived(!!navigating.to && navigating.to.url.pathname === page.url.pathname);

	// ---- Números ----------------------------------------------------------------
	const comHistorico = $derived(data.historico.length > 0);
	const totalHistorico = $derived(data.historico.reduce((s, h) => s + h.usuarios, 0));
	const paises = $derived(visitasPorPais(data.painel.dimensoes.pais, data.historico));
	const visitas = $derived(data.painel.visitas + totalHistorico);
	const recebendo = $derived(data.sites.filter((s) => s.ativo && s.ultima_visita).length);
	const lider = $derived.by(() => {
		let melhor: [string, number] | null = null;
		let soma = 0;
		for (const [iso, n] of paises) {
			soma += n;
			if (!melhor || n > melhor[1]) melhor = [iso, n];
		}
		return melhor ? { iso: melhor[0], fatia: melhor[1] / (soma || 1) } : null;
	});
	const temVivo = $derived(data.painel.visualizacoes > 0);
	/** Tempo médio por visita — só do script (o histórico do GA não traz). */
	const tempoMedio = $derived(data.painel.visitas ? (data.painel.segundos ?? 0) / data.painel.visitas : 0);

	// ---- Comparação ------------------------------------------------------------------
	const antes = $derived(data.comparativo?.numeros ?? null);
	const dicaAntes = (n: string) => `Antes: ${n} · ${data.comparativo?.descricao} (${data.comparativo?.datas})`;
	const tempoAntes = $derived(antes && antes.visitas ? antes.segundos / antes.visitas : 0);

	let destaque = $state<string | null>(null);
	/** Países com gente no site agora (vem do AgoraNoSite, vai para o mapa pulsar). */
	let paisesAgora = $state<string[]>([]);

	// Alerta de baixo acesso: últimos 30 dias, de todos os sites — ou só do
	// site escolhido no filtro.
	const baixoAcesso = $derived(
		paginasComBaixoAcesso(data.site ? data.sites.filter((s) => s.id === data.site) : data.sites, data.porSite30)
	);

	// ---- Últimas horas ------------------------------------------------------------
	const recente = $derived(!!RECENTES[data.periodo]);
	const serieAtual = $derived(
		recente
			? serieRecente(data.painel.serie ?? [])
			: serieDoPeriodo(data.porDia, data.grafico.de, data.grafico.ate, data.hoje, data.primeiroGrafico)
	);
	// A linha tracejada: a série de antes, ponto a ponto com a de agora.
	const serieAntes = $derived(
		recente
			? data.serieAnterior
				? serieRecente(data.serieAnterior)
				: null
			: data.porDiaAnterior && data.graficoAnterior
				? serieDoPeriodo(data.porDiaAnterior, data.graficoAnterior.de, data.graficoAnterior.ate, data.hoje, data.primeiroGrafico)
				: null
	);
	const serie = $derived(serieAntes ? comSerieAnterior(serieAtual, serieAntes) : serieAtual);
	const legenda = $derived(
		!data.comparativo
			? null
			: recente
				? { atual: data.periodo === '1h' ? 'esta hora' : 'estas 24 horas', anterior: data.comparativo.descricao }
				: data.graficoAnterior
					? { atual: data.grafico.rotulo.replace(/^ano de /, ''), anterior: data.graficoAnterior.rotulo }
					: null
	);
	const visitasDoGrafico = $derived(data.porDia.reduce((t, d) => t + d.visitas, 0));
	const tituloSerie = $derived(
		data.periodo === '1h' ? 'Visitas a cada 5 minutos' : data.periodo === '24h' ? 'Visitas por hora' : 'Visitas por dia'
	);

	// Na última hora o painel se atualiza sozinho, como o "tempo real" do Analytics.
	$effect(() => {
		if (data.periodo !== '1h') return;
		const t = setInterval(() => invalidateAll(), 60_000);
		return () => clearInterval(t);
	});

	// Páginas: o título que o script mandou; sem título, o endereço completo.
	const sitesPorId = $derived(new Map(data.sites.map((s) => [s.id, s])));
	const titulos = $derived(new Map(data.titulos.map((t) => [`${t.site_id}|${t.caminho}`, t.titulo])));
	const tituloDaPagina = (valor: string, item: { site_id?: string | null }) =>
		titulos.get(`${item.site_id}|${valor}`) || enderecoDaPagina(sitesPorId.get(item.site_id ?? ''), valor);
	const enderecoDoItem = (item: { valor: string; site_id?: string | null }) =>
		titulos.get(`${item.site_id}|${item.valor}`) ? enderecoDaPagina(sitesPorId.get(item.site_id ?? ''), item.valor) : null;
	const nomePagina = (siteId: string, caminho: string) => tituloDaPagina(caminho, { site_id: siteId });

	const podeEditarSites = $derived(podeEditar(data.permissoes, 'dmetric'));
	/** Mensagens do mês esperando revisão: o número vai na aba. */
	const pendentesRelatorio = $derived(data.relatorios.filter((r) => r.status === 'pendente').length);
	const podeExcluirSites = $derived(podeExcluir(data.permissoes, 'dmetric'));

	const selectCls =
		'h-9 rounded-[var(--radius)] border border-grey-200 bg-surface px-3 text-sm font-medium text-navy shadow-xs transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25 pointer-coarse:h-11';
</script>

<svelte:head>
	<title>DMetric | Dunamis Space</title>
</svelte:head>

{#if data.pendente}
	<Card class="border-dashed py-12 text-center">
		<p class="text-sm text-slate">O DMetric ainda não foi ativado no banco (migration 0072).</p>
	</Card>
{:else}
	<!-- Linha 1: abas à esquerda, filtros à direita — os filtros valem para a tela toda.
	     Abaixo de 1280 px os dois não cabem lado a lado: os filtros descem inteiros para a
	     linha de baixo, em vez de a caixa do período ficar sozinha numa segunda linha.
	     A barra fica presa no topo ao rolar. Abaixo de 1280 px só os filtros prendem (a linha
	     das abas sobe com a página): por isso o `contents`, que solta os dois da caixa. -->
	<div
		bind:offsetHeight={alturaBarra}
		class="contents xl:sticky xl:top-[var(--ds-topbar-full)] xl:z-[25] xl:-mx-2 xl:-mt-2 xl:mb-3 xl:flex xl:items-start xl:justify-between xl:gap-3 xl:bg-bg/95 xl:px-2 xl:py-2 xl:backdrop-blur xl:before:absolute xl:before:inset-x-0 xl:before:bottom-full xl:before:h-4 xl:before:bg-bg"
	>
		<div class="flex min-w-0 flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap {aba === 'painel' || aba === 'saude' ? 'max-xl:mb-1' : 'max-xl:mb-5'}">
		<!-- No celular as quatro abas dividem a largura, com o ícone em cima do nome (lado a
		     lado elas passavam de 400 px e empurravam a página). -->
		<nav class="grid w-full shrink-0 grid-cols-4 rounded-full bg-bg p-0.5 max-sm:rounded-[var(--radius-lg)] sm:inline-flex sm:w-auto sm:self-start" aria-label="Seções do DMetric">
			{#each [{ id: 'painel', label: 'Painel', icon: ChartSpline }, { id: 'saude', label: 'Saúde', icon: HeartPulse }, { id: 'sites', label: 'Sites', icon: Globe }, { id: 'relatorios', label: 'Relatórios', icon: MessageCircle }] as const as item (item.id)}
				{@const Ico = item.icon}
				<button
					type="button"
					onclick={() => abrir(item.id)}
					aria-current={aba === item.id ? 'page' : undefined}
					class="relative inline-flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-xs font-medium whitespace-nowrap transition-colors pointer-coarse:min-h-11 max-sm:min-h-11 max-sm:rounded-[var(--radius)] sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm {aba === item.id
						? 'bg-surface text-navy shadow-sm'
						: 'text-grey hover:text-navy'}"
				>
					<Ico size={15} class="shrink-0" /><span>{item.label}{#if item.id === 'sites'}<span class="tabular-nums text-grey">{' '}({data.sites.length})</span>{/if}</span>
					{#if item.id === 'relatorios' && pendentesRelatorio}<span class="rounded-full bg-[#fff4e5] px-1.5 text-[11px] font-bold tabular-nums text-[#9a6b16] max-sm:absolute max-sm:right-1 max-sm:top-0.5">{pendentesRelatorio}</span>{/if}
				</button>
			{/each}
		</nav>
		{#if aba === 'painel'}
			<AgoraNoSite inicial={data.agora} site={data.site} {nomePagina} bind:paises={paisesAgora} curto />
		{/if}
		</div>

		{#if aba === 'painel' || aba === 'saude'}
			<div
				bind:offsetHeight={alturaFiltros}
				class="flex flex-wrap items-center gap-2 max-xl:sticky max-xl:top-[var(--ds-topbar-full)] max-xl:z-[25] max-xl:-mx-2 max-xl:mb-3 max-xl:bg-bg/95 max-xl:px-2 max-xl:py-2 max-xl:backdrop-blur max-xl:before:absolute max-xl:before:inset-x-0 max-xl:before:bottom-full max-xl:before:h-4 max-xl:before:bg-bg xl:min-w-0 xl:flex-nowrap"
			>
				<!-- Modo TV: só o ícone; a explicação aparece ao passar o mouse (ou focar). -->
				<a
					href="/dtools/dmetric/tv{data.site ? `?site=${data.site}` : ''}"
					aria-label="Modo TV: tela cheia para a TV do escritório ou a reunião com o cliente"
					class="group relative grid size-9 shrink-0 place-items-center rounded-[var(--radius)] border border-grey-200 bg-surface text-navy shadow-xs transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25 pointer-coarse:size-11"
				>
					<Tv size={16} />
					<span
						role="tooltip"
						class="pointer-events-none absolute left-0 top-full z-20 mt-2 w-max max-w-64 rounded-[var(--radius-sm)] bg-navy-900 px-2.5 py-1.5 text-left text-xs font-medium leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
					>
						Modo TV: tela cheia para a TV do escritório ou a reunião com o cliente
					</span>
				</a>
				<!-- Largura fixa: sem ela, a caixa cresce até o nome de site mais longo. No celular
				     ela ocupa o resto da linha, ao lado do botão da TV. -->
				<select
					aria-label="Site"
					class="{selectCls} min-w-0 flex-1 truncate md:w-[17.5rem] md:max-w-full md:flex-none xl:shrink"
					value={data.site ?? ''}
					onchange={(e) => filtrar('site', e.currentTarget.value)}
				>
					<option value="">Todos os sites</option>
					{#each data.sites as s (s.id)}<option value={s.id}>{nomeDoSite(s)}</option>{/each}
				</select>
				<BotoesPeriodo valor={data.periodo} onescolher={(p) => filtrar('periodo', p)} />
			</div>
		{/if}
	</div>

	{#if aba === 'sites'}
		<Sites sites={data.sites} historico={data.resumoHistorico} podeEditar={podeEditarSites} podeExcluir={podeExcluirSites} />
	{:else if aba === 'relatorios'}
		<RelatoriosMensais
			relatorios={data.relatorios}
			recebem={data.recebem}
			sites={data.sites}
			mesPadrao={data.mesRelatorio}
			podeEditar={podeEditarSites}
		/>
	{:else if aba === 'saude'}
		<Saude saude={data.saude} sites={data.sites} />
	{:else}
		<!-- O recorte: os filtros ligados e com o que comparar (presa no topo, com filtro). -->
		<FiltrosAtivos
			topo={alturaBarra || alturaFiltros}
			filtros={data.filtros}
			rotular={rotularFiltro}
			comparacao={data.comparacao}
			podeComparar={data.periodo !== 'tudo'}
			oncomparar={(c: Comparacao) => filtrar('comparar', c)}
			nota={data.nota}
		/>

		<div class="transition-opacity duration-150 {carregando ? 'opacity-60' : ''}" aria-busy={carregando}>
		<!-- Indicadores -->
		<!-- No celular (duas colunas), o quinto número ocupa a linha toda em vez de ficar sozinho pela metade. -->
		<div class="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5 max-md:[&>*:last-child:nth-child(odd)]:col-span-2">
			{#each [
				{ rotulo: 'Visitas', valor: numero(visitas), nota: comHistorico ? `inclui ${numero(totalHistorico)} do GA (${data.resumoHistorico.anos})` : recente ? 'pessoas diferentes no período' : 'cada pessoa conta uma vez por dia', icon: Users,
					atual: data.painel.visitas, antes: antes?.visitas ?? null, dica: antes ? dicaAntes(`${numero(antes.visitas)} visitas`) : '' },
				{ rotulo: 'Páginas vistas', valor: numero(data.painel.visualizacoes), nota: 'registradas pelo script', icon: Eye,
					atual: data.painel.visualizacoes, antes: antes?.visualizacoes ?? null, dica: antes ? dicaAntes(`${numero(antes.visualizacoes)} páginas vistas`) : '' },
				{ rotulo: 'Tempo médio', valor: tempoMedio ? duracao(tempoMedio) : '—', nota: 'na tela, por visita', icon: Timer,
					atual: tempoMedio, antes: antes && tempoAntes && !data.comparativo?.semEventos ? tempoAntes : null, dica: dicaAntes(`${duracao(tempoAntes)} por visita`) },
				{ rotulo: 'Países alcançados', valor: numero(paises.size), nota: lider ? `${porcentagem(lider.fatia)} do ${nomePais(lider.iso)}` : 'nenhum ainda', icon: Globe, atual: 0, antes: null, dica: '' },
				{ rotulo: 'Sites com o script', valor: `${recebendo} de ${data.sites.length}`, nota: 'recebendo visitas', icon: MapPinned, atual: 0, antes: null, dica: '' }
			] as t (t.rotulo)}
				{@const Ico = t.icon}
				<Card padding="sm">
					<p class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-grey">
						<Ico size={13} />{t.rotulo}
					</p>
					<div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
						<p class="text-2xl font-bold tabular-nums text-navy-900">{t.valor}</p>
						{#if t.antes !== null}<Variacao atual={t.atual} anterior={t.antes} dica={t.dica} />{/if}
					</div>
					<p class="mt-0.5 truncate text-xs text-grey" title={t.nota}>{t.nota}</p>
				</Card>
			{/each}
		</div>

		<!-- Mapa + países + cidades -->
		<div class="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-4">
			<Card class="lg:col-span-2">
				<div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
					<h2 class="text-base font-bold text-navy">De onde vêm as visitas</h2>
					{#if comHistorico}
						<p class="flex items-center gap-1 text-xs text-grey">
							<Info size={12} /> No histórico do GA, cada visita é um "usuário ativo".
						</p>
					{/if}
				</div>
				<MapaMundi
					valores={paises}
					bind:destaque
					pulsando={paisesAgora}
					onescolher={(iso) => goto(linkFiltro('pais', iso), { noScroll: true, keepFocus: true })}
				/>
			</Card>
			<Card class="flex flex-col">
				<h2 class="mb-3 flex items-baseline justify-between text-base font-bold text-navy">
					Países <span class="text-xs font-medium text-grey">{paises.size}</span>
				</h2>
				<RankingPaises valores={paises} bind:destaque link={(iso) => linkFiltro('pais', iso)} ativo={data.filtros.pais ?? null} />
			</Card>
			<Card class="flex flex-col">
				<h2 class="mb-3 flex items-baseline justify-between text-base font-bold text-navy">
					Cidades
					{#if data.painel.dimensoes.cidade?.length}
						<!-- O total de verdade: a lista vem com as 100 primeiras (0088). -->
						<span class="text-xs font-medium text-grey">{numero(data.painel.totais?.cidade?.n ?? data.painel.dimensoes.cidade.filter((c) => c.valor).length)}</span>
					{/if}
				</h2>
				<RankingCidades
					itens={data.painel.dimensoes.cidade}
					total={data.painel.totais?.cidade}
					link={(c) => linkFiltro('cidade', c)}
					ativa={data.filtros.cidade ?? null}
				/>
			</Card>
		</div>

		<!-- Os sites lado a lado, como a tabela do Analytics: um ranking por categoria. -->
		<Card padding="none" class="mb-5 overflow-hidden">
			<div class="flex flex-wrap items-center justify-between gap-2 px-5 pb-3 pt-4 max-sm:px-4">
				<h2 class="sr-only">Ranking por categoria</h2>
				<Tabs items={abasDoRanking} bind:value={() => categoria, escolherCategoria} />
				<p class="text-xs text-grey">
					{data.filtrado ? 'Com os filtros' : 'Só o que o script do DMetric contou'} · clique numa linha para ver os detalhes{data.filtrado ? ' (os filtros vão junto)' : ''}
				</p>
			</div>
			<TabelaSites
				sites={sitesDoRanking}
				numeros={numerosDoRanking}
				selecionado={data.site}
				soComVisitas={data.filtrado}
				onescolher={(id) => goto(`/dtools/dmetric/site/${id}${buscaParaSite(page.url.searchParams, id)}`)}
			/>
		</Card>

		{#if baixoAcesso.length && !data.filtrado}
			<div class="mb-5"><BaixoAcesso paginas={baixoAcesso} /></div>
		{/if}

		{#if temVivo}
			<Card class="mb-5">
				<div class="mb-2 flex flex-wrap items-center justify-between gap-2">
					<div class="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
						<h2 class="text-base font-bold text-navy">{tituloSerie}</h2>
						{#if !recente}
							<p class="text-xs tabular-nums text-grey">
								{numero(visitasDoGrafico)} {visitasDoGrafico === 1 ? 'visita' : 'visitas'}
								{data.grafico.tipo === 'dias' ? `de ${data.grafico.rotulo}` : `em ${data.grafico.rotulo.replace(/^ano de /, '')}`}
							</p>
						{/if}
					</div>
					{#if data.periodo === '1h'}
						<p class="text-xs text-grey">atualiza sozinho a cada minuto</p>
					{:else if !recente}
						<!-- O gráfico por dia tem a própria escolha: mês, ano inteiro ou dias do calendário. -->
						<EscolhaPeriodo
							escolha={data.grafico}
							meses={data.meses}
							anos={data.anos}
							hoje={data.hoje}
							primeiroDia={data.primeiroDia}
							onescolher={(id) => filtrar('grafico', id)}
						/>
					{/if}
				</div>
				<LinhaDoTempo
					{serie}
					{legenda}
					textoSemDados={data.filtrado && data.primeiroGrafico ? `com filtro, a contagem começa em ${dataBr(data.primeiroGrafico).slice(0, 5)}` : null}
				/>
			</Card>

			<!-- Resultado: quantas visitas viraram contato, cada site com as metas dele. -->
			<Resultados
				conversao={data.conversao}
				metas={null}
				padrao={false}
				nomeDoSite={(id) => {
					const s = sitesPorId.get(id);
					return s ? nomeDoSite(s) : 'Site removido';
				}}
				filtrado={data.filtrado}
			/>

			<!-- Nos períodos de dias: em que dia e hora as pessoas chegam. -->
			{#if !recente && data.painel.por_hora}
				<Card class="mb-5">
					<div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
						<h2 class="text-base font-bold text-navy">Horários de pico</h2>
						<p class="text-xs text-grey">visitas por dia da semana e hora · horário de Brasília</p>
					</div>
					<HorariosPico porHora={data.painel.por_hora} />
				</Card>
			{/if}

			<div class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
				<ListaDimensao
					titulo="Páginas mais vistas"
					itens={data.painel.dimensoes.pagina} total={data.painel.totais?.pagina?.n}
					medida="visualizacoes"
					rotular={tituloDaPagina}
					detalhe={enderecoDoItem}
					link={linkPagina}
					ativo={paginaAtiva}
				/>
				<ListaDimensao titulo="De onde chegaram" itens={data.painel.dimensoes.origem} total={data.painel.totais?.origem?.n} link={linkDo('origem')} ativo={ativoEm('origem')} />
				<ListaDimensao
					titulo="Cliques"
					itens={data.painel.dimensoes.clique} total={data.painel.totais?.clique?.n}
					medida="visualizacoes"
					rotuloMedida="Cliques"
					vazio="Nenhum clique em WhatsApp, telefone ou link para fora."
					link={linkDo('clique')}
					ativo={ativoEm('clique')}
				/>
				<ListaDimensao titulo="Campanhas" itens={data.painel.dimensoes.campanha} total={data.painel.totais?.campanha?.n} vazio="Nenhum link com utm_campaign neste período." link={linkDo('campanha')} ativo={ativoEm('campanha')} />
				<ListaDimensao titulo="Aparelhos" itens={data.painel.dimensoes.dispositivo} total={data.painel.totais?.dispositivo?.n} link={linkDo('dispositivo')} ativo={ativoEm('dispositivo')} />
				<ListaDimensao titulo="Navegadores" itens={data.painel.dimensoes.navegador} total={data.painel.totais?.navegador?.n} link={linkDo('navegador')} ativo={ativoEm('navegador')} />
				<ListaDimensao titulo="Sistemas" itens={data.painel.dimensoes.sistema} total={data.painel.totais?.sistema?.n} link={linkDo('sistema')} ativo={ativoEm('sistema')} />
			</div>
		{:else if data.filtrado}
			<Card class="border-dashed py-8 text-center">
				<p class="text-sm font-medium text-navy">Nenhuma visita com estes filtros neste período.</p>
				<p class="mx-auto mt-1 max-w-md text-xs text-grey">Experimente um período maior ou tire um dos filtros.</p>
				<a href={semFiltros(page.url.searchParams)} data-sveltekit-noscroll class="mt-3 inline-block text-sm font-medium text-brand hover:underline">
					Limpar filtros
				</a>
			</Card>
		{:else}
			<Card class="border-dashed py-8 text-center">
				<p class="text-sm font-medium text-navy">O script do DMetric ainda não registrou visitas neste recorte.</p>
				<p class="mx-auto mt-1 max-w-md text-xs text-grey">
					Páginas mais vistas, origens, cidades e aparelhos aparecem aqui quando os sites estiverem com o código.
				</p>
				<button type="button" onclick={() => abrir('sites')} class="mt-3 text-sm font-medium text-brand hover:underline">
					Instalar nos sites
				</button>
			</Card>
		{/if}
		</div>
	{/if}
{/if}
