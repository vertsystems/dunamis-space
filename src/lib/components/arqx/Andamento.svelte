<script lang="ts">
	// ARQx — o trabalho em andamento: a barra com a porcentagem, a etapa que o motor informa e,
	// se a tela quiser, o Cancelar.
	//
	// Uso: <Andamento titulo="Juntando os PDFs" {...s.progresso} oncancelar={() => s.cancelar()} />
	// Sem total (total = 0) a barra fica em vai e vem: é o tempo de ler os arquivos e abrir o
	// motor, quando ainda não dá para dizer quanto falta.
	//
	// O leitor de tela não ouve cada ponto percentual (seria um falatório): ouve a porcentagem de
	// 25 em 25 e, antes de haver total, a etapa.
	import { Info, LoaderCircle, X } from '@lucide/svelte';
	import { Button } from '$lib/components/ui';

	let {
		titulo = 'Processando',
		feito = 0,
		total = 0,
		etapa = '',
		voltouDaAba = false,
		oncancelar
	}: {
		titulo?: string;
		feito?: number;
		total?: number;
		etapa?: string;
		/** A pessoa foi para outra aba no meio do trabalho (e o navegador pode ter pausado). */
		voltouDaAba?: boolean;
		/** Sem esta função o botão Cancelar não aparece. */
		oncancelar?: () => void;
	} = $props();

	const uid = $props.id();
	let cabeca = $state<HTMLElement>();

	// O botão que começou o trabalho sumiu da tela: o foco vem para cá (e o leitor de tela lê o título).
	$effect(() => {
		cabeca?.focus();
	});

	const indeterminado = $derived(!(total > 0));
	const pct = $derived(indeterminado ? 0 : Math.max(0, Math.min(100, Math.round((feito / total) * 100))));
	const marco = $derived(Math.floor(pct / 25) * 25);
	// A etapa costuma trazer número ("Página 3 de 120"): no modo com total, só o marco é lido.
	const anuncio = $derived(indeterminado ? `${titulo}. ${etapa}` : `${titulo}: ${marco}%`);
</script>

<section
	class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-5 shadow-xs sm:p-6"
	aria-labelledby="{uid}-titulo"
>
	<div class="flex items-center gap-3">
		<span class="grid size-11 shrink-0 place-items-center rounded-full bg-brand/10 text-[color:color-mix(in_srgb,var(--color-brand)_80%,black)]">
			<LoaderCircle size={22} class="animate-spin" aria-hidden="true" />
		</span>
		<div class="min-w-0 flex-1">
			<h2 bind:this={cabeca} id="{uid}-titulo" tabindex="-1" class="text-base font-semibold text-navy focus:outline-none">{titulo}…</h2>
			<p class="truncate text-sm text-grey" title={etapa}>{etapa || 'Preparando'}</p>
		</div>
		{#if !indeterminado}
			<span class="text-2xl font-bold tabular-nums text-navy" aria-hidden="true">{pct}%</span>
		{/if}
	</div>

	<div
		class="mt-4 h-2.5 overflow-hidden rounded-full bg-bg"
		role="progressbar"
		aria-labelledby="{uid}-titulo"
		aria-valuemin={0}
		aria-valuemax={100}
		aria-valuenow={indeterminado ? undefined : pct}
		aria-valuetext={indeterminado ? etapa || 'Preparando' : `${pct}%${etapa ? `, ${etapa}` : ''}`}
	>
		{#if indeterminado}
			<div class="vai-e-vem h-full w-1/3 rounded-full bg-[color:color-mix(in_srgb,var(--color-brand)_90%,black)]"></div>
		{:else}
			<div
				class="h-full rounded-full bg-[color:color-mix(in_srgb,var(--color-brand)_90%,black)] transition-[width] duration-300 ease-out"
				style:width="{pct}%"
			></div>
		{/if}
	</div>

	{#if voltouDaAba}
		<p class="mt-4 flex items-start gap-2 rounded-[var(--radius)] border border-brand-amber/30 bg-brand-amber/10 px-3 py-2 text-xs text-[#7a5310]" role="status">
			<Info size={15} class="mt-px shrink-0" aria-hidden="true" />
			<span>Enquanto você estava em outra aba, o navegador pode ter pausado o trabalho. Ele continua agora: fique nesta aba até terminar.</span>
		</p>
	{/if}

	<div class="mt-4 flex flex-wrap items-center justify-between gap-3">
		<!-- "Nesta aba", não só "aberta": o pdf.js desenha as páginas no ritmo do requestAnimationFrame,
		     que o navegador não chama numa aba escondida. Trocando de aba, o PDF para JPG e o nível
		     extremo do Comprimir param onde estão e só seguem quando a pessoa volta. -->
		<!-- Com o aviso âmbar na tela (a pessoa já trocou de aba), a dica cinza seria repetição. -->
		<p class="text-xs text-grey">
			{voltouDaAba
				? 'Tudo acontece aqui no seu aparelho.'
				: 'Fique nesta aba até terminar: em outra aba, o navegador pode pausar o trabalho. Tudo acontece aqui no seu aparelho.'}
		</p>
		{#if oncancelar}
			<Button variant="secondary" size="sm" class="pointer-coarse:h-11" onclick={oncancelar}>
				<X size={15} aria-hidden="true" /> Cancelar
			</Button>
		{/if}
	</div>

	<p class="sr-only" aria-live="polite" aria-atomic="true">{anuncio}</p>
</section>

<style>
	/* Sem total ainda: um pedaço da barra vai e volta, para mostrar que não travou. */
	.vai-e-vem {
		animation: vai-e-vem 1.3s ease-in-out infinite alternate;
	}
	@keyframes vai-e-vem {
		from {
			transform: translateX(-10%);
		}
		to {
			transform: translateX(210%);
		}
	}
</style>
