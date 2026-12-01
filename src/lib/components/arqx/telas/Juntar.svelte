<script lang="ts">
	// ARQx — Juntar PDF: dois ou mais PDFs viram um só, na ordem da lista. Sem opções: a única
	// escolha é a ordem, feita na própria lista (arrastar, setas ou "Ordenar por nome").
	import { onDestroy } from 'svelte';
	import { ferramenta } from '$lib/arqx/ferramentas';
	import { SessaoArqx } from '$lib/arqx/sessao.svelte';
	import Moldura from './Moldura.svelte';
	import { sobDemanda } from './comum';

	let { base = '/dtools/arqx' }: { base?: string } = $props();

	const sessao = new SessaoArqx('juntar');
	onDestroy(() => sessao.destruir());

	// O pdf-lib só desce quando alguém usa (ver Moldura: preparar).
	const motor = sobDemanda(() => import('$lib/arqx/juntar'));
</script>

<Moldura
	{sessao}
	ferramenta={ferramenta('juntar')}
	{base}
	ordenavel
	preparar={motor}
	executar={async (entradas, onProgresso) => (await motor()).juntarPdfs(entradas, { onProgresso })}
/>
