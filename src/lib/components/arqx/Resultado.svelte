<script lang="ts">
	// ARQx — o arquivo pronto. Dois passos, nessa ordem:
	//  1. Baixar (botão principal). "Voltar e ajustar" descarta só o resultado e volta para a lista.
	//  2. Depois de baixar, o Finalizado ganha o destaque: ele apaga os arquivos desta tela.
	// No Comprimir mostra antes → depois e quanto diminuiu. Quando não deu para diminuir, diz
	// isso com todas as letras (e troca o título que a tela mandou, que costuma ser de sucesso):
	// o arquivo é o mesmo que entrou, então o Finalizado vem direto e baixar fica opcional.
	import { tick, type Snippet } from 'svelte';
	import { ArrowRight, CircleCheckBig, Download, Info, TriangleAlert, Undo2 } from '@lucide/svelte';
	import { Badge, Button } from '$lib/components/ui';
	import { formatarBytes } from '$lib/arqx/arquivos';
	import { economia, type ResultadoArqx } from '$lib/arqx/sessao.svelte';
	import { formatoDaSaida, iconeDaSaida } from './icones';

	let {
		resultado,
		titulo = 'Pronto',
		descricao = '',
		onbaixar,
		onfinalizar,
		onvoltar,
		extra
	}: {
		resultado: Pick<ResultadoArqx, 'nome' | 'tamanho' | 'tipo' | 'baixado' | 'compressao'> & { aviso?: string | null };
		/** Ex.: "Os PDFs viraram um só". */
		titulo?: string;
		/** Ex.: "12 páginas, uma imagem por página, dentro de um ZIP". */
		descricao?: string;
		onbaixar: () => void;
		onfinalizar: () => void;
		onvoltar: () => void;
		/** Algo a mais antes dos botões (o Comprimir com vários PDFs mostra arquivo por arquivo). */
		extra?: Snippet;
	} = $props();

	const uid = $props.id();
	let secao = $state<HTMLElement>();
	let cabeca = $state<HTMLElement>();

	const Ico = $derived(iconeDaSaida(resultado.tipo));
	const formato = $derived(formatoDaSaida(resultado.tipo));
	const c = $derived(resultado.compressao);
	const ganho = $derived(c ? economia(c) : null);
	const semGanho = $derived(!!c?.semGanho);
	// Comprimir com vários PDFs: o ZIP traz todos, e o texto sem ganho vai para o plural.
	const varios = $derived(resultado.tipo === 'application/zip');

	// O botão que a pessoa clicou sumiu (virou esta tela): o foco vem para o título, e o leitor
	// de tela lê o título. No celular, isso também rola a tela até o resultado.
	$effect(() => {
		cabeca?.focus();
	});

	async function baixar() {
		const primeira = !resultado.baixado;
		onbaixar();
		if (!primeira) return;
		// O Baixar dá lugar ao Finalizado: o foco vai junto, que é o próximo passo.
		await tick();
		secao?.querySelector<HTMLElement>('[data-finalizado]')?.focus();
	}
</script>

<section
	bind:this={secao}
	class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-5 shadow-xs sm:p-7"
	aria-labelledby="{uid}-titulo"
>
	<div class="flex flex-col items-center text-center">
		{#if semGanho}
			<span class="grid size-14 place-items-center rounded-full bg-brand-amber/15 text-[#7a5310]">
				<Info size={28} aria-hidden="true" />
			</span>
		{:else}
			<span class="grid size-14 place-items-center rounded-full bg-brand-green/12 text-[#067647]">
				<CircleCheckBig size={28} aria-hidden="true" />
			</span>
		{/if}
		<h2 bind:this={cabeca} id="{uid}-titulo" tabindex="-1" class="mt-3 text-lg font-bold text-navy focus:outline-none">
			{semGanho ? (varios ? 'Estes PDFs já estavam enxutos' : 'Este PDF já estava enxuto') : titulo}
		</h2>
		{#if descricao && !semGanho}<p class="mt-1 max-w-md text-sm text-slate">{descricao}</p>{/if}
	</div>

	<div class="mx-auto mt-5 flex max-w-md items-center gap-3 rounded-[var(--radius)] border border-grey-200 bg-bg/60 p-3">
		<span class="grid size-11 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-surface text-slate shadow-xs">
			<Ico size={22} aria-hidden="true" />
		</span>
		<div class="min-w-0 flex-1">
			<!-- Duas linhas, não uma: no celular não há como passar o mouse para ler o nome inteiro. -->
			<p class="line-clamp-2 text-sm font-semibold text-navy [overflow-wrap:anywhere]" title={resultado.nome}>{resultado.nome}</p>
			<p class="text-xs text-grey">{formato} · {formatarBytes(resultado.tamanho)}</p>
		</div>
	</div>

	{#if c && ganho}
		{#if c.semGanho}
			<div class="mx-auto mt-4 flex max-w-md items-start gap-2 rounded-[var(--radius)] border border-brand-amber/30 bg-brand-amber/10 px-3 py-2.5 text-sm text-[#7a5310]">
				<Info size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
				<p>
					{#if varios}
						Não deu para diminuir sem estragar a qualidade, então os PDFs continuam iguais aos que você mandou
						({formatarBytes(c.original)} no total). Se precisar deles menores, volte e tente um nível mais forte.
					{:else}
						Não deu para diminuir sem estragar a qualidade, então o arquivo continua igual ao que você mandou
						({formatarBytes(c.original)}). Se precisar dele menor, volte e tente um nível mais forte.
					{/if}
				</p>
			</div>
		{:else}
			<div class="mx-auto mt-4 flex max-w-md flex-wrap items-center justify-center gap-x-4 gap-y-2">
				<div class="text-center">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-grey">Antes</p>
					<p class="text-base font-semibold tabular-nums text-slate">{formatarBytes(c.original)}</p>
				</div>
				<ArrowRight size={18} class="text-grey" aria-hidden="true" />
				<div class="text-center">
					<p class="text-[11px] font-semibold uppercase tracking-wide text-grey">Depois</p>
					<p class="text-base font-bold tabular-nums text-navy">{formatarBytes(c.final)}</p>
				</div>
				<Badge tone="success" class="text-sm">{ganho.rotulo}</Badge>
			</div>
		{/if}
		{#if !c.textoPreservado && !c.semGanho}
			<p class="mx-auto mt-3 max-w-md text-center text-xs text-grey">
				<!-- Com vários, o motor pode ter mantido o texto em uns e não em outros (na extrema ele
				     fica com a versão menor de cada um): quem diz qual é qual é a lista de cada arquivo. -->
				{varios
					? 'Nos PDFs marcados abaixo, as páginas viraram imagem: o texto deles não dá mais para selecionar nem copiar.'
					: 'As páginas viraram imagem: o texto deste PDF não dá mais para selecionar nem copiar.'}
			</p>
		{/if}
	{/if}

	{#if resultado.aviso}
		<div class="mx-auto mt-4 flex max-w-md items-start gap-2 rounded-[var(--radius)] border border-brand-amber/30 bg-brand-amber/10 px-3 py-2.5 text-sm text-[#7a5310]">
			<TriangleAlert size={16} class="mt-0.5 shrink-0" aria-hidden="true" />
			<p>{resultado.aviso}</p>
		</div>
	{/if}

	{@render extra?.()}

	{#if semGanho && !resultado.baixado}
		<!-- Sem ganho, o arquivo pronto é o mesmo que a pessoa já tem: baixar seria criar uma cópia.
		     O Finalizado vem direto; baixar fica como opção, para quem quiser assim mesmo. -->
		<div class="mx-auto mt-6 max-w-md rounded-[var(--radius-lg)] border border-brand-green/30 bg-brand-green/8 p-4 text-center">
			<p id="{uid}-finalizar" class="text-sm text-navy">
				<strong>Não precisa baixar:</strong>
				{varios ? 'os PDFs que você tem já estão' : 'o PDF que você tem já está'} no menor tamanho. Clique em Finalizado para
				apagar os arquivos desta tela.
			</p>
			<Button
				variant="success"
				size="lg"
				class="mt-3 w-full sm:w-auto"
				data-finalizado
				aria-describedby="{uid}-finalizar"
				onclick={onfinalizar}
			>
				<CircleCheckBig size={18} aria-hidden="true" /> Finalizado
			</Button>
		</div>
		<div class="mt-3 flex flex-wrap justify-center gap-1">
			<Button variant="ghost" size="sm" class="pointer-coarse:h-11" onclick={baixar}>
				<Download size={15} aria-hidden="true" /> Baixar mesmo assim
			</Button>
			<Button variant="ghost" size="sm" class="pointer-coarse:h-11" onclick={onvoltar}>
				<Undo2 size={15} aria-hidden="true" /> Voltar e ajustar
			</Button>
		</div>
	{:else if !resultado.baixado}
		<div class="mt-6 flex flex-col-reverse items-stretch justify-center gap-2 sm:flex-row sm:items-center">
			<Button variant="ghost" onclick={onvoltar}>
				<Undo2 size={16} aria-hidden="true" /> Voltar e ajustar
			</Button>
			<Button size="lg" onclick={baixar}>
				<Download size={18} aria-hidden="true" /> Baixar {formato}
			</Button>
		</div>
	{:else}
		<div class="mx-auto mt-6 max-w-md rounded-[var(--radius-lg)] border border-brand-green/30 bg-brand-green/8 p-4 text-center">
			<p id="{uid}-finalizar" class="text-sm text-navy">
				<strong>Já baixou?</strong> Clique em Finalizado para apagar os arquivos desta tela. O que você baixou continua no seu aparelho.
			</p>
			<Button
				variant="success"
				size="lg"
				class="mt-3 w-full sm:w-auto"
				data-finalizado
				aria-describedby="{uid}-finalizar"
				onclick={onfinalizar}
			>
				<CircleCheckBig size={18} aria-hidden="true" /> Finalizado
			</Button>
		</div>
		<div class="mt-3 flex flex-wrap justify-center gap-1">
			<Button variant="ghost" size="sm" class="pointer-coarse:h-11" onclick={baixar}>
				<Download size={15} aria-hidden="true" /> Baixar de novo
			</Button>
			<Button variant="ghost" size="sm" class="pointer-coarse:h-11" onclick={onvoltar}>
				<Undo2 size={15} aria-hidden="true" /> Voltar e ajustar
			</Button>
		</div>
	{/if}
</section>
