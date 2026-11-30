<script lang="ts">
	// Calendário do Plany (roteiro, tela 1): mês e semana, filtro por cliente. Cada post é um
	// cartão pequeno: miniatura com o ícone do tipo, horário, @conta e a cor do status.
	// Dia vazio abre "Criar post" com a data; post abre a edição. Arrastar um post agendado
	// para outro dia remarca, mantendo o horário.
	import { goto } from '$app/navigation';
	import { ChevronLeft, ChevronRight, CalendarDays, CalendarRange, Plus } from '@lucide/svelte';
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

	function soltar(dia: string) {
		const id = arrastando;
		arrastando = alvo = null;
		const p = id ? plany.post(id) : undefined;
		if (!p?.agendado_para) return;
		const novoHorario = deBrasilia(dia, horaEmBrasilia(p.agendado_para));
		const problema = problemaDoHorario(novoHorario);
		if (problema) return toast.error(`Não dá para remarcar para ${dia.slice(8)}/${dia.slice(5, 7)}: ${problema.toLowerCase()}`);
		plany.remarcar(p.id, dia);
		toast.success(`Remarcado para ${dia.slice(8)}/${dia.slice(5, 7)} às ${horaEmBrasilia(p.agendado_para)}.`);
	}
</script>

<div class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
	<!-- barra: período, modo e cliente -->
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-grey-200 p-3">
		<div class="flex items-center gap-2">
			<div class="inline-flex rounded-[var(--radius)] border border-grey-200">
				<button class="grid size-8 place-items-center text-slate hover:text-navy" onclick={() => andar(-1)} aria-label="Anterior"><ChevronLeft size={16} /></button>
				<button class="border-x border-grey-200 px-3 text-xs font-semibold text-slate hover:text-navy" onclick={() => (foco = hoje)}>Hoje</button>
				<button class="grid size-8 place-items-center text-slate hover:text-navy" onclick={() => andar(1)} aria-label="Próximo"><ChevronRight size={16} /></button>
			</div>
			<h2 class="text-base font-semibold text-navy">{titulo}</h2>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<select
				bind:value={cliente}
				class="h-8 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy"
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
						class="inline-flex items-center gap-1.5 rounded-[calc(var(--radius)-0.15rem)] px-3 py-1.5 text-xs font-semibold transition-colors {modo === m.v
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

	<!-- grade -->
	<div class="overflow-x-auto">
		<div class="min-w-[760px]">
			<div class="grid grid-cols-7 border-b border-grey-200 bg-bg">
				{#each DOW as d (d)}
					<div class="px-1 py-2 text-center text-[11px] font-semibold uppercase text-grey">{d}</div>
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
								{#if !passado}
									<button
										class="grid size-5 place-items-center rounded text-grey opacity-0 transition-opacity hover:bg-bg hover:text-brand focus:opacity-100 group-hover:opacity-100"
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
										class="flex w-full items-center gap-1.5 rounded-[6px] border-l-[3px] bg-bg/60 py-1 pl-1 pr-1.5 text-left transition-colors hover:bg-bg {p.status ===
										'cancelado'
											? 'opacity-55'
											: ''} {arrastando === p.id ? 'opacity-40' : ''}"
										style:border-left-color={st.cor}
										draggable={p.status === 'agendado'}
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
												<span class="text-[10px] font-bold tabular-nums text-navy">{horaEmBrasilia(p.agendado_para!)}</span>
												<span class="size-1.5 shrink-0 rounded-full" style:background={st.cor}></span>
											</span>
											<span class="block truncate text-[11px] leading-tight text-slate {p.status === 'cancelado' ? 'line-through' : ''}"
												>@{conta(p)}</span
											>
											{#if modo === 'semana'}
												<span class="block truncate text-[10px] text-grey">{TIPO[p.tipo].rotulo} · {st.rotulo}</span>
											{/if}
										</span>
									</button>
								{/each}
								{#if posts.length > limite}
									<button
										class="px-1 text-left text-[10px] font-medium text-grey hover:text-brand"
										onclick={() => {
											foco = dia;
											modo = 'semana';
										}}>+{posts.length - limite} mais</button
									>
								{/if}
								{#if !passado && posts.length === 0}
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
				<span class="inline-flex items-center gap-1.5 text-[11px] text-slate">
					<span class="size-2 rounded-full" style:background={s.cor}></span>{s.rotulo}
				</span>
			{/each}
		</div>
		<p class="text-[11px] text-grey">Arraste um post agendado para outro dia: ele mantém o horário. Horários de Brasília.</p>
	</div>
	{#if semRascunho.length}
		<div class="border-t border-grey-200 p-3">
			<p class="mb-2 text-xs font-semibold text-grey uppercase tracking-wide">Rascunhos sem data</p>
			<div class="flex flex-wrap gap-2">
				{#each semRascunho as p (p.id)}
					<button class="inline-flex items-center gap-2 rounded-[var(--radius)] bg-bg px-2 py-1 text-xs text-slate hover:text-navy" onclick={() => abrir(p)}>
						<Miniatura post={p} tamanho={20} />@{conta(p)} · {TIPO[p.tipo].rotulo}
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>
