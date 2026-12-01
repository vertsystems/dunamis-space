<script lang="ts" module>
	// Só uma área por tela recebe o arquivo solto fora dela (a última montada). Sem isto, com
	// duas áreas na tela, o mesmo arquivo entraria duas vezes.
	let donoDaPagina: symbol | null = null;
</script>

<script lang="ts">
	// ARQx — onde a pessoa põe os arquivos: arrastar e soltar, clicar ou tocar para escolher,
	// Enter ou Espaço pelo teclado.
	//
	// grande (padrão): a tela vazia, antes do primeiro arquivo.
	// compacta: o quadrado "Adicionar mais", que cabe como último cartão da lista.
	//
	// Soltar o arquivo fora da área faria o navegador abrir o PDF e a tela inteira se perderia.
	// Por isso a janela toda aceita o arquivo enquanto esta área existe (paginaInteira), com um
	// aviso por cima da página. O input é limpo depois de cada escolha: escolher o mesmo arquivo
	// de novo volta a funcionar, e o input não fica segurando o arquivo depois do Finalizado.
	import { onDestroy, onMount } from 'svelte';
	import { FileUp, Plus } from '@lucide/svelte';

	let {
		accept,
		multiplo = true,
		compacta = false,
		desabilitada = false,
		titulo = 'Arraste os arquivos para cá',
		botao = 'Escolher arquivos',
		dica = '',
		rotulo = 'Adicionar mais',
		paginaInteira = true,
		onarquivos,
		class: extra = ''
	}: {
		/** Valor do accept do input (ferramenta.accept). */
		accept: string;
		multiplo?: boolean;
		compacta?: boolean;
		desabilitada?: boolean;
		/** Versão grande: o título para quem tem mouse ("Arraste os PDFs para cá"). */
		titulo?: string;
		/** Versão grande: o texto do botão. */
		botao?: string;
		/** Linha pequena embaixo ("PDF, até 200 MB cada"). */
		dica?: string;
		/** Versão compacta: o texto do quadrado. */
		rotulo?: string;
		/** Aceita o arquivo solto em qualquer lugar da página. */
		paginaInteira?: boolean;
		onarquivos: (arquivos: File[]) => void;
		class?: string;
	} = $props();

	const uid = $props.id();
	const eu = Symbol('dropzone');
	let input = $state<HTMLInputElement>();
	let zona = $state<HTMLElement>();
	/** Arrastando arquivo sobre esta área. */
	let sobre = $state(false);
	/** Arrastando arquivo em qualquer lugar da página (só o dono mostra o aviso). */
	let naPagina = $state(false);
	let relogio: ReturnType<typeof setTimeout> | undefined;

	onMount(() => {
		if (paginaInteira) donoDaPagina = eu;
	});
	onDestroy(() => {
		if (donoDaPagina === eu) donoDaPagina = null;
		clearTimeout(relogio);
	});

	function temArquivos(e: DragEvent): boolean {
		return !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
	}

	function abrir() {
		if (!desabilitada) input?.click();
	}

	function tecla(e: KeyboardEvent) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault(); // o Espaço rolaria a página
			abrir();
		}
	}

	function aoEscolher() {
		if (!input) return;
		const arquivos = Array.from(input.files ?? []);
		input.value = '';
		if (arquivos.length && !desabilitada) onarquivos(arquivos);
	}

	/** De qual área é o ponto onde o arquivo está (ou null, se fora de todas). */
	function areaDe(e: DragEvent): Element | null {
		return (e.target as Element | null)?.closest?.('[data-arqx-dropzone]') ?? null;
	}

	// O dragleave dispara a cada filho que o cursor cruza e às vezes nem dispara (Esc, saiu da
	// janela). O dragover, ao contrário, chega a cada ~50 ms enquanto o arquivo está na página:
	// quando ele para de chegar, o arrasto acabou.
	function aoArrastar(e: DragEvent) {
		if (!temArquivos(e)) return;
		e.preventDefault();
		const area = areaDe(e);
		// O cursor ("+" ou proibido) é decidido por quem recebe o arquivo naquele ponto: a área
		// debaixo do cursor ou, fora delas, a dona da página. Sem dona, ninguém recebe.
		const respondo = area === zona || (!area && (donoDaPagina === eu || donoDaPagina === null));
		if (respondo && e.dataTransfer) {
			const recebe = !desabilitada && (area === zona || (paginaInteira && donoDaPagina === eu));
			e.dataTransfer.dropEffect = recebe ? 'copy' : 'none';
		}
		sobre = !desabilitada && area === zona;
		naPagina = !desabilitada && paginaInteira && donoDaPagina === eu && !area;
		clearTimeout(relogio);
		relogio = setTimeout(() => {
			sobre = false;
			naPagina = false;
		}, 200);
	}

	function aoSoltar(e: DragEvent) {
		if (!temArquivos(e)) return;
		e.preventDefault(); // nunca deixar o navegador abrir o arquivo no lugar da tela
		clearTimeout(relogio);
		sobre = false;
		naPagina = false;
		if (desabilitada) return;
		const area = areaDe(e);
		const minha = area ? area === zona : paginaInteira && donoDaPagina === eu;
		const arquivos = Array.from(e.dataTransfer?.files ?? []);
		if (minha && arquivos.length) onarquivos(arquivos);
	}
</script>

<svelte:window ondragenter={aoArrastar} ondragover={aoArrastar} ondrop={aoSoltar} />

<input
	bind:this={input}
	id="{uid}-input"
	type="file"
	class="sr-only"
	tabindex="-1"
	aria-hidden="true"
	{accept}
	multiple={multiplo}
	onchange={aoEscolher}
/>

{#if compacta}
	<div
		bind:this={zona}
		data-arqx-dropzone
		role="button"
		tabindex={desabilitada ? -1 : 0}
		aria-disabled={desabilitada || undefined}
		aria-describedby={dica ? `${uid}-dica` : undefined}
		onclick={abrir}
		onkeydown={tecla}
		class="flex h-full min-h-[136px] cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-lg)] border-2 border-dashed p-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus-visible:ring-offset-2 focus-visible:ring-offset-bg {sobre
			? 'border-brand bg-brand/5 text-navy'
			: 'border-grey-200 bg-surface/60 text-slate hover:border-brand/50 hover:bg-brand/[0.03] hover:text-navy'} {desabilitada
			? 'pointer-events-none opacity-50'
			: ''} {extra}"
	>
		<span class="grid size-10 place-items-center rounded-full bg-brand/10 text-[color:color-mix(in_srgb,var(--color-brand)_80%,black)]">
			<Plus size={20} aria-hidden="true" />
		</span>
		<span class="text-sm font-semibold">{sobre ? 'Pode soltar' : rotulo}</span>
		<span class="text-xs text-grey pointer-coarse:hidden">ou arraste para cá</span>
		{#if dica}<span id="{uid}-dica" class="sr-only">{dica}</span>{/if}
	</div>
{:else}
	<div
		bind:this={zona}
		data-arqx-dropzone
		role="button"
		tabindex={desabilitada ? -1 : 0}
		aria-disabled={desabilitada || undefined}
		aria-describedby={dica ? `${uid}-dica` : undefined}
		onclick={abrir}
		onkeydown={tecla}
		class="group flex cursor-pointer flex-col items-center justify-center gap-3 rounded-[var(--radius-xl)] border-2 border-dashed px-6 py-12 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus-visible:ring-offset-2 focus-visible:ring-offset-bg sm:py-16 {sobre
			? 'border-brand bg-brand/5'
			: 'border-grey-200 bg-surface hover:border-brand/50 hover:bg-brand/[0.03]'} {desabilitada
			? 'pointer-events-none opacity-50'
			: ''} {extra}"
	>
		<span
			class="grid size-16 place-items-center rounded-full bg-brand/10 text-[color:color-mix(in_srgb,var(--color-brand)_80%,black)] transition-transform duration-150 {sobre
				? 'scale-110'
				: ''}"
		>
			<FileUp size={30} aria-hidden="true" />
		</span>
		<!-- Com mouse: "Arraste… ou [Escolher]". No toque não existe arrastar: fica só o botão. -->
		<p class="text-base font-semibold text-navy pointer-coarse:hidden">{sobre ? 'Pode soltar' : titulo}</p>
		<p class="-my-1 text-xs text-grey pointer-coarse:hidden" aria-hidden="true">ou</p>
		<span
			class="inline-flex h-11 items-center gap-2 rounded-[var(--radius)] bg-[color:color-mix(in_srgb,var(--color-brand)_90%,black)] px-5 text-sm font-semibold text-white shadow-[0_2px_10px_-2px_color-mix(in_srgb,var(--color-brand)_55%,transparent)] transition-all group-hover:brightness-[1.07]"
		>
			{botao}
		</span>
		{#if dica}<p id="{uid}-dica" class="text-xs text-grey">{dica}</p>{/if}
	</div>
{/if}

{#if naPagina}
	<div class="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-navy/25 p-6 backdrop-blur-[2px]" aria-hidden="true">
		<div
			class="flex flex-col items-center gap-3 rounded-[var(--radius-2xl)] border-2 border-dashed border-brand bg-surface px-10 py-8 text-center shadow-xl"
		>
			<span class="grid size-14 place-items-center rounded-full bg-brand/10 text-[color:color-mix(in_srgb,var(--color-brand)_80%,black)]">
				<FileUp size={26} />
			</span>
			<p class="text-base font-semibold text-navy">Solte para adicionar</p>
		</div>
	</div>
{/if}
