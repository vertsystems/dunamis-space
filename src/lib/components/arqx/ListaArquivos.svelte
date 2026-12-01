<script lang="ts">
	// ARQx — os arquivos escolhidos, em cartões com a prévia, o nome, o tamanho, as páginas e o
	// problema (em vermelho), cada um com o botão de tirar.
	//
	// ordenavel: a ordem vira a do arquivo final (Juntar, JPG para PDF). Muda de três jeitos:
	//  - arrastando: pela alça (⋮⋮) com o dedo ou o mouse, ou pelo cartão inteiro com o mouse. É
	//    feito com pointer events (o arrastar nativo do HTML não funciona com toque). O cartão
	//    troca de lugar enquanto anda e a página rola sozinha perto da borda; Esc desfaz.
	//  - pelos botões ← → de cada cartão (alvo de toque e de leitor de tela);
	//  - pelo teclado, com o foco na alça: setas, Home e End.
	// Cada troca é anunciada ao leitor de tela, e o foco acompanha o cartão.
	import { tick, type Snippet } from 'svelte';
	import { flip } from 'svelte/animate';
	import { ArrowDownAZ, ArrowLeft, ArrowRight, GripVertical, Info, TriangleAlert, X } from '@lucide/svelte';
	import { Button, Skeleton } from '$lib/components/ui';
	import { formatarBytes } from '$lib/arqx/arquivos';
	import type { ItemArqx } from '$lib/arqx/sessao.svelte';
	import { iconeDoArquivo } from './icones';

	let {
		itens,
		ordenavel = false,
		bloqueado = false,
		aviso = null,
		dicaOrdem = 'O arquivo final segue esta ordem. Para mudar, arraste os cartões ou use as setas.',
		onremover,
		onmover,
		onordenar,
		onremoverproblemas,
		onfecharaviso,
		fim,
		colunas = 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5'
	}: {
		itens: ItemArqx[];
		ordenavel?: boolean;
		/** Durante o processamento: nada se mexe. */
		bloqueado?: boolean;
		/** Recado da última escolha (SessaoArqx.aviso). */
		aviso?: string | null;
		dicaOrdem?: string;
		onremover: (id: string) => void;
		onmover?: (de: number, para: number) => void;
		/** Mostra o "Ordenar por nome" quando existe. */
		onordenar?: () => void;
		/** Mostra o "Tirar os com problema" quando existe e há arquivo em vermelho. */
		onremoverproblemas?: () => void;
		onfecharaviso?: () => void;
		/** Último quadrado da grade, por exemplo <Dropzone compacta />. */
		fim?: Snippet;
		/**
		 * Classes de colunas da grade. O padrão conta com a lista na largura toda; quando ela divide
		 * a tela com outra coluna (as opções, nas telas do ARQx), quem usa passa as suas.
		 */
		colunas?: string;
	} = $props();

	const uid = $props.id();
	const reduzirMovimento = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
	const DURACAO_FLIP = reduzirMovimento ? 0 : 160;
	/** Depois de uma troca, espera a animação acabar antes da próxima (senão o cartão vai e volta). */
	const TRAVA_MS = DURACAO_FLIP + 40;
	/** Quanto o mouse anda antes de virar arrasto (abaixo disso é só um clique). */
	const LIMIAR_MOUSE = 6;

	let caixa = $state<HTMLElement>();
	let grade = $state<HTMLElement>();
	let titulo = $state<HTMLElement>();
	let anuncio = $state('');

	const validos = $derived(itens.filter((i) => !i.problema));
	const comProblema = $derived(itens.length - validos.length);
	const tamanho = $derived(validos.reduce((s, i) => s + i.tamanho, 0));
	const paginas = $derived(validos.reduce((s, i) => s + (i.paginas ?? 0), 0));
	const podeOrdenar = $derived(ordenavel && !bloqueado && !!onmover && itens.length > 1);

	type Arrasto = {
		id: string;
		pointerId: number;
		/** Onde começou: o Esc devolve o cartão para cá. */
		origem: number;
		x0: number;
		y0: number;
		x: number;
		y: number;
		/** Onde o cartão foi pego, em relação ao canto dele: a sombra não "pula" para o cursor. */
		dx: number;
		dy: number;
		largura: number;
		/** Posição da caixa na tela, medida a cada movimento (a página pode rolar). */
		cx: number;
		cy: number;
		ativo: boolean;
	};
	let arrasto = $state<Arrasto | null>(null);
	let ultimaTroca = 0;
	let quadro = 0;

	const arrastado = $derived(arrasto?.ativo ? itens.find((i) => i.id === arrasto?.id) : undefined);

	function anunciar(texto: string) {
		// Limpa antes: o mesmo texto duas vezes seguidas não seria lido de novo.
		anuncio = '';
		void tick().then(() => (anuncio = texto));
	}

	const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

	function cartao(id: string): HTMLElement | null {
		return grade?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) ?? null;
	}

	// ---- teclado e botões ---------------------------------------------------------------

	async function moverPara(item: ItemArqx, de: number, para: number, foco: 'alca' | 'antes' | 'depois') {
		if (!podeOrdenar || !onmover) return;
		const alvo = Math.max(0, Math.min(itens.length - 1, para));
		if (alvo === de) return;
		onmover(de, alvo);
		await tick();
		const agora = itens.findIndex((i) => i.id === item.id);
		anunciar(`${item.nome}: posição ${agora + 1} de ${itens.length}.`);
		// O cartão mudou de lugar no DOM e o navegador tira o foco dele: devolve ao mesmo botão,
		// ou à alça quando o botão ficou desligado (chegou na ponta).
		const c = cartao(item.id);
		let el = c?.querySelector<HTMLButtonElement>(`[data-foco="${foco}"]`);
		if (!el || el.disabled) el = c?.querySelector<HTMLButtonElement>('[data-alca]');
		el?.focus();
	}

	function teclaNaAlca(e: KeyboardEvent, item: ItemArqx, i: number) {
		const destino: Record<string, number> = {
			ArrowUp: i - 1,
			ArrowLeft: i - 1,
			ArrowDown: i + 1,
			ArrowRight: i + 1,
			Home: 0,
			End: itens.length - 1
		};
		if (!(e.key in destino)) return;
		e.preventDefault();
		void moverPara(item, i, destino[e.key], 'alca');
	}

	async function remover(item: ItemArqx, i: number) {
		onremover(item.id);
		anunciar(`${item.nome} saiu da lista.`);
		await tick();
		// O foco vai para o "tirar" do cartão que ocupou o lugar (ou do anterior, se era o último).
		const vizinho = itens[Math.min(i, itens.length - 1)];
		const el = vizinho ? cartao(vizinho.id)?.querySelector<HTMLElement>('[data-foco="remover"]') : null;
		(el ?? titulo)?.focus();
	}

	// ---- arrastar ----------------------------------------------------------------------

	function aoApertar(e: PointerEvent) {
		if (!podeOrdenar || arrasto || !grade) return;
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		const alvo = e.target as Element;
		const card = alvo.closest<HTMLElement>('[data-item]');
		if (!card || !grade.contains(card)) return;
		const naAlca = !!alvo.closest('[data-alca]');
		// No toque, só a alça arrasta: no resto do cartão o dedo precisa rolar a página. Com o
		// mouse vale o cartão todo, menos os botões.
		if (!naAlca && (e.pointerType !== 'mouse' || alvo.closest('button, a, input'))) return;
		const id = card.dataset.id!;
		const r = card.getBoundingClientRect();
		const c = caixa!.getBoundingClientRect();
		arrasto = {
			id,
			pointerId: e.pointerId,
			origem: itens.findIndex((i) => i.id === id),
			x0: e.clientX,
			y0: e.clientY,
			x: e.clientX,
			y: e.clientY,
			dx: e.clientX - r.left,
			dy: e.clientY - r.top,
			largura: r.width,
			cx: c.left,
			cy: c.top,
			// O dedo na alça já é arrasto; o mouse espera andar um pouco (pode ser só um clique).
			ativo: e.pointerType !== 'mouse'
		};
		grade.setPointerCapture(e.pointerId);
		if (e.pointerType === 'mouse') e.preventDefault(); // não selecionar texto nem arrastar a imagem
		if (arrasto.ativo) comecou();
	}

	function comecou() {
		const item = itens.find((i) => i.id === arrasto?.id);
		if (item) anunciar(`Movendo ${item.nome}. Solte no lugar desejado, ou aperte Esc para desfazer.`);
		cancelAnimationFrame(quadro);
		quadro = requestAnimationFrame(rolarSozinho);
	}

	function aoMover(e: PointerEvent) {
		const a = arrasto;
		if (!a || e.pointerId !== a.pointerId) return;
		a.x = e.clientX;
		a.y = e.clientY;
		if (!a.ativo) {
			if (Math.hypot(a.x - a.x0, a.y - a.y0) < LIMIAR_MOUSE) return;
			a.ativo = true;
			comecou();
		}
		trocarSobOPonteiro();
	}

	function medirCaixa() {
		if (!arrasto || !caixa) return;
		const c = caixa.getBoundingClientRect();
		arrasto.cx = c.left;
		arrasto.cy = c.top;
	}

	function trocarSobOPonteiro() {
		const a = arrasto;
		if (!a?.ativo || !onmover) return;
		medirCaixa();
		if (performance.now() - ultimaTroca < TRAVA_MS) return;
		// A sombra que segue o cursor não recebe ponteiro: aqui aparece o cartão de baixo.
		const sob = document.elementFromPoint(a.x, a.y)?.closest<HTMLElement>('[data-item]');
		if (!sob || !grade?.contains(sob) || sob.dataset.id === a.id) return;
		const de = itens.findIndex((i) => i.id === a.id);
		const para = itens.findIndex((i) => i.id === sob.dataset.id);
		if (de < 0 || para < 0) return;
		onmover(de, para);
		ultimaTroca = performance.now();
	}

	/** Perto da borda da janela a página rola sozinha (lista com dezenas de arquivos). */
	function rolarSozinho() {
		const a = arrasto;
		if (!a?.ativo) return;
		// Em cima a margem é maior por causa da barra fixa do dspace.
		const topo = 120;
		const baixo = window.innerHeight - 80;
		let v = 0;
		if (a.y < topo) v = -(topo - a.y) / 5;
		else if (a.y > baixo) v = (a.y - baixo) / 5;
		if (v) {
			window.scrollBy(0, Math.max(-22, Math.min(22, Math.round(v))));
			trocarSobOPonteiro();
		}
		quadro = requestAnimationFrame(rolarSozinho);
	}

	function terminar(e?: PointerEvent) {
		const a = arrasto;
		if (!a || (e && e.pointerId !== a.pointerId)) return;
		if (grade?.hasPointerCapture(a.pointerId)) grade.releasePointerCapture(a.pointerId);
		cancelAnimationFrame(quadro);
		arrasto = null;
		if (!a.ativo) return;
		const i = itens.findIndex((x) => x.id === a.id);
		if (i >= 0) anunciar(`${itens[i].nome} ficou na posição ${i + 1} de ${itens.length}.`);
	}

	function aoTeclarNaJanela(e: KeyboardEvent) {
		const a = arrasto;
		if (e.key !== 'Escape' || !a?.ativo) return;
		e.preventDefault();
		const agora = itens.findIndex((x) => x.id === a.id);
		if (agora >= 0 && agora !== a.origem) onmover?.(agora, a.origem);
		terminar();
	}
</script>

<svelte:window onkeydown={aoTeclarNaJanela} />

<section class="space-y-3" aria-labelledby="{uid}-titulo">
	<div class="flex flex-wrap items-center justify-between gap-2">
		<h2 bind:this={titulo} id="{uid}-titulo" tabindex="-1" class="text-sm font-semibold text-navy focus:outline-none">
			{plural(itens.length, 'arquivo', 'arquivos')}
			<!-- Com arquivo em vermelho, o que importa é quantos faltam tirar. Tamanho e páginas só
			     quando a conta é de toda a lista (antes somavam só os válidos e pareciam errados). -->
			{#if comProblema}
				<span class="font-normal text-[#b42318]">· {comProblema} com problema</span>
			{:else if validos.length}
				<span class="font-normal text-grey">
					· {formatarBytes(tamanho)}{#if paginas}&nbsp;· {plural(paginas, 'página', 'páginas')}{/if}
				</span>
			{/if}
		</h2>
		<div class="flex flex-wrap gap-1">
			{#if comProblema && onremoverproblemas}
				<Button size="sm" variant="ghost" class="pointer-coarse:h-11" disabled={bloqueado} onclick={onremoverproblemas}>
					<X size={15} aria-hidden="true" />
					{comProblema === 1 ? 'Tirar o arquivo com problema' : `Tirar os ${comProblema} com problema`}
				</Button>
			{/if}
			{#if podeOrdenar && onordenar}
				<Button size="sm" variant="ghost" class="pointer-coarse:h-11" onclick={onordenar}>
					<ArrowDownAZ size={15} aria-hidden="true" /> Ordenar por nome
				</Button>
			{/if}
		</div>
	</div>

	{#if aviso}
		<div class="flex items-start gap-2 rounded-[var(--radius)] border border-brand-amber/30 bg-brand-amber/10 px-3 py-2 text-sm text-[#7a5310]" role="status">
			<Info size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
			<p class="min-w-0 flex-1 [overflow-wrap:anywhere]">{aviso}</p>
			{#if onfecharaviso}
				<!-- 44 px de alvo (o mínimo para o dedo), com margem negativa para não engordar a faixa. -->
				<button
					type="button"
					class="group -my-2.5 -mr-2.5 grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-none"
					aria-label="Fechar o aviso"
					onclick={onfecharaviso}
				>
					<span
						class="grid size-7 place-items-center rounded-full group-hover:bg-brand-amber/20 group-focus-visible:ring-2 group-focus-visible:ring-brand/35"
					>
						<X size={15} aria-hidden="true" />
					</span>
				</button>
			{/if}
		</div>
	{/if}

	{#if ordenavel && itens.length > 1}
		<p class="text-xs text-grey">{dicaOrdem}</p>
	{/if}
	<p id="{uid}-instrucoes" class="sr-only">Para mudar a posição, use as setas do teclado, Home ou End.</p>

	<div bind:this={caixa} class="relative">
		<ul
			bind:this={grade}
			class="grid gap-3 {colunas} {arrasto?.ativo ? 'cursor-grabbing select-none' : ''}"
			aria-label="Arquivos escolhidos"
			onpointerdown={aoApertar}
			onpointermove={aoMover}
			onpointerup={terminar}
			onpointercancel={terminar}
			onlostpointercapture={terminar}
		>
			{#each itens as item, i (item.id)}
				{@const Ico = iconeDoArquivo(item.tipo)}
				{@const movendo = arrasto?.ativo && arrasto.id === item.id}
				<li
					data-item
					data-id={item.id}
					animate:flip={{ duration: DURACAO_FLIP }}
					class="relative flex min-w-0 flex-col rounded-[var(--radius-lg)] border bg-surface shadow-xs transition-[opacity,border-color] {item.problema
						? 'border-brand-danger/40'
						: 'border-grey-200'} {movendo ? 'border-dashed border-brand opacity-40' : ''} {podeOrdenar && !arrasto?.ativo
						? 'md:cursor-grab'
						: ''}"
				>
					<div class="relative aspect-[4/5] overflow-hidden rounded-t-[calc(var(--radius-lg)-1px)] bg-bg">
						{#if item.miniatura}
							<img
								src={item.miniatura}
								alt=""
								draggable="false"
								class="size-full object-contain p-2.5 drop-shadow-sm {item.problema ? 'opacity-40 grayscale' : ''}"
							/>
						{:else if item.carregando}
							<div class="absolute inset-3"><Skeleton class="size-full" /></div>
						{:else}
							<div class="grid size-full place-items-center {item.problema ? 'text-[#b42318]/60' : 'text-grey'}">
								<Ico size={36} strokeWidth={1.5} aria-hidden="true" />
							</div>
						{/if}
						{#if ordenavel}
							<span
								class="absolute left-2 top-2 grid h-6 min-w-6 place-items-center rounded-full bg-navy px-1.5 text-xs font-bold tabular-nums text-white shadow-sm"
								aria-hidden="true">{i + 1}</span
							>
						{/if}
						<!-- O botão tem 44 px (o alvo do dedo); o círculo desenhado, 32. -->
						<button
							type="button"
							data-foco="remover"
							disabled={bloqueado}
							class="group absolute right-0 top-0 grid size-11 place-items-center rounded-full focus-visible:outline-none disabled:opacity-50"
							aria-label="Tirar {item.nome} da lista"
							title="Tirar da lista"
							onclick={() => remover(item, i)}
						>
							<span
								class="grid size-8 place-items-center rounded-full bg-surface/95 text-slate shadow-sm transition-colors group-hover:bg-[color:color-mix(in_srgb,var(--color-brand-danger)_80%,black)] group-hover:text-white group-focus-visible:ring-2 group-focus-visible:ring-brand/50"
							>
								<X size={16} aria-hidden="true" />
							</span>
						</button>
					</div>

					<div class="flex flex-1 flex-col gap-0.5 p-2.5">
						<p class="truncate text-sm font-medium text-navy" title={item.nome}>{item.nome}</p>
						<p class="text-xs text-grey">
							{formatarBytes(item.tamanho)}{#if item.paginas !== null}&nbsp;· {plural(item.paginas, 'página', 'páginas')}{/if}
						</p>
						{#if item.problema}
							<p class="mt-1 flex items-start gap-1 text-xs text-[#b42318]">
								<TriangleAlert size={13} class="mt-px shrink-0" aria-hidden="true" />
								<!-- A mensagem traz o nome do arquivo, que pode ser uma palavra só e comprida. -->
								<span class="min-w-0 [overflow-wrap:anywhere]">{item.problema}</span>
							</p>
						{/if}
					</div>

					{#if ordenavel && itens.length > 1}
						<div class="flex items-center justify-between border-t border-grey-200 px-1 py-1">
							<button
								type="button"
								data-alca
								disabled={!podeOrdenar}
								class="grid size-11 touch-none cursor-grab lg:size-8 place-items-center rounded-[var(--radius-sm)] text-grey transition-colors hover:bg-bg hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 active:cursor-grabbing disabled:opacity-40"
								aria-label="Mover {item.nome}, posição {i + 1} de {itens.length}"
								aria-describedby="{uid}-instrucoes"
								onkeydown={(e) => teclaNaAlca(e, item, i)}
							>
								<GripVertical size={16} aria-hidden="true" />
							</button>
							<div class="flex">
								<button
									type="button"
									data-foco="antes"
									disabled={!podeOrdenar || i === 0}
									class="grid size-11 place-items-center rounded-[var(--radius-sm)] text-slate lg:size-8 transition-colors hover:bg-bg hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 disabled:opacity-30"
									aria-label="Mover {item.nome} para antes"
									title="Mover para antes"
									onclick={() => moverPara(item, i, i - 1, 'antes')}
								>
									<ArrowLeft size={16} aria-hidden="true" />
								</button>
								<button
									type="button"
									data-foco="depois"
									disabled={!podeOrdenar || i === itens.length - 1}
									class="grid size-11 place-items-center rounded-[var(--radius-sm)] text-slate lg:size-8 transition-colors hover:bg-bg hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 disabled:opacity-30"
									aria-label="Mover {item.nome} para depois"
									title="Mover para depois"
									onclick={() => moverPara(item, i, i + 1, 'depois')}
								>
									<ArrowRight size={16} aria-hidden="true" />
								</button>
							</div>
						</div>
					{/if}
				</li>
			{/each}
			{#if fim}
				<li class="min-w-0">{@render fim()}</li>
			{/if}
		</ul>

		{#if arrasto?.ativo && arrastado}
			<!-- A "sombra" que segue o dedo/cursor. Sem ponteiro, para o elementFromPoint achar o cartão de baixo. -->
			<div
				class="pointer-events-none absolute left-0 top-0 z-30"
				style:width="{arrasto.largura}px"
				style:transform="translate({arrasto.x - arrasto.dx - arrasto.cx}px, {arrasto.y - arrasto.dy - arrasto.cy}px)"
				aria-hidden="true"
			>
				<div class="rotate-2 overflow-hidden rounded-[var(--radius-lg)] border border-brand/40 bg-surface shadow-xl">
					<div class="aspect-[4/5] bg-bg">
						{#if arrastado.miniatura}
							<img src={arrastado.miniatura} alt="" class="size-full object-contain p-2.5" />
						{/if}
					</div>
					<p class="truncate p-2.5 text-sm font-medium text-navy">{arrastado.nome}</p>
				</div>
			</div>
		{/if}
	</div>

	<p class="sr-only" aria-live="polite" aria-atomic="true">{anuncio}</p>
</section>
