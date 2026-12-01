<script lang="ts">
	// ARQx — JPG/PNG para PDF: uma imagem por página, na ordem da lista. As escolhas são as da
	// página: tamanho, orientação e margem. Com "Da imagem", a página é a própria imagem, e
	// orientação e margem deixam de valer (o motor ignora): somem da tela, com a explicação no lugar.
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
		{ valor: 'a4', rotulo: 'A4', detalhe: 'Folha A4 (21 × 29,7 cm)' },
		{ valor: 'carta', rotulo: 'Carta', detalhe: 'Folha Carta (21,6 × 27,9 cm)' },
		{ valor: 'imagem', rotulo: 'Da imagem', detalhe: 'Cada página do tamanho da sua imagem' }
	];
	const ORIENTACOES: OpcaoEscolha<OrientacaoPagina>[] = [
		{ valor: 'auto', rotulo: 'Automática', icone: Scan, detalhe: 'Segue o formato de cada imagem' },
		{ valor: 'retrato', rotulo: 'Retrato', icone: RectangleVertical, detalhe: 'Todas as páginas em pé' },
		{ valor: 'paisagem', rotulo: 'Paisagem', icone: RectangleHorizontal, detalhe: 'Todas as páginas deitadas' }
	];
	const MARGENS: OpcaoEscolha<MargemPagina>[] = [
		{ valor: 'nenhuma', rotulo: 'Nenhuma', detalhe: 'A imagem encosta na borda' },
		{ valor: 'pequena', rotulo: 'Pequena', detalhe: 'Uns 7 mm de branco em volta' },
		{ valor: 'grande', rotulo: 'Grande', detalhe: 'Uns 14 mm de branco em volta' }
	];

	// Margem pequena de saída: a maioria das impressoras não imprime até a borda do papel, e sem
	// margem a foto sairia cortada no papel.
	let pagina = $state<OpcoesPagina>({ tamanho: 'a4', orientacao: 'auto', margem: 'pequena' });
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
				Cada página fica do tamanho da própria imagem, sem margem. Arte exportada para impressão sai no tamanho de
				impressão.
			</p>
		{:else}
			<Escolha
				legenda="Orientação"
				opcoes={ORIENTACOES}
				bind:valor={pagina.orientacao}
				dica={pagina.orientacao === 'auto' ? 'Foto deitada vira página deitada.' : ''}
			/>
			<Escolha legenda="Margem" opcoes={MARGENS} bind:valor={pagina.margem} />
		{/if}
	{/snippet}
</Moldura>
