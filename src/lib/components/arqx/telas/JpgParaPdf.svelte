<script lang="ts">
	// ARQx — JPG/PNG para PDF: uma imagem por página, na ordem da lista. As escolhas são as da
	// página: tamanho, orientação e margem. O padrão é "Da imagem" com margem "Nenhuma" (pedido do
	// Bruno em 09/12/2026): a página é a própria imagem, sem branco em volta e sem cortar nada.
	// Margem pequena ou grande acrescenta o branco em volta, em qualquer tamanho. A orientação só
	// vale em A4 e Carta, onde a imagem entra inteira e centralizada; ali, sem margem, a tela avisa
	// que sobra branco quando o formato da imagem não é o da folha.
	import { onDestroy } from 'svelte';
	import { RectangleHorizontal, RectangleVertical, Scan } from '@lucide/svelte';
	import { ferramenta } from '$lib/arqx/ferramentas';
	import { SessaoArqx } from '$lib/arqx/sessao.svelte';
	import type { MargemPagina, OpcoesPagina, OrientacaoPagina, TamanhoPagina } from '$lib/arqx/tipos';
	import Escolha, { type OpcaoEscolha } from './Escolha.svelte';
	import Moldura from './Moldura.svelte';
	import { sobDemanda } from './comum';

	let { base = '/dtools/arqx' }: { base?: string } = $props();

	const sessao = new SessaoArqx('jpg-para-pdf');
	onDestroy(() => sessao.destruir());

	const motor = sobDemanda(() => import('$lib/arqx/imagensParaPdf'));

	const TAMANHOS: OpcaoEscolha<TamanhoPagina>[] = [
		{ valor: 'imagem', rotulo: 'Da imagem', detalhe: 'Cada página do tamanho da sua imagem' },
		{ valor: 'a4', rotulo: 'A4', detalhe: 'Folha A4 (21 × 29,7 cm)' },
		{ valor: 'carta', rotulo: 'Carta', detalhe: 'Folha Carta (21,6 × 27,9 cm)' }
	];
	const ORIENTACOES: OpcaoEscolha<OrientacaoPagina>[] = [
		{ valor: 'auto', rotulo: 'Automática', icone: Scan, detalhe: 'Segue o formato de cada imagem' },
		{ valor: 'retrato', rotulo: 'Retrato', icone: RectangleVertical, detalhe: 'Todas as páginas em pé' },
		{ valor: 'paisagem', rotulo: 'Paisagem', icone: RectangleHorizontal, detalhe: 'Todas as páginas deitadas' }
	];
	const MARGENS: OpcaoEscolha<MargemPagina>[] = [
		{ valor: 'nenhuma', rotulo: 'Nenhuma', detalhe: 'Sem margem' },
		{ valor: 'pequena', rotulo: 'Pequena', detalhe: 'Uns 7 mm de branco em volta' },
		{ valor: 'grande', rotulo: 'Grande', detalhe: 'Uns 14 mm de branco em volta' }
	];

	let pagina = $state<OpcoesPagina>({ tamanho: 'imagem', orientacao: 'auto', margem: 'nenhuma' });

	// Na folha (A4, Carta) a imagem entra inteira: se o formato não for o da folha, sobra branco.
	const dicaMargem = $derived(
		pagina.tamanho !== 'imagem' && pagina.margem === 'nenhuma'
			? 'Se a imagem não tiver o formato da folha, sobra branco nas bordas. Para não sobrar nada, escolha "Da imagem" no tamanho.'
			: ''
	);
</script>

<Moldura
	{sessao}
	ferramenta={ferramenta('jpg-para-pdf')}
	{base}
	ordenavel
	preparar={motor}
	executar={async (entradas, onProgresso) =>
		(await motor()).imagensParaPdf(entradas, $state.snapshot(pagina), { onProgresso })}
>
	{#snippet opcoes()}
		<Escolha legenda="Tamanho da página" opcoes={TAMANHOS} bind:valor={pagina.tamanho} />
		{#if pagina.tamanho === 'imagem'}
			<p class="rounded-[var(--radius)] bg-bg px-3 py-2.5 text-xs text-slate">
				A página é a própria imagem, sem branco e sem cortar nada. Com margem, o branco entra em volta da imagem.
			</p>
		{:else}
			<Escolha
				legenda="Orientação"
				opcoes={ORIENTACOES}
				bind:valor={pagina.orientacao}
				dica={pagina.orientacao === 'auto' ? 'Foto deitada vira página deitada.' : ''}
			/>
		{/if}
		<Escolha legenda="Margem" opcoes={MARGENS} bind:valor={pagina.margem} dica={dicaMargem} />
	{/snippet}
</Moldura>
