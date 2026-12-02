<script lang="ts">
	// Calendário editorial: mês, semana e lista, com arrastar-e-soltar entre dias.
	// O desenho de cada post está em calendario/PostCard, e as duas janelas
	// (agenda do dia e mover/copiar) são componentes — aqui fica a grade e o
	// estado que elas compartilham.
	//
	// Celular e tablet (abaixo de lg): a grade de 7 colunas com cards não cabe
	// (a 390px cada dia tinha 38px e o texto virava "Prog"). Lá o mês vira uma
	// grade pequena, com bolinhas na cor do status, e a lista de posts do dia
	// tocado fica embaixo (no tablet, ao lado); a semana vira uma coluna de dias.
	// A partir de lg (computador, mouse) segue a grade de sempre.
	import { goto, invalidateAll } from '$app/navigation';
	import { Card, Button, Select, Modal, EmptyState } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
	import ConteudoForm from '$lib/components/ConteudoForm.svelte';
	import PostCard from '$lib/components/calendario/PostCard.svelte';
	import AgendaDia from '$lib/components/calendario/AgendaDia.svelte';
	import MoverOuCopiar from '$lib/components/calendario/MoverOuCopiar.svelte';
	import {
		SEMANA,
		MESES,
		addDias,
		chaveDia,
		celulasMes,
		colunaSemana,
		diaLongo,
		diaInicialDaAgenda,
		inicioDaSemana,
		parseChave
	} from '$lib/calendario';
	import { conteudoTipoLabel, conteudoStatusLabel, conteudoStatusPonto } from '$lib/conteudo';
	import { chamarAction } from '$lib/acoesRemotas';
	import { toast } from '$lib/toast.svelte';

	let {
		data,
		form = null,
		clienteFixo = '',
		basePath = '/calendario',
		mostrarCabecalho = true
	}: {
		data: Record<string, any>;
		form?: { values?: Record<string, any>; error?: string } | null;
		clienteFixo?: string;
		basePath?: string;
		mostrarCabecalho?: boolean;
	} = $props();

	// As actions (mover/copiar/excluir/definirStatus) vivem sempre na rota /calendario.
	const ACTION = '/calendario';
	const res = $derived(form as { values?: Record<string, any>; error?: string } | null);

	// --- Novo post a partir de um dia do calendário ---
	let novoConteudo = $state<Record<string, any> | null>(null);
	function abrirNovo(key: string) {
		const [a, m, d] = key.split('-').map(Number);
		const dt = new Date(a, m - 1, d, 9, 0, 0);
		novoConteudo = {
			data_publicacao: dt.toISOString(),
			cliente_id: data.clienteFiltro || clienteFixo || ''
		};
	}
	function aposCriar() {
		novoConteudo = null;
		toast.success('Conteúdo criado');
		invalidateAll();
	}

	// --- Editar post direto pelo card do calendário ---
	let editando = $state<Record<string, any> | null>(null);
	function aposEditar() {
		editando = null;
		toast.success('Conteúdo salvo');
		invalidateAll();
	}

	async function excluir(c: Record<string, any> | null, e?: Event) {
		e?.stopPropagation();
		if (!c || processando) return;
		processando = true;
		// Sem o finally, uma queda de rede deixava `processando` travado em true e o
		// calendário parava de aceitar qualquer ação até recarregar a página.
		try {
			const ok = await chamarAction(
				`${ACTION}?/excluir`,
				{ id: c.id },
				{ ok: 'Conteúdo excluído', erro: 'Falha ao excluir' }
			);
			if (ok && editando?.id === c.id) editando = null;
		} finally {
			processando = false;
		}
	}

	// --- Arrastar-e-soltar: mover/copiar post entre dias ---
	let arrastando = $state<Record<string, any> | null>(null);
	let sobreDia = $state<string | null>(null);
	let moverCopiar = $state<{ c: Record<string, any>; novaData: string; novaISO: string } | null>(null);
	let processando = $state(false);

	function soltarEm(novaData: string) {
		const c = arrastando;
		arrastando = null;
		sobreDia = null;
		if (!c || c.dia === novaData) return;
		const [hh, mm] = String(c.hora ?? '09:00').split(':').map(Number);
		const [y, mo, d] = novaData.split('-').map(Number);
		const nova = new Date(y, mo - 1, d, hh || 0, mm || 0, 0, 0);
		moverCopiar = { c, novaData, novaISO: nova.toISOString() };
	}

	async function executar(acao: 'mover' | 'copiar') {
		const alvo = moverCopiar;
		if (!alvo || processando) return;
		processando = true;
		try {
			await chamarAction(
				`${ACTION}?/${acao}`,
				{ id: alvo.c.id, data_publicacao: alvo.novaISO },
				{ ok: acao === 'mover' ? 'Post movido' : 'Post copiado', erro: 'Falha na operação' }
			);
		} finally {
			processando = false;
			moverCopiar = null;
		}
	}

	// Ação rápida: mudar o status pelo card (bolinhas ao lado do status).
	async function definirStatusRapido(c: Record<string, any>, status: string, e?: Event) {
		e?.stopPropagation();
		if (c.status === status) return;
		await chamarAction(
			`${ACTION}?/definirStatus`,
			{ id: c.id, status },
			{ ok: `Status: ${conteudoStatusLabel(status)}`, erro: 'Falha ao alterar status' }
		);
	}

	// --- Agenda do dia (clique no quadrado) ---
	let diaAberto = $state<string | null>(null);
	function editarDoDia(c: Record<string, any>) {
		diaAberto = null;
		editando = c;
	}
	function novoNoDia() {
		const k = diaAberto;
		diaAberto = null;
		if (k) abrirNovo(k);
	}

	// As três visões do Calendário Editorial, todas sobre o mesmo período.
	const VIEWS = [
		{ key: 'mes', label: 'Mês', icon: 'calendar' },
		{ key: 'semana', label: 'Semana', icon: 'calendar' },
		{ key: 'lista', label: 'Conteúdos', icon: 'clipboard' }
	] as const;

	const MAX_CELULA = 3;

	const conteudosPorDia = $derived.by(() => {
		const m = new Map<string, Record<string, any>[]>();
		for (const c of data.conteudos) {
			const arr = m.get(c.dia) ?? [];
			arr.push(c);
			m.set(c.dia, arr);
		}
		return m;
	});
	const doDia = (key: string) => conteudosPorDia.get(key) ?? [];

	const hojeKey = $derived(data.hojeKey);
	const semCliente = $derived(!data.clienteFiltro);
	const celulasDoMes = $derived(celulasMes(data.ano, data.mes));
	const diasDaSemana = $derived.by(() => {
		if (!data.semanaInicio) return [] as Date[];
		const [a, m, d] = data.semanaInicio.split('-').map(Number);
		return Array.from({ length: 7 }, (_, i) => new Date(a, m - 1, d + i));
	});
	const mesAtual = $derived(`${data.ano}-${String(data.mes + 1).padStart(2, '0')}`);
	const diasComAcoes = $derived.by(() =>
		[...conteudosPorDia.keys()].filter((k) => k.startsWith(mesAtual + '-')).sort()
	);

	// --- Agenda do mês no celular/tablet: o dia tocado na grade pequena ---
	// Dia escolhido fora da grade do mês exibido (trocou de mês) cai no dia
	// inicial: hoje, o primeiro dia com post ou o dia 1.
	let diaEscolhido = $state<string | null>(null);
	const diaAgenda = $derived(
		diaEscolhido && celulasDoMes.some((d) => chaveDia(d) === diaEscolhido)
			? diaEscolhido
			: diaInicialDaAgenda(data.ano, data.mes, hojeKey, conteudosPorDia.keys())
	);
	const postsDaAgenda = $derived(doDia(diaAgenda));
	const qtdPosts = (n: number) => `${n} ${n === 1 ? 'post' : 'posts'}`;

	// --- URLs / navegação ---
	function href(o: { view?: string; mes?: string; semana?: string; cliente?: string | undefined }) {
		const p = new URLSearchParams();
		p.set('view', o.view ?? data.view);
		if (o.mes) p.set('mes', o.mes);
		if (o.semana) p.set('semana', o.semana);
		if (!clienteFixo) {
			const cli = 'cliente' in o ? o.cliente : data.clienteFiltro;
			if (cli) p.set('cliente', cli);
		}
		return basePath + '?' + p.toString();
	}
	// Ao trocar para a aba Semana: a semana (segunda→domingo) de hoje, ou a da
	// primeira semana do mês que está sendo visto.
	const semanaSwitch = $derived.by(() => {
		if (data.view === 'semana') return data.semanaInicio;
		const base = hojeKey.startsWith(mesAtual + '-')
			? parseChave(hojeKey)
			: new Date(data.ano, data.mes, 1);
		return chaveDia(inicioDaSemana(base));
	});
	const navPrev = $derived(
		data.view === 'semana' ? href({ semana: addDias(data.semanaInicio, -7) }) : href({ mes: data.prev })
	);
	const navNext = $derived(
		data.view === 'semana' ? href({ semana: addDias(data.semanaInicio, 7) }) : href({ mes: data.next })
	);
	const navHoje = $derived(href({}));

	// Trocar de período volta a agenda do celular para o dia inicial do mês novo
	// (e o "Hoje" para hoje, mesmo sem sair do mês).
	function irPara(destino: string) {
		diaEscolhido = null;
		goto(destino);
	}

	function trocarCliente(e: Event) {
		const v = (e.currentTarget as HTMLSelectElement).value;
		goto(
			href({
				cliente: v || undefined,
				mes: data.view !== 'semana' ? mesAtual : undefined,
				semana: data.view === 'semana' ? data.semanaInicio : undefined
			})
		);
	}

	const periodoLabel = $derived.by(() => {
		if (data.view === 'semana' && diasDaSemana.length) {
			const f = (dt: Date, ano = false) =>
				dt.toLocaleDateString('pt-BR', {
					day: '2-digit',
					month: 'short',
					...(ano ? { year: 'numeric' } : {})
				});
			return `${f(diasDaSemana[0])} – ${f(diasDaSemana[6], true)}`;
		}
		return `${MESES[data.mes]} ${data.ano}`;
	});

	/** Handlers de solta, iguais nas visões mês e semana. */
	function dropProps(key: string) {
		return {
			ondragover: (e: DragEvent) => {
				if (!arrastando) return;
				e.preventDefault();
				sobreDia = key;
			},
			ondragleave: () => {
				if (sobreDia === key) sobreDia = null;
			},
			ondrop: (e: DragEvent) => {
				e.preventDefault();
				soltarEm(key);
			}
		};
	}
</script>

<!-- Um post, com as ações que valem em qualquer visão. -->
{#snippet post(c: Record<string, any>)}
	<PostCard
		conteudo={c}
		mostrarCliente={semCliente}
		onAbrir={() => (editando = c)}
		onExcluir={(e) => excluir(c, e)}
		onStatus={(status, e) => definirStatusRapido(c, status, e)}
		onDragStart={(e) => {
			arrastando = c;
			e.dataTransfer?.setData('text/plain', c.id);
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove';
		}}
		onDragEnd={() => {
			arrastando = null;
			sobreDia = null;
		}}
	/>
{/snippet}

<!-- Os posts do dia; `cap` limita quantos cabem na célula do mês. -->
{#snippet pills(key: string, cap: number)}
	{@const itens = doDia(key)}
	{@const limite = cap && itens.length > cap ? cap - 1 : itens.length}
	{#each itens.slice(0, limite) as c (c.id)}
		{@render post(c)}
	{/each}
	{#if cap && itens.length > cap}
		<button
			type="button"
			onclick={(e) => {
				e.stopPropagation();
				diaAberto = key;
			}}
			class="mt-auto text-left text-xs font-medium text-grey hover:text-navy"
			>+{itens.length - limite} mais</button
		>
	{/if}
{/snippet}

<!-- O "+" redondo de criar post no dia. Com mouse o ::after leva o alvo a 36px;
     no toque o botão tem 44px e a margem negativa não deixa ele crescer a linha. -->
{#snippet botaoMais(key: string)}
	<button
		type="button"
		onclick={(e) => {
			e.stopPropagation();
			abrirNovo(key);
		}}
		title="Adicionar post"
		aria-label={`Adicionar post em ${diaLongo(key)}`}
		class="group/mais pointer-events-auto relative grid shrink-0 place-items-center after:absolute after:-inset-2 after:content-[''] pointer-coarse:-m-3 pointer-coarse:size-11 pointer-coarse:after:hidden"
	>
		<span
			class="grid size-5 place-items-center rounded-full bg-brand text-white shadow-sm transition-opacity group-hover/mais:opacity-90 pointer-coarse:size-6"
			><Icon name="plus" size={13} /></span
		>
	</button>
{/snippet}

{#if mostrarCabecalho}
	<div class="mb-4">
		<h1 class="text-base font-semibold text-navy">Calendário</h1>
		<p class="text-sm text-grey">Conteúdos do período.</p>
	</div>
{/if}

{#if data.loadError}
	<div class="mb-4 rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">
		Erro ao carregar: {data.loadError}
	</div>
{/if}

<div class="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
	<nav
		aria-label="Visões do calendário"
		class="max-w-full shrink-0 self-start overflow-x-auto rounded-full [scrollbar-width:none]"
	>
		<div class="inline-flex rounded-full bg-bg p-0.5">
			{#each VIEWS as v (v.key)}
				<a
					href={href({
						view: v.key,
						mes: v.key !== 'semana' ? mesAtual : undefined,
						semana: v.key === 'semana' ? semanaSwitch : undefined
					})}
					aria-current={data.view === v.key ? 'page' : undefined}
					class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium no-underline transition-colors pointer-coarse:min-h-10 {data.view ===
					v.key
						? 'bg-surface text-navy shadow-sm'
						: 'text-grey hover:text-navy'}"
				>
					<Icon name={v.icon} size={15} />{v.label}
				</a>
			{/each}
		</div>
	</nav>

	{#if !clienteFixo}
		<Select
			value={data.clienteFiltro}
			onchange={trocarCliente}
			aria-label="Filtrar por cliente"
			wrapperClass="w-full sm:w-60"
		>
			<option value="">Todos os clientes</option>
			{#each data.clientes as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
		</Select>
	{/if}
</div>

<!-- first-letter e não capitalize: "30 de nov. – 06 de dez. de 2026", sem
     virar "De Nov. De". -->
<div class="mb-4 flex items-center justify-between gap-2">
	<h2 class="min-w-0 text-sm font-semibold text-navy first-letter:uppercase">{periodoLabel}</h2>
	<div class="flex shrink-0 gap-1">
		<Button size="sm" variant="secondary" onclick={() => irPara(navPrev)} aria-label="Período anterior">‹</Button>
		<Button size="sm" variant="secondary" onclick={() => irPara(navHoje)}>Hoje</Button>
		<Button size="sm" variant="secondary" onclick={() => irPara(navNext)} aria-label="Próximo período">›</Button>
	</div>
</div>

{#if data.view === 'mes'}
	<!-- Computador (lg+): a grade do mês com os cards. Até xl o cartão e as
	     células respiram menos, para sobrar largura ao card (1024px). -->
	<Card padding="sm" class="max-lg:hidden xl:p-5">
		<div class="mb-1.5 grid grid-cols-7 gap-1 xl:gap-1.5">
			{#each SEMANA as dia (dia)}
				<div class="text-center text-xs font-semibold uppercase tracking-wide text-grey">{dia}</div>
			{/each}
		</div>
		<div class="grid grid-cols-7 gap-1 xl:gap-1.5">
			{#each celulasDoMes as d (chaveDia(d))}
				{@const key = chaveDia(d)}
				{@const foraDoMes = d.getMonth() !== data.mes}
				<!-- Container NEUTRO: o botão "Ver agenda" cobre a célula por baixo do
				     conteúdo (isolate + -z-10) e os botões de ação (＋, pílulas) são IRMÃOS
				     dele, não filhos — sem interativo aninhado e navegável por teclado. -->
				<div
					role="group"
					aria-label={`Dia ${key}`}
					{...dropProps(key)}
					class="relative isolate flex min-h-40 min-w-0 cursor-pointer flex-col gap-1 overflow-hidden rounded-[var(--radius-sm)] border p-1 text-left transition-colors hover:border-brand/50 xl:p-1.5 {foraDoMes
						? 'border-grey-200/60 bg-bg'
						: 'border-grey-200 bg-surface'} {key === hojeKey ? 'ring-1 ring-brand' : ''} {arrastando &&
					sobreDia === key
						? 'border-brand ring-2 ring-brand/40'
						: ''}"
				>
					<button
						type="button"
						aria-label={`Ver agenda de ${diaLongo(key)}`}
						onclick={() => (diaAberto = key)}
						class="absolute inset-0 -z-10 cursor-pointer rounded-[var(--radius-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60"
					></button>
					<!-- pointer-events-none: o clique no número do dia atravessa e cai no
					     botão de fundo, mantendo o comportamento de "clicar em qualquer
					     lugar abre o dia". -->
					<div class="pointer-events-none flex items-center justify-between leading-none">
						<span class="text-xs font-semibold {foraDoMes ? 'text-grey-200' : 'text-slate'}">
							{d.getDate()}
						</span>
						{#if !foraDoMes}
							{@render botaoMais(key)}
						{/if}
					</div>
					{@render pills(key, MAX_CELULA)}
				</div>
			{/each}
		</div>
	</Card>

	<!-- Celular e tablet: grade pequena do mês (cada dia um botão de 48px, com
	     até três bolinhas na cor do status) e, embaixo ou ao lado, os posts do
	     dia tocado. Soltar um card arrastado num dia da grade também move/copia. -->
	<div class="md:grid md:grid-cols-[22rem_minmax(0,1fr)] md:items-start md:gap-4 lg:hidden">
		<Card padding="sm">
			<div class="mb-1 grid grid-cols-7">
				{#each SEMANA as dia (dia)}
					<div class="text-center text-xs font-semibold uppercase tracking-wide text-grey">{dia}</div>
				{/each}
			</div>
			<div class="grid grid-cols-7">
				{#each celulasDoMes as d (chaveDia(d))}
					{@const key = chaveDia(d)}
					{@const itens = doDia(key)}
					{@const foraDoMes = d.getMonth() !== data.mes}
					{@const escolhido = key === diaAgenda}
					<button
						type="button"
						onclick={() => (diaEscolhido = key)}
						aria-pressed={escolhido}
						aria-label={`${diaLongo(key)}, ${itens.length ? qtdPosts(itens.length) : 'sem posts'}`}
						{...dropProps(key)}
						class="flex h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-[var(--radius)] transition-colors hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand/60 {arrastando &&
						sobreDia === key
							? 'bg-brand/10 ring-2 ring-inset ring-brand/40'
							: ''}"
					>
						<span
							class="grid size-7 place-items-center rounded-full text-sm tabular-nums {escolhido
								? 'bg-brand font-semibold text-white'
								: key === hojeKey
									? 'font-semibold text-brand ring-1 ring-brand'
									: foraDoMes
										? 'text-grey'
										: 'text-navy'}">{d.getDate()}</span
						>
						<span class="flex h-1.5 items-center gap-0.5" aria-hidden="true">
							{#each itens.slice(0, 3) as c (c.id)}
								<span class="size-1.5 rounded-full {conteudoStatusPonto(c.status)}"></span>
							{/each}
						</span>
					</button>
				{/each}
			</div>
		</Card>

		<section class="mt-4 min-w-0 md:mt-0" aria-label="Posts do dia">
			<div class="mb-2 flex items-center justify-between gap-3">
				<h3 class="min-w-0 text-sm font-semibold text-navy">
					<span class="inline-block first-letter:uppercase">{diaLongo(diaAgenda)}</span>
					{#if diaAgenda === hojeKey}
						<span class="ml-1 inline-flex rounded-full bg-brand/10 px-2 py-0.5 align-middle text-xs font-medium text-brand"
							>hoje</span
						>
					{/if}
				</h3>
				<Button size="sm" class="shrink-0" onclick={() => abrirNovo(diaAgenda)}>
					<Icon name="plus" size={15} /> Novo post
				</Button>
			</div>
			{#if postsDaAgenda.length}
				<div class="flex flex-col gap-2">
					{#each postsDaAgenda as c (c.id)}
						{@render post(c)}
					{/each}
				</div>
			{:else}
				<p
					class="rounded-[var(--radius)] border border-dashed border-grey-200 px-4 py-6 text-center text-sm text-grey"
				>
					Nada programado neste dia.
				</p>
			{/if}
		</section>
	</div>
{:else if data.view === 'semana'}
	<!-- lg+: as sete colunas lado a lado. Abaixo de lg: um dia embaixo do outro,
	     com o nome do dia por extenso; no tablet os posts do dia em duas colunas. -->
	<Card padding="sm" class="xl:p-5">
		<div class="grid grid-cols-1 gap-2 lg:grid-cols-7 lg:gap-1 xl:gap-2">
			{#each diasDaSemana as d (chaveDia(d))}
				{@const key = chaveDia(d)}
				{@const vazio = doDia(key).length === 0}
				<div
					role="group"
					aria-label={`Dia ${key}`}
					{...dropProps(key)}
					class="flex min-w-0 flex-col gap-1 rounded-[var(--radius-sm)] border bg-surface p-2 lg:min-h-40 lg:p-1.5 xl:p-2 {arrastando &&
					sobreDia === key
						? 'border-brand ring-2 ring-brand/40'
						: key === hojeKey
							? 'border-brand ring-1 ring-brand'
							: 'border-grey-200'}"
				>
					<div class="mb-1 flex items-center justify-between gap-2 border-b border-grey-200/60 pb-1">
						<span class="text-xs font-semibold uppercase tracking-wide text-grey max-lg:hidden">
							{SEMANA[colunaSemana(d)]}
						</span>
						<span
							class="min-w-0 truncate text-sm font-semibold first-letter:uppercase lg:hidden {key ===
							hojeKey
								? 'text-brand'
								: 'text-navy'}">{diaLongo(key)}{key === hojeKey ? ' · hoje' : ''}</span
						>
						<span class="flex shrink-0 items-center gap-1.5">
							{@render botaoMais(key)}
							<span class="text-sm font-bold max-lg:hidden {key === hojeKey ? 'text-brand' : 'text-navy'}">
								{d.getDate()}
							</span>
						</span>
					</div>
					<div class="flex flex-col gap-1 max-lg:gap-2 md:max-lg:grid md:max-lg:grid-cols-2">
						{@render pills(key, 0)}
					</div>
					{#if vazio}
						<p class="text-xs text-grey lg:hidden">Nada programado.</p>
					{/if}
				</div>
			{/each}
		</div>
	</Card>
{:else}
	<Card>
		{#if diasComAcoes.length === 0}
			<EmptyState
				icon="calendar"
				title="Nenhuma publicação neste mês"
				description="Os posts com data neste mês aparecem aqui, dia a dia."
			/>
		{:else}
			<div class="flex flex-col divide-y divide-grey-200/60">
				{#each diasComAcoes as key (key)}
					<div class="py-3 first:pt-0 last:pb-0">
						<div
							class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-grey first-letter:uppercase"
						>
							{diaLongo(key)}{key === hojeKey ? ' · hoje' : ''}
						</div>
						<div class="flex flex-col gap-1">
							{#each doDia(key) as c (c.id)}
								<!-- A linha é um botão de verdade (abre o post, também pelo
								     teclado) e a lixeira é irmã dele, não filha. No celular o
								     cliente desce para baixo do título, e a lixeira some no toque
								     (o excluir fica dentro do post aberto). -->
								<div class="flex items-center gap-1 rounded-[var(--radius)] transition-colors hover:bg-bg">
									<button
										type="button"
										onclick={() => editarDoDia(c)}
										class="flex min-w-0 flex-1 items-center gap-2 rounded-[var(--radius)] px-2 py-1 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 pointer-coarse:min-h-11 pointer-coarse:py-1.5"
									>
										<span
											class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-brand/10 text-brand"
										><Icon name="edit" size={13} /></span>
										<span class="w-10 shrink-0 tabular-nums text-xs text-grey">{c.hora}</span>
										<span class="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-2">
											<span class="truncate text-navy sm:flex-1">
												{c.titulo ?? conteudoTipoLabel(c.tipo)}
											</span>
											{#if semCliente && c.cliente_nome}
												<span class="truncate text-xs text-slate sm:max-w-[45%] sm:shrink-0">
													{c.cliente_nome}
												</span>
											{/if}
										</span>
									</button>
									<button
										type="button"
										onclick={(e) => excluir(c, e)}
										class="grid size-7 shrink-0 place-items-center rounded-[var(--radius)] text-grey/70 transition-colors hover:text-brand-danger pointer-coarse:hidden"
										title="Excluir conteúdo"
										aria-label="Excluir conteúdo"
									>
										<Icon name="trash" size={14} />
									</button>
								</div>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</Card>
{/if}

<Modal open={!!novoConteudo} title="Novo conteúdo" size="lg" onClose={() => (novoConteudo = null)}>
	{#if novoConteudo}
		<ConteudoForm
			action="/conteudo/novo"
			submitLabel="Criar conteúdo"
			clientes={data.clientes}
			colaboradores={data.colaboradores}
			campanhas={data.campanhasNomes ?? []}
			conteudo={res?.values ?? novoConteudo}
			error={res?.error ?? null}
			onCancel={() => (novoConteudo = null)}
			onDone={aposCriar}
		/>
	{/if}
</Modal>

<Modal open={!!editando} title="Editar conteúdo" size="lg" onClose={() => (editando = null)}>
	{#if editando}
		<ConteudoForm
			action={`/conteudo/${editando.id}?/update`}
			submitLabel="Salvar alterações"
			clientes={data.clientes}
			colaboradores={data.colaboradores}
			campanhas={data.campanhasNomes ?? []}
			conteudo={res?.values ?? editando}
			error={res?.error ?? null}
			onCancel={() => (editando = null)}
			onDone={aposEditar}
			onDelete={() => excluir(editando)}
		/>
	{/if}
</Modal>

<AgendaDia
	bind:dia={diaAberto}
	conteudos={diaAberto ? doDia(diaAberto) : []}
	mostrarCliente={semCliente}
	onEditar={editarDoDia}
	onNovo={novoNoDia}
/>

<MoverOuCopiar
	alvo={moverCopiar}
	{processando}
	onEscolher={executar}
	onCancelar={() => (moverCopiar = null)}
/>

<div class="mt-4 flex flex-wrap items-center gap-4 text-xs text-grey">
	<span class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-brand"></span> Conteúdo</span>
</div>
