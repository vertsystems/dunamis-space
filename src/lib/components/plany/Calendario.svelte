<script lang="ts">
	// Calendário do Plany (roteiro, tela 1): mês e semana, filtro por cliente. Cada post é um
	// cartão pequeno: miniatura com o ícone do tipo, horário, @conta e a cor do status.
	// Dia vazio abre "Criar post" com a data; post abre a edição. Arrastar um post agendado
	// para outro dia remarca, mantendo o horário.
	import { goto } from '$app/navigation';
	import { ChevronLeft, ChevronRight, CalendarDays, CalendarRange, Plus } from '@lucide/svelte';
	import { EmptyState } from '$lib/components/ui';
	import { plany } from '$lib/plany/estado.svelte';
	import {
		STATUS_POST,
		deBrasilia,
		diaEmBrasilia,
		diasDaSemana,
		horaEmBrasilia,
		nomeDoMes,
		problemaDoHorario,
		semanasDoMes,
		somarDias,
		TIPO
	} from '$lib/plany/regras';
	import type { Post } from '$lib/plany/tipos';
	import { toast } from '$lib/toast.svelte';
	import Miniatura from './Miniatura.svelte';

	let { base = '/dtools/plany' }: { base?: string } = $props();

	const DOW = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
	const hoje = diaEmBrasilia(new Date());

	let modo = $state<'mes' | 'semana'>('mes');
	let foco = $state(hoje);
	let cliente = $state('');
	let arrastando = $state<string | null>(null);
	let alvo = $state<string | null>(null);

	const visiveis = $derived(
		plany.posts
			.filter((p) => p.agendado_para && (!cliente || p.cliente_id === cliente))
			.sort((a, b) => a.agendado_para!.localeCompare(b.agendado_para!))
	);
	const porDia = $derived.by(() => {
		const m = new Map<string, Post[]>();
		for (const p of visiveis) {
			const d = diaEmBrasilia(p.agendado_para!);
			m.set(d, [...(m.get(d) ?? []), p]);
		}
		return m;
	});

	const semanas = $derived(modo === 'mes' ? semanasDoMes(foco) : [diasDaSemana(foco)]);
	const titulo = $derived.by(() => {
		if (modo === 'mes') return nomeDoMes(foco);
		const s = diasDaSemana(foco);
		const f = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
		return `${f(s[0])} a ${f(s[6])}`;
	});
	// Agenda do celular (a grade de 7 colunas não cabe): no mês, só os dias com post; na
	// semana, os sete dias, para dar para criar post num dia vazio.
	const diasDaAgenda = $derived(
		modo === 'semana'
			? diasDaSemana(foco)
			: semanas.flat().filter((d) => d.slice(0, 7) === foco.slice(0, 7) && porDia.has(d))
	);
	const SEMANA_CURTA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
	const rotuloDoDia = (d: string) => `${SEMANA_CURTA[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${d.slice(8)}/${d.slice(5, 7)}`;
	const semRascunho = $derived(plany.posts.filter((p) => !p.agendado_para && p.status === 'rascunho' && (!cliente || p.cliente_id === cliente)));

	function andar(n: number) {
		if (modo === 'semana') foco = somarDias(foco, 7 * n);
		else {
			const [a, m] = foco.split('-').map(Number);
			const d = new Date(Date.UTC(a, m - 1 + n, 1, 12));
			foco = d.toISOString().slice(0, 10);
		}
	}

	const conta = (p: Post) => plany.conta(p.conta_id)?.usuario ?? '—';
	const abrir = (p: Post) => goto(`${base}/post/${p.id}`);
	const novo = (dia: string) => goto(`${base}/novo?data=${dia}${cliente ? `&cliente=${cliente}` : ''}`);

	async function soltar(dia: string) {
		const id = arrastando;
		arrastando = alvo = null;
		const p = id ? plany.post(id) : undefined;
		if (!p?.agendado_para || p.status !== 'agendado' || !plany.podeEditar) return;
		if (diaEmBrasilia(p.agendado_para) === dia) return;
		const hora = horaEmBrasilia(p.agendado_para);
		const novoHorario = deBrasilia(dia, hora);
		const problema = problemaDoHorario(novoHorario);
		if (problema) return toast.error(`Não dá para remarcar para ${dia.slice(8)}/${dia.slice(5, 7)}: ${problema.toLowerCase()}`);
		try {
			await plany.remarcar(p.id, dia);
			toast.success(`Remarcado para ${dia.slice(8)}/${dia.slice(5, 7)} às ${hora}.`);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Não deu para remarcar. Tente de novo.');
		}
	}
</script>

<div class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
	<!-- barra: período, modo e cliente -->
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-grey-200 p-3">
		<div class="flex min-w-0 items-center gap-2">
			<div class="inline-flex shrink-0 rounded-[var(--radius)] border border-grey-200">
				<button class="grid size-8 place-items-center text-slate hover:text-navy pointer-coarse:size-11" onclick={() => andar(-1)} aria-label="Anterior"><ChevronLeft size={16} /></button>
				<button class="border-x border-grey-200 px-3 text-xs font-semibold text-slate hover:text-navy" onclick={() => (foco = hoje)}>Hoje</button>
				<button class="grid size-8 place-items-center text-slate hover:text-navy pointer-coarse:size-11" onclick={() => andar(1)} aria-label="Próximo"><ChevronRight size={16} /></button>
			</div>
			<h2 class="truncate text-base font-semibold text-navy">{titulo}</h2>
		</div>
		<!-- Celular: o select fica com a largura do texto (sem min-w-0, até 100%); se não couber
		     ao lado de Mês/Semana, o par desce de linha em vez de cortar "Todos os clie…". -->
		<div class="flex flex-wrap items-center gap-2 max-sm:w-full">
			<select
				bind:value={cliente}
				class="h-8 max-w-full rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy pointer-coarse:h-11 max-sm:flex-1"
				aria-label="Filtrar por cliente"
			>
				<option value="">Todos os clientes</option>
				{#each plany.clientes.filter((c) => plany.contas.some((x) => x.cliente_id === c.id)) as c (c.id)}
					<option value={c.id}>{c.nome}</option>
				{/each}
			</select>
			<div class="inline-flex rounded-[var(--radius)] bg-bg p-0.5">
				{#each [{ v: 'mes', l: 'Mês', i: CalendarDays }, { v: 'semana', l: 'Semana', i: CalendarRange }] as m (m.v)}
					{@const Ico = m.i}
					<button
						class="inline-flex items-center gap-1.5 rounded-[calc(var(--radius)-0.15rem)] px-3 py-1.5 text-xs font-semibold transition-colors pointer-coarse:min-h-10 {modo === m.v
							? 'bg-surface text-navy shadow-sm'
							: 'text-grey hover:text-navy'}"
						onclick={() => (modo = m.v as 'mes' | 'semana')}
					>
						<Ico size={14} />
						{m.l}
					</button>
				{/each}
			</div>
		</div>
	</div>

	<!-- Agenda (celular e tablet): um bloco por dia, com os posts em lista. No tablet em pé a
	     grade de 7 colunas deixava ~88px por dia e cortava a conta em "@dun…", sem dar para
	     saber de qual cliente era cada post. -->
	<div class="lg:hidden">
		{#if !diasDaAgenda.length}
			<EmptyState icon="calendar" title="Nenhum post agendado em {titulo}" description="Mude o mês ou o cliente, ou crie um post." />
		{:else}
			{#each diasDaAgenda as dia (dia)}
				{@const posts = porDia.get(dia) ?? []}
				<section class="border-b border-grey-200 px-3 py-2.5">
					<div class="flex items-center justify-between gap-2">
						<h3 class="text-sm font-semibold {dia === hoje ? 'text-brand' : dia < hoje ? 'text-grey' : 'text-navy'}">
							{rotuloDoDia(dia)}{#if dia === hoje}<span class="ml-1.5 rounded-full bg-brand px-1.5 py-0.5 text-xs font-semibold text-white">hoje</span>{/if}
						</h3>
						{#if dia >= hoje && plany.podeEditar}
							<button
								class="-mr-1 inline-flex min-h-9 items-center gap-1 rounded-[var(--radius)] px-2 text-xs font-semibold text-brand hover:bg-brand/5 pointer-coarse:min-h-11"
								onclick={() => novo(dia)}
								aria-label="Criar post em {dia.slice(8)}/{dia.slice(5, 7)}"
							>
								<Plus size={14} /> Post
							</button>
						{/if}
					</div>
					{#if posts.length}
						<ul class="mt-1.5 space-y-1.5">
							{#each posts as p (p.id)}
								{@const st = STATUS_POST[p.status]}
								<li>
									<button
										class="flex w-full items-center gap-3 rounded-[var(--radius)] border-l-[3px] bg-bg/60 p-2 text-left transition-colors hover:bg-bg {p.status === 'cancelado' ? 'opacity-55' : ''}"
										style:border-left-color={st.cor}
										onclick={() => abrir(p)}
									>
										<Miniatura post={p} tamanho={40} />
										<span class="min-w-0 flex-1">
											<span class="flex items-center gap-1.5">
												<span class="text-sm font-bold tabular-nums text-navy">{horaEmBrasilia(p.agendado_para!)}</span>
												<span class="size-1.5 shrink-0 rounded-full" style:background={st.cor}></span>
												<span class="truncate text-xs font-medium text-slate">{st.rotulo}</span>
											</span>
											<span class="block truncate text-xs text-slate {p.status === 'cancelado' ? 'line-through' : ''}">@{conta(p)} · {TIPO[p.tipo].rotulo}</span>
										</span>
										<ChevronRight size={16} class="shrink-0 text-grey" />
									</button>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-xs text-grey">Nada agendado.</p>
					{/if}
				</section>
			{/each}
		{/if}
	</div>

	<!-- grade (computador) -->
	<div class="overflow-x-auto max-lg:hidden">
		<div class="min-w-[700px]">
			<div class="grid grid-cols-7 border-b border-grey-200 bg-bg">
				{#each DOW as d (d)}
					<div class="px-1 py-2 text-center text-xs font-semibold uppercase text-grey">{d}</div>
				{/each}
			</div>
			{#each semanas as semana, i (i)}
				<div class="grid grid-cols-7">
					{#each semana as dia (dia)}
						{@const posts = porDia.get(dia) ?? []}
						{@const foraDoMes = modo === 'mes' && dia.slice(0, 7) !== foco.slice(0, 7)}
						{@const passado = dia < hoje}
						{@const limite = modo === 'mes' ? 3 : 99}
						<div
							class="group flex flex-col gap-1 border-b border-grey-200 p-1.5 [&:not(:nth-child(7n))]:border-r {modo === 'mes'
								? 'min-h-[118px]'
								: 'min-h-[420px]'} {foraDoMes ? 'bg-bg/70' : ''} {alvo === dia ? 'bg-brand/5 ring-2 ring-inset ring-brand/40' : ''}"
							role="gridcell"
							tabindex="-1"
							ondragover={(e) => {
								if (arrastando && !passado) {
									e.preventDefault();
									alvo = dia;
								}
							}}
							ondragleave={() => alvo === dia && (alvo = null)}
							ondrop={(e) => {
								e.preventDefault();
								soltar(dia);
							}}
						>
							<div class="flex items-center justify-between">
								<span
									class="grid h-5 min-w-5 place-items-center rounded-full px-1 text-xs font-semibold {dia === hoje
										? 'bg-brand text-white'
										: foraDoMes
											? 'text-grey'
											: 'text-navy'}">{Number(dia.slice(8))}</span
								>
								{#if !passado && plany.podeEditar}
									<button
										class="grid size-5 place-items-center rounded text-grey opacity-0 transition-opacity hover:bg-bg hover:text-brand focus:opacity-100 group-hover:opacity-100 pointer-coarse:size-10 pointer-coarse:opacity-100"
										onclick={() => novo(dia)}
										aria-label="Criar post em {dia.slice(8)}/{dia.slice(5, 7)}"
										title="Criar post neste dia"
									>
										<Plus size={14} />
									</button>
								{/if}
							</div>
							<div class="flex flex-col gap-1">
								{#each posts.slice(0, limite) as p (p.id)}
									{@const st = STATUS_POST[p.status]}
									<button
										class="flex w-full items-center gap-1.5 rounded-[6px] border-l-[3px] bg-bg/60 py-1 pl-1 pr-1.5 text-left transition-colors hover:bg-bg pointer-coarse:min-h-10 {p.status ===
										'cancelado'
											? 'opacity-55'
											: ''} {arrastando === p.id ? 'opacity-40' : ''}"
										style:border-left-color={st.cor}
										draggable={p.status === 'agendado' && plany.podeEditar}
										ondragstart={(e) => {
											arrastando = p.id;
											e.dataTransfer?.setData('text/plain', p.id);
										}}
										ondragend={() => (arrastando = alvo = null)}
										onclick={() => abrir(p)}
										title="{TIPO[p.tipo].rotulo} · @{conta(p)} · {horaEmBrasilia(p.agendado_para!)} · {st.rotulo}"
									>
										<Miniatura post={p} tamanho={modo === 'mes' ? 22 : 34} />
										<span class="min-w-0 flex-1">
											<span class="flex items-center gap-1">
												<span class="text-xs font-bold tabular-nums text-navy">{horaEmBrasilia(p.agendado_para!)}</span>
												<span class="size-1.5 shrink-0 rounded-full" style:background={st.cor}></span>
											</span>
											<span class="block truncate text-xs leading-tight text-slate {p.status === 'cancelado' ? 'line-through' : ''}"
												>@{conta(p)}</span
											>
											{#if modo === 'semana'}
												<span class="block truncate text-xs text-grey">{TIPO[p.tipo].rotulo} · {st.rotulo}</span>
											{/if}
										</span>
									</button>
								{/each}
								{#if posts.length > limite}
									<button
										class="px-1 text-left text-xs font-medium text-grey hover:text-brand pointer-coarse:min-h-10"
										onclick={() => {
											foco = dia;
											modo = 'semana';
										}}>+{posts.length - limite} mais</button
									>
								{/if}
								{#if !passado && posts.length === 0 && plany.podeEditar}
									<button class="min-h-10 flex-1 rounded-[6px]" onclick={() => novo(dia)} aria-label="Criar post neste dia" tabindex="-1"></button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/each}
		</div>
	</div>

	<!-- legenda das cores e rascunhos sem data -->
	<div class="flex flex-wrap items-center justify-between gap-3 p-3">
		<div class="flex flex-wrap items-center gap-x-3 gap-y-1">
			{#each Object.entries(STATUS_POST) as [id, s] (id)}
				<span class="inline-flex items-center gap-1.5 text-xs text-slate">
					<span class="size-2 rounded-full" style:background={s.cor}></span>{s.rotulo}
				</span>
			{/each}
		</div>
		<!-- Arrastar só funciona com mouse na grade; no toque (e na agenda) a dica é outra. -->
		<p class="text-xs text-grey max-lg:hidden pointer-coarse:hidden">Arraste um post agendado para outro dia: ele mantém o horário. Horários de Brasília.</p>
		<p class="text-xs text-grey lg:hidden pointer-coarse:block">Para remarcar, abra o post e mude a data. Horários de Brasília.</p>
	</div>
	{#if semRascunho.length}
		<div class="border-t border-grey-200 p-3">
			<p class="mb-2 text-xs font-semibold text-grey uppercase tracking-wide">Rascunhos sem data</p>
			<div class="flex flex-wrap gap-2">
				{#each semRascunho as p (p.id)}
					<button class="inline-flex items-center gap-2 rounded-[var(--radius)] bg-bg px-2 py-1 text-xs text-slate hover:text-navy pointer-coarse:min-h-11" onclick={() => abrir(p)}>
						<Miniatura post={p} tamanho={20} />@{conta(p)} · {TIPO[p.tipo].rotulo}
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>
