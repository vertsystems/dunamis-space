<script lang="ts">
	// ARQx — PDF para JPG: cada página vira uma imagem. Uma página no total sai como .jpg; mais de
	// uma saem num ZIP (o resumo avisa antes, para o .zip não parecer erro). A escolha é a
	// qualidade: normal para tela e WhatsApp, alta para imprimir.
	import { onDestroy } from 'svelte';
	import { ferramenta } from '$lib/arqx/ferramentas';
	import { SessaoArqx } from '$lib/arqx/sessao.svelte';
	import type { QualidadeJpg } from '$lib/arqx/tipos';
	import Escolha, { type OpcaoEscolha } from './Escolha.svelte';
	import Moldura from './Moldura.svelte';
	import { sobDemanda } from './comum';

	let { base = '/dtools/arqx' }: { base?: string } = $props();

	const sessao = new SessaoArqx('pdf-para-jpg');
	onDestroy(() => sessao.destruir());

	const motor = sobDemanda(() => import('$lib/arqx/pdfParaJpg'));

	const QUALIDADES: OpcaoEscolha<QualidadeJpg>[] = [
		{ valor: 'normal', rotulo: 'Normal', detalhe: 'Para ver na tela e mandar no WhatsApp.' },
		{ valor: 'alta', rotulo: 'Alta', detalhe: 'Para imprimir. As imagens ficam bem maiores.' }
	];
	let qualidade = $state<QualidadeJpg>('normal');
</script>

<Moldura
	{sessao}
	ferramenta={ferramenta('pdf-para-jpg')}
	{base}
	preparar={motor}
	executar={async (entradas, onProgresso, sinal) =>
		(await motor()).pdfParaJpg(entradas, qualidade, { onProgresso, sinal })}
>
	{#snippet opcoes()}
		<Escolha legenda="Qualidade" variante="cartoes" opcoes={QUALIDADES} bind:valor={qualidade} />
	{/snippet}
</Moldura>
