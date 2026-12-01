<script lang="ts">
	// ARQx — Comprimir PDF. Escolhe-se o nível (a recomendada já vem marcada). Aceita vários PDFs:
	// eles passam um por um pelo motor e saem num ZIP, com o antes e depois de cada um
	// (comprimirVarios.ts). Com um PDF só, sai o próprio PDF.
	//
	// O texto sobre o texto selecionável segue o que o motor devolveu (textoPreservado), não o
	// nível escolhido: na extrema ele pode devolver a versão recomendada, que manteve o texto.
	import { onDestroy } from 'svelte';
	import { ArrowRight, Image, TriangleAlert } from '@lucide/svelte';
	import { Badge } from '$lib/components/ui';
	import { formatarBytes } from '$lib/arqx/arquivos';
	import { ferramenta } from '$lib/arqx/ferramentas';
	import { economia, SessaoArqx } from '$lib/arqx/sessao.svelte';
	import type { NivelCompressao } from '$lib/arqx/tipos';
	import Escolha, { type OpcaoEscolha } from './Escolha.svelte';
	import Moldura from './Moldura.svelte';
	import { sobDemanda } from './comum';
	import type { DetalheCompressao } from './comprimirVarios';

	let { base = '/dtools/arqx' }: { base?: string } = $props();

	const sessao = new SessaoArqx('comprimir');
	onDestroy(() => sessao.destruir());

	const motor = sobDemanda(() => Promise.all([import('$lib/arqx/comprimir'), import('./comprimirVarios')]));

	const NIVEIS: OpcaoEscolha<NivelCompressao>[] = [
		{ valor: 'leve', rotulo: 'Leve', detalhe: 'Tira o que sobra, sem mexer no texto nem nas imagens.' },
		{ valor: 'recomendada', rotulo: 'Recomendada', detalhe: 'Reduz as fotos e mantém o texto. Boa para e-mail e WhatsApp.' },
		{ valor: 'extrema', rotulo: 'Extrema', detalhe: 'O menor arquivo, mas o texto deixa de ser selecionável.' }
	];
	let nivel = $state<NivelCompressao>('recomendada');

	/** Como ficou cada PDF, para a lista do resultado quando são vários. */
	let detalhes = $state<DetalheCompressao[]>([]);
</script>

<Moldura
	{sessao}
	ferramenta={ferramenta('comprimir')}
	{base}
	preparar={motor}
	executar={async (entradas, onProgresso, sinal) => {
		const escolhido = nivel;
		const [{ comprimirPdf }, { comprimirVarios }] = await motor();
		const r = await comprimirVarios(entradas, escolhido, comprimirPdf, { onProgresso, sinal });
		// Rodada cancelada que termina atrasada não escreve por cima da lista da rodada nova.
		if (!sinal.aborted) detalhes = r.detalhes;
		return r;
	}}
	onlimpar={() => (detalhes = [])}
>
	{#snippet opcoes()}
		<Escolha legenda="Quanto comprimir" variante="cartoes" opcoes={NIVEIS} bind:valor={nivel} />
	{/snippet}

	{#snippet extraResultado()}
		{#if detalhes.length > 1}
			<section class="mx-auto mt-5 max-w-md" aria-label="Arquivo por arquivo">
				<h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-grey">Arquivo por arquivo</h3>
				<ul class="divide-y divide-grey-200 rounded-[var(--radius)] border border-grey-200">
					{#each detalhes as d, i (i)}
						{@const g = economia(d)}
						<li class="px-3 py-2">
							<div class="flex items-start gap-2">
								<!-- Duas linhas: no celular não dá para passar o mouse e ler o nome inteiro. -->
								<p class="line-clamp-2 min-w-0 flex-1 text-sm text-navy [overflow-wrap:anywhere]" title={d.nome}>{d.nome}</p>
								<Badge tone={d.semGanho ? 'neutral' : 'success'} class="shrink-0">{d.semGanho ? 'Já estava enxuto' : g.rotulo}</Badge>
							</div>
							<p class="mt-0.5 flex items-center gap-1 text-xs tabular-nums text-grey">
								{formatarBytes(d.original)}
								{#if !d.semGanho}
									<ArrowRight size={12} aria-hidden="true" /><span class="sr-only">para</span>
									{formatarBytes(d.final)}
								{/if}
							</p>
							{#if !d.textoPreservado && !d.semGanho}
								<p class="mt-1 flex items-start gap-1 text-xs text-slate">
									<Image size={13} class="mt-px shrink-0" aria-hidden="true" />
									<span>As páginas viraram imagem: o texto não dá mais para selecionar.</span>
								</p>
							{/if}
							{#if d.aviso}
								<p class="mt-1 flex items-start gap-1 text-xs text-[#7a5310]">
									<TriangleAlert size={13} class="mt-px shrink-0" aria-hidden="true" />
									<span>{d.aviso}</span>
								</p>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/snippet}
</Moldura>
