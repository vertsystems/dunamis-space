<script lang="ts">
	// Mesmo desenho de sempre (título, contato, valor + responsável, etiqueta da
	// próxima atividade e as ações no hover), só que mais compacto: cabem mais
	// negócios por coluna sem rolar. Só mudaram medidas — nada de estrutura.
	//
	// Celular (até 767px): uma etapa por vez numa faixa que rola de lado com
	// encaixe, e uma fileira de etapas em cima para pular direto a uma delas.
	// Tablet (768–1023): a mesma faixa, com duas etapas e a ponta da terceira à
	// vista; a grade lado a lado só a partir de 1024 (no tablet ela cortava a 3ª
	// etapa e escondia as outras sem nenhum aviso).
	// Toque (celular, tablet ou tela de toque): arrastar não funciona, então o
	// cartão inteiro abre o negócio e o menu ⋮ move de etapa e marca ganho/perdido.
	import { Badge, Dropdown, type DropdownItem } from '$lib/components/ui';
	import { untrack } from 'svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { EllipsisVertical } from '@lucide/svelte';
	import {
		formatBRL,
		stageDot,
		iniciais,
		vencimentoDe,
		vencimentoTone,
		formatDataHora,
		type Negocio,
		type Stage
	} from '$lib/crm';

	let {
		stages = [],
		negocios = [],
		onOpen,
		onMove,
		onGanho,
		onPerdido,
		onNovo
	}: {
		stages?: Stage[];
		negocios?: Negocio[];
		onOpen: (id: string) => void;
		onMove: (id: string, stageId: string, orderedIds: string[]) => void;
		onGanho: (id: string) => void;
		onPerdido: (id: string) => void;
		onNovo: (stageId: string) => void;
	} = $props();

	// Só negócios abertos entram no quadro.
	const abertos = $derived(negocios.filter((n) => n.status === 'aberto'));

	function daColuna(stageId: string): Negocio[] {
		return abertos.filter((n) => n.stage_id === stageId).sort((a, b) => a.ordem - b.ordem);
	}
	function somaColuna(stageId: string): number {
		return daColuna(stageId).reduce((s, n) => s + n.valor, 0);
	}

	/** Menu do cartão no toque: as mesmas ações do arrastar e do hover. */
	function acoesDoCartao(n: Negocio): DropdownItem[] {
		return [
			...stages
				.filter((s) => s.id !== n.stage_id)
				.map((s) => ({ label: `Mover para ${s.nome}`, icon: 'chevron', onSelect: () => moverPara(n.id, s.id) })),
			{ label: 'Marcar ganho', icon: 'check', onSelect: () => onGanho(n.id) },
			{ label: 'Marcar perdido', icon: 'x', danger: true, onSelect: () => onPerdido(n.id) }
		];
	}

	/** Vai para o fim da etapa de destino: o mesmo que soltar o cartão no fim da coluna. */
	function moverPara(id: string, stageId: string) {
		const ordered = [...daColuna(stageId).filter((n) => n.id !== id).map((n) => n.id), id];
		onMove(id, stageId, ordered);
	}

	// --- Celular e tablet: faixa com encaixe + fileira de etapas ---
	let faixa = $state<HTMLElement | null>(null);
	let atalhos = $state<HTMLElement | null>(null);
	/** Índice da etapa à vista na faixa (só importa no celular e no tablet). */
	let ativa = $state(0);

	function aoRolar() {
		const cols = faixa?.children;
		if (!faixa || !cols || cols.length < 2) return;
		const passo = (cols[1] as HTMLElement).offsetLeft - (cols[0] as HTMLElement).offsetLeft;
		if (passo > 0) ativa = Math.min(cols.length - 1, Math.max(0, Math.round(faixa.scrollLeft / passo)));
	}

	function irPara(i: number) {
		ativa = i;
		(faixa?.children[i] as HTMLElement | undefined)?.scrollIntoView({
			behavior: 'smooth',
			block: 'nearest',
			inline: 'start'
		});
	}

	// Trocou de funil: volta para a 1ª etapa. Depende só do id do funil — um
	// invalidateAll traz um array novo de etapas e não pode jogar a faixa para o início.
	const funilDaFaixa = $derived(stages[0]?.pipeline_id ?? null);
	$effect(() => {
		void funilDaFaixa;
		untrack(() => {
			ativa = 0;
			faixa?.scrollTo({ left: 0 });
		});
	});

	// Mantém o atalho da etapa ativa à vista na fileira de cima (ela também rola).
	$effect(() => {
		const chip = atalhos?.children[ativa] as HTMLElement | undefined;
		if (!atalhos || !chip) return;
		const f = atalhos.getBoundingClientRect();
		const c = chip.getBoundingClientRect();
		if (c.left < f.left) atalhos.scrollLeft -= f.left - c.left + 16;
		else if (c.right > f.right) atalhos.scrollLeft += c.right - f.right + 16;
	});

	let dragId: string | null = $state(null);
	let overCol: string | null = $state(null);
	// Id do card sobre o qual vamos inserir (antes dele); null = inserir no fim da coluna.
	let overId: string | null = $state(null);

	function resetDrag() {
		dragId = null;
		overCol = null;
		overId = null;
	}

	function onDrop(stageId: string) {
		const id = dragId;
		const alvoCol = overCol;
		const before = overId;
		resetDrag();
		if (!id || alvoCol !== stageId) return;

		// Insere por ID (robusto a deslocamento de índice ao remover o card arrastado).
		const lista = daColuna(stageId).filter((n) => n.id !== id);
		let pos = before && before !== id ? lista.findIndex((n) => n.id === before) : lista.length;
		if (pos < 0) pos = lista.length;
		const ordered = [
			...lista.slice(0, pos).map((n) => n.id),
			id,
			...lista.slice(pos).map((n) => n.id)
		];
		onMove(id, stageId, ordered);
	}
</script>

{#if !stages.length}
	<div class="rounded-[var(--radius)] bg-brand-amber/15 px-4 py-3 text-sm text-brand-brown">
		Nenhum funil configurado ainda. Aplique a migration <code class="font-mono">0005_crm.sql</code>.
	</div>
{:else}
	<!-- Atalhos das etapas (celular e tablet): a faixa não mostra todas as etapas de uma vez. -->
	<div
		bind:this={atalhos}
		class="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 lg:hidden [&::-webkit-scrollbar]:hidden"
	>
		{#each stages as col, i (col.id)}
			<button
				type="button"
				class="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition-colors {i ===
				ativa
					? 'border-navy bg-navy text-white'
					: 'border-grey-200 bg-surface text-slate'}"
				aria-current={i === ativa ? 'true' : undefined}
				onclick={() => irPara(i)}
			>
				<span class="size-2 shrink-0 rounded-full {stageDot(col.cor)}"></span>
				{col.nome}
				<span class="tabular-nums font-normal {i === ativa ? 'text-white/75' : 'text-grey'}"
					>{daColuna(col.id).length}</span
				>
			</button>
		{/each}
	</div>

	<!-- Celular: flex com encaixe, colunas de 85% da tela (a próxima aparece na
	     borda), sangrando até a borda do conteúdo. Tablet: a mesma faixa, colunas
	     de 42% (duas inteiras e a ponta da terceira). Computador: a grade de
	     sempre, de 160px para cima. -->
	<div
		bind:this={faixa}
		onscroll={aoRolar}
		class="-mx-4 flex snap-x snap-mandatory scroll-px-4 items-start gap-3 overflow-x-auto overscroll-x-contain px-4 pt-1 pb-2 md:mx-0 md:scroll-px-0 md:px-0 lg:grid lg:snap-none lg:gap-1.5 lg:grid-cols-[repeat(var(--etapas),minmax(160px,1fr))]"
		style="--etapas: {stages.length}"
	>
		{#each stages as col (col.id)}
			{@const lista = daColuna(col.id)}
			<div
				class="w-[85vw] max-w-80 shrink-0 snap-start rounded-[var(--radius-lg)] bg-bg p-1.5 transition-colors md:w-[42%] md:max-w-none lg:w-auto lg:min-w-0 lg:shrink {overCol ===
				col.id
					? 'outline-2 outline-dashed outline-brand [outline-offset:-2px]'
					: ''}"
				role="list"
				ondragover={(e) => {
					e.preventDefault();
					overCol = col.id;
					overId = null;
				}}
				ondragleave={(e) => {
					if (e.currentTarget === e.target && overCol === col.id) {
						overCol = null;
						overId = null;
					}
				}}
				ondrop={() => onDrop(col.id)}
			>
				<div class="flex items-center justify-between gap-1.5 mb-1.5 px-0.5">
					<div class="flex items-center gap-1.5 font-semibold text-navy text-[0.8rem] min-w-0">
						<span class="size-2 rounded-full shrink-0 {stageDot(col.cor)}"></span>
						<span class="truncate">{col.nome}</span>
						<span class="rounded-full bg-surface px-1.5 text-xs text-grey font-normal shrink-0 tabular-nums">
							{lista.length}
						</span>
					</div>
					<button
						type="button"
						class="grid size-5 place-items-center rounded-md text-grey hover:bg-surface hover:text-brand shrink-0 pointer-coarse:-my-3 pointer-coarse:-mr-1 pointer-coarse:size-11"
						title="Novo negócio nesta etapa"
						aria-label="Novo negócio nesta etapa"
						onclick={() => onNovo(col.id)}
					>
						<Icon name="plus" size={13} />
					</button>
				</div>
				{#if somaColuna(col.id) > 0}
					<div class="px-0.5 mb-1.5 text-xs text-grey tabular-nums">{formatBRL(somaColuna(col.id))}</div>
				{/if}

				{#each lista as n (n.id)}
					{@const venc = vencimentoDe(n.prox_atividade)}
					<div
						class="group relative bg-surface border border-grey-200 rounded-[var(--radius)] px-2 py-1 mb-1 cursor-grab active:cursor-grabbing hover:border-grey pointer-coarse:mb-1.5 pointer-coarse:px-2.5 pointer-coarse:py-2 {dragId ===
						n.id
							? 'opacity-40'
							: ''} {overCol === col.id && overId === n.id
							? 'border-t-2 border-t-brand'
							: ''}"
						draggable="true"
						role="listitem"
						ondragstart={() => (dragId = n.id)}
						ondragend={resetDrag}
						ondragover={(e) => {
							e.preventDefault();
							e.stopPropagation();
							overCol = col.id;
							overId = n.id;
						}}
					>
						<!-- No toque o ::after estica o botão sobre o cartão inteiro (alvo grande);
						     no mouse fica só o título, para não atrapalhar o arrastar. -->
						<button
							type="button"
							class="block w-full text-left text-sm leading-tight font-medium text-navy [overflow-wrap:anywhere] hover:text-brand md:text-[0.78rem] pointer-coarse:after:absolute pointer-coarse:after:inset-0 pointer-coarse:after:rounded-[var(--radius)] pointer-coarse:after:content-['']"
							onclick={() => onOpen(n.id)}
						>
							{n.titulo}
						</button>
						{#if n.contato_nome || n.contato_empresa}
							<div class="text-xs leading-tight text-grey truncate mt-0.5" title={n.contato_empresa ?? n.contato_nome}>
								{n.contato_empresa ?? n.contato_nome}
							</div>
						{/if}
						<div class="flex items-center justify-between gap-2 mt-1">
							{#if n.valor > 0}
								<span class="min-w-0 whitespace-nowrap text-sm font-semibold text-navy tabular-nums md:text-[0.78rem]">{formatBRL(n.valor)}</span>
							{:else}
								<span class="text-xs text-grey">Sem valor</span>
							{/if}
							<span class="flex shrink-0 items-center gap-1">
								{#if n.responsavel_nome}
									<span
										class="grid size-5 place-items-center rounded-full bg-navy text-white text-[0.55rem] font-bold shrink-0"
										title={n.responsavel_nome}
									>
										{iniciais(n.responsavel_nome)}
									</span>
								{/if}
								<!-- Só no toque: no mouse as ações ficam no hover e o mover é arrastando. -->
								<span class="relative z-10 -my-3 -mr-2 hidden pointer-coarse:block">
									<Dropdown
										align="end"
										items={acoesDoCartao(n)}
										triggerClass="grid size-11 place-items-center rounded-[var(--radius)] text-grey active:bg-bg"
									>
										{#snippet trigger()}
											<EllipsisVertical size={18} aria-hidden="true" />
											<span class="sr-only">Ações de {n.titulo}</span>
										{/snippet}
									</Dropdown>
								</span>
							</span>
						</div>
						{#if n.prox_atividade}
							<div class="mt-1">
								<Badge tone={vencimentoTone(venc)} class="!px-2">
									<Icon name="clock" size={10} />
									{formatDataHora(n.prox_atividade)}
								</Badge>
							</div>
						{/if}
						<!-- No toque estes botões ficavam invisíveis mas tocáveis (um toque no pé do
						     cartão marcava ganho sem ver): lá eles moram no menu ⋮. -->
						<div
							class="flex gap-1 mt-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity pointer-coarse:hidden"
						>
							<button
								type="button"
								class="flex-1 flex items-center justify-center gap-1 rounded-md bg-brand-green/10 text-brand-green py-0.5 text-xs font-semibold hover:bg-brand-green/20"
								onclick={() => onGanho(n.id)}
							>
								<Icon name="check" size={12} /> Ganho
							</button>
							<button
								type="button"
								class="flex-1 flex items-center justify-center gap-1 rounded-md bg-brand-danger/10 text-brand-danger py-0.5 text-xs font-semibold hover:bg-brand-danger/20"
								onclick={() => onPerdido(n.id)}
							>
								<Icon name="x" size={12} /> Perdido
							</button>
						</div>
					</div>
				{/each}

				{#if overCol === col.id && overId === null && lista.length}
					<div class="h-0.5 rounded bg-brand mx-1 mb-1"></div>
				{/if}

				{#if !lista.length}
					<p class="px-1 py-4 text-center text-xs text-grey">
						<span class="pointer-coarse:hidden">Arraste um negócio para cá</span>
						<span class="hidden pointer-coarse:inline">Nenhum negócio nesta etapa</span>
					</p>
				{/if}
			</div>
		{/each}
	</div>
{/if}
