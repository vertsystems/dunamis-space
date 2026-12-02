<script lang="ts">
	// DMetric — a página de um site (um cliente): os números só dele, na ordem
	// em que se lê um relatório — quanto, quando, de onde, o quê e como.
	import { goto, invalidateAll } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { Card } from '$lib/components/ui';
	import MapaMundi from '$lib/components/dmetric/MapaMundi.svelte';
	import LugaresDoSite from '$lib/components/dmetric/LugaresDoSite.svelte';
	import LinhaDoTempo from '$lib/components/dmetric/LinhaDoTempo.svelte';
	import EscolhaPeriodo from '$lib/components/dmetric/EscolhaPeriodo.svelte';
	import HorariosPico from '$lib/components/dmetric/HorariosPico.svelte';
	import ListaDimensao from '$lib/components/dmetric/ListaDimensao.svelte';
	import AgoraNoSite from '$lib/components/dmetric/AgoraNoSite.svelte';
	import FiltrosAtivos from '$lib/components/dmetric/FiltrosAtivos.svelte';
	import Variacao from '$lib/components/dmetric/Variacao.svelte';
	import Resultados from '$lib/components/dmetric/Resultados.svelte';
	import BotoesDaPagina from '$lib/components/dmetric/BotoesDaPagina.svelte';
	import PortaisDoSite from '$lib/components/dmetric/PortaisDoSite.svelte';
	import { podeEditar } from '$lib/permissoes';
	import {
		PERIODOS,
		RECENTES,
		bandeira,
		dataBr,
		duracao,
		enderecoDaPagina,
		enderecoDoSite,
		haQuanto,
		nomeDoSite,
		nomePais,
		numero,
		serieDoPeriodo,
		serieRecente,
		type ItemDimensao
	} from '$lib/dmetric/painel';
	import { buscaCom, buscaParaTodos, comSerieAnterior, semFiltros, type Comparacao, type DimensaoFiltro } from '$lib/dmetric/recorte';
	import { ROTULO_FAIXA } from '$lib/dmetric/saude';
	import { ArrowLeft, Eye, ExternalLink, Globe, HeartPulse, MousePointerClick, Timer, Tv, Users } from '@lucide/svelte';

	let { data } = $props();

	const nome = $derived(nomeDoSite(data.site));
	const endereco = $derived(enderecoDoSite(data.site));
	const recente = $derived(!!RECENTES[data.periodo]);

	// ---- Filtros (na URL: o link abre no mesmo recorte) ---------------------------
	// O resto do endereço fica: trocar o período mantém os filtros e a comparação.
	function filtrar(chave: 'periodo' | 'grafico' | 'comparar', valor: string) {
		const padrao = (chave === 'grafico' && valor === data.hoje.slice(0, 7)) || (chave === 'comparar' && valor === 'anterior');
		goto(buscaCom(page.url.searchParams, { [chave]: padrao ? null : valor }), { keepFocus: true, noScroll: true, replaceState: true });
	}
	// De volta ao painel de todos os sites, com o mesmo recorte.
	const voltar = $derived(`/dtools/dmetric${buscaParaTodos(page.url.searchParams, data.site.id)}`);

	// Clicar num item de uma lista filtra a página toda; clicar no item do filtro ligado tira o filtro.
	const linkFiltro = (d: DimensaoFiltro, valor: string) =>
		buscaCom(page.url.searchParams, { [d]: data.filtros[d] === valor ? null : valor });
	const linkDo = (d: DimensaoFiltro) => (i: ItemDimensao) => linkFiltro(d, i.valor);
	const ativoEm = (d: DimensaoFiltro) => (i: ItemDimensao) => data.filtros[d] === i.valor;
	function rotularFiltro(d: DimensaoFiltro, v: string): string {
		if (d === 'pais') return `${bandeira(v)} ${nomePais(v)}`;
		if (d === 'pagina') return tituloDaPagina(v);
		return v;
	}
	const carregando = $derived(!!navigating.to && navigating.to.url.pathname === page.url.pathname);

	// Na última hora a página se atualiza sozinha, como o painel.
	$effect(() => {
		if (data.periodo !== '1h') return;
		const t = setInterval(() => invalidateAll(), 60_000);
		return () => clearInterval(t);
	});

	// ---- Números --------------------------------------------------------------------
	const p = $derived(data.painel);
	const tempoMedio = $derived(p.visitas ? (p.segundos ?? 0) / p.visitas : 0);
	const porVisita = $derived(p.visitas ? p.visualizacoes / p.visitas : 0);
	// O total de verdade (0088): a lista de destinos vem cortada nos 25 primeiros.
	const cliques = $derived(p.cliques ?? p.totais?.clique?.visualizacoes ?? (p.dimensoes.clique ?? []).reduce((t, c) => t + c.visualizacoes, 0));
	const cliqueMaior = $derived((p.dimensoes.clique ?? []).toSorted((a, b) => b.visualizacoes - a.visualizacoes)[0]);
	const nPaises = $derived(data.lugares.paises.length);
	const nCidades = $derived(data.lugares.cidades.length);
	const decimal = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

	const paises = $derived(new Map(data.lugares.paises.map((x) => [x.pais, x.visitas])));
	let paisesAgora = $state<string[]>([]);

	const serieAtual = $derived(
		recente
			? serieRecente(p.serie ?? [])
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

	// ---- Comparação ------------------------------------------------------------------
	const antes = $derived(data.comparativo?.numeros ?? null);
	const dicaAntes = (n: string) => `Antes: ${n} · ${data.comparativo?.descricao} (${data.comparativo?.datas})`;
	const tempoAntes = $derived(antes && antes.visitas ? antes.segundos / antes.visitas : 0);
	const eventosComparaveis = $derived(!!antes && !data.comparativo?.semEventos);
	const visitasDoGrafico = $derived(data.porDia.reduce((t, d) => t + d.visitas, 0));
	const tituloSerie = $derived(
		data.periodo === '1h' ? 'Visitas a cada 5 minutos' : data.periodo === '24h' ? 'Visitas por hora' : 'Visitas por dia'
	);

	// Páginas: o título que o script mandou; sem título, o endereço completo.
	const titulos = $derived(new Map(data.titulos.map((t) => [t.caminho, t.titulo])));
	const tituloDaPagina = (valor: string) => titulos.get(valor) || enderecoDaPagina(data.site, valor);
	const enderecoDoItem = (item: { valor: string }) => (titulos.get(item.valor) ? enderecoDaPagina(data.site, item.valor) : null);
	const nomePagina = (_site: string, caminho: string) => tituloDaPagina(caminho);

	const temVisitas = $derived(p.visualizacoes > 0);
	const COR_FAIXA = { otima: '#107d4a', melhorar: '#9a6b16', ruim: '#b42318' } as const;

	const selectCls =
		'h-9 rounded-[var(--radius)] border border-grey-200 bg-surface px-3 text-sm font-medium text-navy shadow-xs transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25 pointer-coarse:h-11';
</script>

<svelte:head>
	<title>{nome} | DMetric</title>
</svelte:head>

<!-- Cabeçalho: de quem é a página, onde está o site e o recorte -->
<a href={voltar} class="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-grey transition-colors hover:text-navy pointer-coarse:-mt-2 pointer-coarse:mb-1 pointer-coarse:min-h-11">
	<ArrowLeft size={14} /> DMetric · todos os sites
</a>

<div class="mb-5 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
	<div class="min-w-0 lg:flex-1">
		<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
			<!-- No celular o nome comprido quebra em até duas linhas; do tablet em diante, reticências. -->
			<h1 class="min-w-0 text-xl font-bold text-navy-900 max-sm:line-clamp-2 max-sm:break-words sm:truncate sm:text-2xl" title={nome}>{nome}</h1>
			{#if !data.site.ativo}
				<span class="rounded-full bg-grey-200 px-2.5 py-0.5 text-xs font-semibold text-slate">Contagem pausada</span>
			{/if}
			<AgoraNoSite inicial={data.agora} site={data.site.id} {nomePagina} bind:paises={paisesAgora} />
		</div>
		<p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate">
			{#if data.site.dominio}
				<a
					href="https://{endereco}"
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex items-center gap-1 font-medium text-brand hover:underline pointer-coarse:min-h-11"
				>
					{endereco}
					<ExternalLink size={12} />
				</a>
			{/if}
			{#if data.primeiroDia}<span>no DMetric desde {dataBr(data.primeiroDia)}</span>{/if}
			{#if data.site.ultima_visita}<span>última visita {haQuanto(data.site.ultima_visita)}</span>{/if}
		</p>
	</div>

	<div class="flex shrink-0 items-center gap-2 max-sm:w-full">
		<a
			href="/dtools/dmetric/tv?site={data.site.id}"
			aria-label="Modo TV deste site"
			title="Modo TV deste site"
			class="grid size-9 shrink-0 place-items-center rounded-[var(--radius)] border border-grey-200 bg-surface text-navy shadow-xs transition-colors hover:border-grey pointer-coarse:size-11"
		>
			<Tv size={16} />
		</a>
		<select aria-label="Período" class="{selectCls} max-sm:min-w-0 max-sm:flex-1" value={data.periodo} onchange={(e) => filtrar('periodo', e.currentTarget.value)}>
			{#each PERIODOS as x (x.id)}<option value={x.id}>{x.rotulo}</option>{/each}
		</select>
	</div>
</div>

<!-- O recorte: os filtros ligados e com o que comparar (presa no topo, com filtro). -->
<FiltrosAtivos
	filtros={data.filtros}
	rotular={rotularFiltro}
	comparacao={data.comparacao}
	podeComparar={data.periodo !== 'tudo'}
	oncomparar={(c: Comparacao) => filtrar('comparar', c)}
	nota={data.nota}
/>

<div class="transition-opacity duration-150 {carregando ? 'opacity-60' : ''}" aria-busy={carregando}>
<!-- Os números do período -->
<div class="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
	{#each [
		{ rotulo: 'Visitas', valor: numero(p.visitas), nota: recente ? 'pessoas diferentes no período' : 'cada pessoa conta uma vez por dia', icon: Users,
			atual: p.visitas, antes: antes?.visitas ?? null, dica: antes ? dicaAntes(`${numero(antes.visitas)} visitas`) : '' },
		{ rotulo: 'Páginas vistas', valor: numero(p.visualizacoes), nota: porVisita ? `${decimal(porVisita)} por visita` : 'nenhuma ainda', icon: Eye,
			atual: p.visualizacoes, antes: antes?.visualizacoes ?? null, dica: antes ? dicaAntes(`${numero(antes.visualizacoes)} páginas vistas`) : '' },
		{ rotulo: 'Tempo médio', valor: tempoMedio ? duracao(tempoMedio) : '—', nota: 'na tela, por visita', icon: Timer,
			atual: tempoMedio, antes: eventosComparaveis && tempoAntes ? tempoAntes : null, dica: dicaAntes(`${duracao(tempoAntes)} por visita`) },
		{ rotulo: 'Cliques', valor: numero(cliques), nota: cliqueMaior ? `mais em ${cliqueMaior.valor}` : 'em WhatsApp, links e botões', icon: MousePointerClick,
			atual: cliques, antes: eventosComparaveis ? (antes?.cliques ?? null) : null, dica: antes ? dicaAntes(`${numero(antes.cliques)} cliques`) : '' },
		{ rotulo: 'Lugares', valor: `${numero(nPaises)} ${nPaises === 1 ? 'país' : 'países'}`, nota: `${numero(nCidades)} ${nCidades === 1 ? 'cidade' : 'cidades'}`, icon: Globe,
			atual: 0, antes: null, dica: '' }
	] as t (t.rotulo)}
		{@const Ico = t.icon}
		<Card padding="sm">
			<p class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-grey"><Ico size={13} />{t.rotulo}</p>
			<div class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
				<p class="truncate text-2xl font-bold tabular-nums text-navy-900">{t.valor}</p>
				{#if t.antes !== null}<Variacao atual={t.atual} anterior={t.antes} dica={t.dica} />{/if}
			</div>
			<p class="mt-0.5 truncate text-xs text-grey" title={t.nota}>{t.nota}</p>
		</Card>
	{/each}
	<Card padding="sm">
		<p class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-grey"><HeartPulse size={13} />Saúde</p>
		{#if data.saude?.nota != null && data.saude.faixa}
			<p class="mt-1.5 text-2xl font-bold tabular-nums text-navy-900">
				{data.saude.nota}<span class="text-sm font-semibold text-grey">/100</span>
			</p>
			<p class="mt-0.5 truncate text-xs font-semibold" style="color: {COR_FAIXA[data.saude.faixa]}">{ROTULO_FAIXA[data.saude.faixa]}</p>
		{:else}
			<p class="mt-1.5 text-2xl font-bold text-navy-900">—</p>
			<p class="mt-0.5 truncate text-xs text-grey">sem medidas ainda</p>
		{/if}
	</Card>
</div>

{#if !temVisitas && !data.porDia.length}
	<Card class="border-dashed py-10 text-center">
		{#if data.filtrado}
			<p class="text-sm font-medium text-navy">Nenhuma visita com estes filtros neste período.</p>
			<p class="mx-auto mt-1 max-w-md text-xs text-grey">Experimente um período maior ou tire um dos filtros.</p>
			<a href={semFiltros(page.url.searchParams)} data-sveltekit-noscroll class="mt-3 inline-block text-sm font-medium text-brand hover:underline">
				Limpar filtros
			</a>
		{:else}
			<p class="text-sm font-medium text-navy">Este site ainda não teve visitas neste período.</p>
			<p class="mx-auto mt-1 max-w-md text-xs text-grey">Escolha um período maior no canto de cima, ou confira se o código do DMetric está no site.</p>
		{/if}
	</Card>
{:else}
	<!-- Quando: a linha do tempo, com o próprio mês ou calendário -->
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

	<!-- Resultado: quantas visitas viraram contato (WhatsApp, Mapa…) -->
	<Resultados
		conversao={data.conversao}
		metas={data.metas}
		padrao={data.metasPadrao}
		opcoes={data.opcoesMetas}
		podeEditar={podeEditar(data.permissoes, 'dmetric')}
		filtrado={data.filtrado}
	/>

	<!-- Página do PageLinks: o que cada botão rende -->
	{#if data.botoes}
		<BotoesDaPagina dados={data.botoes} visualizacoes={p.visualizacoes} filtrado={data.filtrado} />
	{/if}

	<!-- De onde: o mapa e, ao lado, cada país com as suas cidades -->
	<div class="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-5">
		<Card class="lg:col-span-3">
			<h2 class="mb-3 text-base font-bold text-navy">De onde vêm as visitas</h2>
			<MapaMundi
				valores={paises}
				pulsando={paisesAgora}
				onescolher={(iso) => goto(linkFiltro('pais', iso), { noScroll: true, keepFocus: true })}
			/>
		</Card>
		<Card class="flex flex-col lg:col-span-2">
			<h2 class="mb-3 flex items-baseline justify-between text-base font-bold text-navy">
				Países e cidades
				<span class="text-xs font-medium text-grey">{numero(nPaises)} · {numero(nCidades)}</span>
			</h2>
			<LugaresDoSite
				lugares={data.lugares}
				link={linkFiltro}
				pais={data.filtros.pais ?? null}
				cidade={data.filtros.cidade ?? null}
			/>
		</Card>
	</div>

	{#if !recente && p.por_hora}
		<Card class="mb-5">
			<div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
				<h2 class="text-base font-bold text-navy">Horários de pico</h2>
				<p class="text-xs text-grey">visitas por dia da semana e hora · horário de Brasília</p>
			</div>
			<HorariosPico porHora={p.por_hora} />
		</Card>
	{/if}

	<!-- O quê e como: páginas, origens, cliques e aparelhos -->
	<div class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
		<ListaDimensao
			titulo="Páginas mais vistas"
			itens={p.dimensoes.pagina} total={p.totais?.pagina?.n}
			medida="visualizacoes"
			rotular={tituloDaPagina}
			detalhe={enderecoDoItem}
			link={linkDo('pagina')}
			ativo={ativoEm('pagina')}
		/>
		<ListaDimensao titulo="De onde chegaram" itens={p.dimensoes.origem} total={p.totais?.origem?.n} link={linkDo('origem')} ativo={ativoEm('origem')} />
		<ListaDimensao
			titulo="Cliques"
			itens={p.dimensoes.clique} total={p.totais?.clique?.n}
			medida="visualizacoes"
			rotuloMedida="Cliques"
			vazio="Nenhum clique em WhatsApp, telefone ou link para fora."
			link={linkDo('clique')}
			ativo={ativoEm('clique')}
		/>
		<ListaDimensao titulo="Campanhas" itens={p.dimensoes.campanha} total={p.totais?.campanha?.n} vazio="Nenhum link com utm_campaign neste período." link={linkDo('campanha')} ativo={ativoEm('campanha')} />
		<ListaDimensao titulo="Aparelhos" itens={p.dimensoes.dispositivo} total={p.totais?.dispositivo?.n} link={linkDo('dispositivo')} ativo={ativoEm('dispositivo')} />
		<ListaDimensao titulo="Navegadores" itens={p.dimensoes.navegador} total={p.totais?.navegador?.n} link={linkDo('navegador')} ativo={ativoEm('navegador')} />
		<ListaDimensao titulo="Sistemas" itens={p.dimensoes.sistema} total={p.totais?.sistema?.n} link={linkDo('sistema')} ativo={ativoEm('sistema')} />
	</div>
{/if}
</div>

<!-- O link do cliente: fora do esmaecido (não depende do recorte). -->
<div class="mt-5">
	<PortaisDoSite portais={data.portais} podeEditar={podeEditar(data.permissoes, 'dmetric')} origem={data.origem} />
</div>
