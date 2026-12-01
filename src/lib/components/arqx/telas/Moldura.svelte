<script lang="ts">
	// ARQx — a moldura das quatro telas. Cada tela (Juntar.svelte, Comprimir.svelte…) cria a sua
	// SessaoArqx, diz como chamar o motor e, se tiver, passa o painel de opções. O resto é igual em
	// todas e mora aqui:
	//  - vazia: a área grande para soltar ou escolher os arquivos;
	//  - com arquivos: a lista, o "Adicionar mais", as opções e o botão da ação, travado com o
	//    motivo enquanto não dá. No computador as opções ficam numa coluna à direita que acompanha
	//    a rolagem; no celular descem para baixo da lista e o botão fica preso no pé da tela;
	//  - erro: a mensagem no topo, com os arquivos ainda na lista para tentar de novo;
	//  - processando: o andamento, com Cancelar;
	//  - pronto: o resultado (Baixar, depois Finalizado, que apaga tudo desta tela).
	//
	// O motor desce sob demanda: começa a baixar quando entra o primeiro arquivo (preparar) e é
	// usado no clique. Assim o pdf-lib e o pdf.js só pesam para quem de fato usa a ferramenta.
	import { onDestroy, tick, type Snippet } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { ArrowRight, FileOutput, TriangleAlert } from '@lucide/svelte';
	import { Button } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';
	import { ferramenta as dadosDaFerramenta, type FerramentaArqx } from '$lib/arqx/ferramentas';
	import type { SessaoArqx } from '$lib/arqx/sessao.svelte';
	import type { ArquivoEntrada, ArquivoSaida, Progresso } from '$lib/arqx/tipos';
	import Andamento from '../Andamento.svelte';
	import Dropzone from '../Dropzone.svelte';
	import ListaArquivos from '../ListaArquivos.svelte';
	import Privacidade from '../Privacidade.svelte';
	import Resultado from '../Resultado.svelte';
	import { ICONE_DA_FERRAMENTA, TOM_DA_FERRAMENTA } from '../icones';
	import {
		ferramentaSugerida,
		motivoParaSair,
		resumoDaSaida,
		textoDoResultado,
		textosDaEntrada,
		tituloDoAndamento,
		type Contagem
	} from './comum';

	let {
		sessao: s,
		ferramenta: f,
		base,
		ordenavel = false,
		preparar,
		executar,
		opcoes,
		extraResultado,
		onlimpar
	}: {
		sessao: SessaoArqx;
		ferramenta: FerramentaArqx;
		/** Onde moram as ferramentas (/dtools/arqx, ou a prévia), para os links entre elas. */
		base: string;
		/** A ordem da lista vira a ordem do arquivo final (Juntar, JPG para PDF). */
		ordenavel?: boolean;
		/** Começa a baixar o motor. Chamado quando entra o primeiro arquivo. */
		preparar?: () => Promise<unknown>;
		/** Faz o trabalho. `sinal` é abortado no Cancelar e ao sair da tela. */
		executar: (entradas: ArquivoEntrada[], onProgresso: Progresso, sinal: AbortSignal) => Promise<ArquivoSaida>;
		/** O painel de opções da ferramenta (nível, qualidade, página). */
		opcoes?: Snippet;
		/** Algo a mais dentro do resultado. */
		extraResultado?: Snippet;
		/** Chamado quando o resultado deixa de valer (novo processamento, Voltar, Finalizado). */
		onlimpar?: () => void;
	} = $props();

	let raiz = $state<HTMLElement>();
	let caixaDoBotao = $state<HTMLElement>();
	let caixaDoErro = $state<HTMLElement>();
	/** Cancela o motor que aceita sinal (PDF para JPG, Comprimir entre um arquivo e outro). */
	let controle: AbortController | null = null;

	const uid = $props.id();
	const Ico = $derived(ICONE_DA_FERRAMENTA[f.id]);
	const entrada = $derived(textosDaEntrada(f.id));
	const contagem: Contagem = $derived({
		arquivos: s.validos.length,
		paginas: s.paginasTotal,
		paginasConhecidas: s.paginasConhecidas
	});
	const resumo = $derived(resumoDaSaida(f.id, contagem));
	const sugestao = $derived(
		ferramentaSugerida(
			f.id,
			s.itens.filter((i) => i.problema && !f.aceita.includes(i.tipo)).map((i) => i.tipo)
		)
	);

	// O motor começa a descer assim que a pessoa põe o primeiro arquivo: até ela conferir a lista
	// e clicar, ele já chegou. Se falhar aqui, o clique tenta de novo (ver sobDemanda).
	$effect(() => {
		if (s.itens.length && preparar) preparar().catch(() => {});
	});

	// Deu erro: o foco vai para a mensagem (o leitor de tela lê, e no celular a tela rola até ela).
	$effect(() => {
		if (s.status === 'erro' && caixaDoErro) caixaDoErro.focus();
	});

	async function processar() {
		if (!s.podeProcessar) return;
		controle?.abort();
		const c = new AbortController();
		controle = c;
		onlimpar?.();
		await s.processar((entradas, onProgresso) => executar(entradas, onProgresso, c.signal));
		if (controle === c) controle = null;
	}

	function cancelar() {
		// Primeiro a sessão (que passa a ignorar o que o motor devolver), depois o sinal.
		s.cancelar();
		controle?.abort();
		controle = null;
	}

	async function voltar() {
		s.voltar();
		onlimpar?.();
		await tick();
		caixaDoBotao?.querySelector<HTMLButtonElement>('button')?.focus();
	}

	async function finalizar() {
		s.finalizar();
		onlimpar?.();
		toast.success('Arquivos apagados desta tela.');
		// A tela voltou a ficar vazia: o foco vai para a área de escolher, pronta para o próximo.
		await tick();
		raiz?.querySelector<HTMLElement>('[data-arqx-dropzone]')?.focus();
	}

	onDestroy(() => controle?.abort());

	// A pessoa trocou de aba no meio do trabalho. O pdf.js desenha as páginas no ritmo do
	// requestAnimationFrame, que o navegador não chama em aba escondida: o PDF para JPG e o nível
	// extremo param até ela voltar. Na volta, o Andamento explica, para não parecer que travou.
	let saiuDaAba = $state(false);
	function aoMudarVisibilidade() {
		if (document.visibilityState === 'hidden' && s.status === 'processando') saiuDaAba = true;
	}
	$effect(() => {
		if (s.status !== 'processando') saiuDaAba = false;
	});

	// Saiu do dspace pela mesma aba (outro site) sem clicar em Finalizado: o navegador pode guardar
	// a página congelada, com os arquivos dentro, para o botão Voltar (bfcache). Apaga antes, como o
	// Finalizado: os dados não sairiam do aparelho, mas a promessa é "some ao sair". Só age quando a
	// página vai mesmo para esse cache; fechar ou recarregar já apagam tudo.
	function aoEsconderPagina(e: PageTransitionEvent) {
		if (!e.persisted) return;
		controle?.abort();
		controle = null;
		s.finalizar();
		onlimpar?.();
	}

	// Sair no meio do trabalho, ou com o arquivo pronto sem baixar, perde tudo: pergunta antes.
	// Fechar ou recarregar a aba (willUnload) cai na pergunta do próprio navegador.
	beforeNavigate((nav) => {
		// Sem ganho no Comprimir, o arquivo pronto é o próprio original: sair não perde nada.
		const nadaAPerder = !!s.resultado?.baixado || !!s.resultado?.compressao?.semGanho;
		const motivo = motivoParaSair(s.status, nadaAPerder);
		if (!motivo) return;
		if (nav.willUnload || !confirm(motivo)) nav.cancel();
	});

	// Enquanto processa ou mostra o resultado não há área de soltar na tela. Sem isto, um arquivo
	// solto ali seria aberto pelo navegador no lugar da página, e o trabalho se perderia.
	function segurarArquivo(e: DragEvent) {
		if (s.status !== 'processando' && s.status !== 'pronto') return;
		if (!e.dataTransfer || !Array.from(e.dataTransfer.types).includes('Files')) return;
		e.preventDefault();
		if (e.type === 'dragover') e.dataTransfer.dropEffect = 'none';
	}
</script>

<svelte:window ondragover={segurarArquivo} ondrop={segurarArquivo} onpagehide={aoEsconderPagina} />
<svelte:document onvisibilitychange={aoMudarVisibilidade} />

<div bind:this={raiz} class="space-y-4">
	<header class="flex items-start gap-3">
		<span class="grid size-10 shrink-0 place-items-center rounded-[var(--radius)] {TOM_DA_FERRAMENTA[f.id]}">
			<Ico size={20} aria-hidden="true" />
		</span>
		<div class="min-w-0">
			<h2 class="text-lg font-bold leading-tight text-navy">{f.titulo}</h2>
			<p class="mt-0.5 text-sm text-slate">{f.descricao}</p>
		</div>
	</header>

	{#if s.status === 'processando'}
		<div class="mx-auto max-w-xl pt-1">
			<Andamento
				titulo={tituloDoAndamento(f.id, s.validos.length)}
				feito={s.progresso.feito}
				total={s.progresso.total}
				etapa={s.progresso.etapa}
				voltouDaAba={saiuDaAba}
				oncancelar={cancelar}
			/>
		</div>
	{:else if s.status === 'pronto' && s.resultado}
		{@const textos = textoDoResultado(f.id, contagem, s.resultado.tipo)}
		<div class="mx-auto max-w-2xl pt-1">
			<Resultado
				resultado={s.resultado}
				titulo={textos.titulo}
				descricao={textos.descricao}
				onbaixar={() => s.baixar()}
				onfinalizar={finalizar}
				onvoltar={voltar}
				extra={extraResultado}
			/>
		</div>
	{:else if !s.itens.length}
		<Dropzone
			accept={f.accept}
			titulo={entrada.titulo}
			botao={entrada.botao}
			dica={entrada.dica}
			onarquivos={(a) => void s.adicionar(a)}
		/>
		<Privacidade compacta />
	{:else}
		<!-- pb no celular: o botão preso fica 4,75rem acima do pé da tela; sem a folga do mesmo
		     tamanho, ao rolar até o fim ele subiria por cima do resumo (sticky não reserva espaço). -->
		<div class="grid items-start gap-4 pb-[4.75rem] lg:grid-cols-[minmax(0,1fr)_18.5rem] lg:pb-0 xl:grid-cols-[minmax(0,1fr)_20rem]">
			<div class="min-w-0 space-y-3">
				{#if s.status === 'erro' && s.erro}
					<div
						bind:this={caixaDoErro}
						tabindex="-1"
						role="alert"
						class="flex items-start gap-3 rounded-[var(--radius-lg)] border border-brand-danger/30 bg-brand-danger/5 p-4 focus:outline-none"
					>
						<TriangleAlert size={20} class="mt-0.5 shrink-0 text-[#b42318]" aria-hidden="true" />
						<div class="min-w-0">
							<p class="text-sm font-semibold text-[#b42318]">Não deu certo</p>
							<p class="mt-0.5 text-sm text-navy [overflow-wrap:anywhere]">{s.erro}</p>
							<p class="mt-1.5 text-xs text-slate">Os arquivos continuam na lista. Ajuste o que a mensagem pede e tente de novo.</p>
						</div>
					</div>
				{/if}

				{#if sugestao}
					<p class="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-[var(--radius)] bg-surface px-3 py-2 text-sm text-slate shadow-xs">
						{sugestao.pergunta}
						<a
							href="{base}/{dadosDaFerramenta(sugestao.id).rota}"
							class="inline-flex items-center gap-1 font-semibold text-[color:color-mix(in_srgb,var(--color-brand)_80%,black)] hover:underline"
						>
							Use o {dadosDaFerramenta(sugestao.id).titulo} <ArrowRight size={14} aria-hidden="true" />
						</a>
					</p>
				{/if}

				<ListaArquivos
					itens={s.itens}
					{ordenavel}
					aviso={s.aviso}
					dicaOrdem={entrada.ordem || undefined}
					colunas="grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4"
					onremover={(id) => s.remover(id)}
					onmover={(de, para) => s.mover(de, para)}
					onordenar={ordenavel ? () => s.ordenarPorNome() : undefined}
					onremoverproblemas={() => s.removerComProblema()}
					onfecharaviso={() => (s.aviso = null)}
				>
					{#snippet fim()}
						<Dropzone compacta accept={f.accept} dica={entrada.dica} onarquivos={(a) => void s.adicionar(a)} />
					{/snippet}
				</ListaArquivos>
			</div>

			<!-- No celular este bloco "some" (contents): as opções e o botão viram itens da grade de
			     fora, que vai do topo da lista até o fim. É isso que deixa o botão preso no pé da
			     tela enquanto a lista rola. No computador ele é a coluna da direita, que acompanha. -->
			<div class="contents lg:sticky lg:top-[var(--ds-topbar-space)] lg:block lg:space-y-4">
				{#if opcoes}
					<section
						class="space-y-4 rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs"
						aria-label="Opções de {f.titulo}"
					>
						{@render opcoes()}
						{#if resumo}
							<p class="flex items-start gap-2 rounded-[var(--radius)] bg-bg px-3 py-2.5 text-xs text-slate">
								<FileOutput size={15} class="mt-px shrink-0 text-grey" aria-hidden="true" />
								<span>{resumo}</span>
							</p>
						{/if}
					</section>
				{:else if resumo}
					<!-- Sem opções (Juntar): só o que vai sair, sem cartão em volta de uma linha. -->
					<p class="flex items-start gap-2 rounded-[var(--radius-lg)] border border-grey-200 bg-surface px-4 py-3 text-sm text-slate shadow-xs">
						<FileOutput size={16} class="mt-0.5 shrink-0 text-grey" aria-hidden="true" />
						<span>{resumo}</span>
					</p>
				{/if}

				<!-- O pé fica acima do botão SOS do dspace (canto de baixo, à direita), não por cima dele. -->
				<div
					bind:this={caixaDoBotao}
					class="sticky bottom-[4.75rem] z-20 rounded-[var(--radius-lg)] border border-grey-200 bg-surface/95 p-3 shadow-lg backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none lg:backdrop-blur-none"
				>
					<Button
						size="lg"
						block
						disabled={!s.podeProcessar}
						aria-describedby={s.motivoBloqueio ? `${uid}-motivo` : undefined}
						onclick={processar}
					>
						<Ico size={18} aria-hidden="true" />
						{f.acao}
					</Button>
					{#if s.motivoBloqueio}
						<p id="{uid}-motivo" class="mt-2 text-center text-xs text-slate">{s.motivoBloqueio}</p>
					{/if}
				</div>
			</div>
		</div>
	{/if}
</div>
