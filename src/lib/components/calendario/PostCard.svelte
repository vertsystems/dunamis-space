<script lang="ts">
	// Card de um conteúdo no calendário: título, status (com a bolinha que avança
	// para o próximo), horário, tipos, cliente e excluir.
	//
	// Dois tamanhos, pela largura da tela: no computador (lg+) ele mora na célula
	// estreita da grade do mês/semana e fica compacto; abaixo de lg ele aparece em
	// lista (agenda do dia e semana em coluna), com folga e texto maior. Todo texto
	// tem no mínimo 12px: o título vai sozinho na primeira linha (antes dividia a
	// linha com o horário e virava "D…" na célula de 1024px).
	import { toneClasses } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
	import {
		conteudoTipoLabel,
		conteudoStatusLabel,
		conteudoStatusTone,
		conteudoStatusFundo,
		proximoPassoPublicacao
	} from '$lib/conteudo';

	let {
		conteudo: c,
		/** Mostra o nome do cliente (só quando a tela não está filtrada por um). */
		mostrarCliente = false,
		onAbrir,
		onExcluir,
		onStatus,
		onDragStart,
		onDragEnd
	}: {
		conteudo: Record<string, any>;
		mostrarCliente?: boolean;
		onAbrir: () => void;
		onExcluir: (e: Event) => void;
		onStatus: (status: string, e: Event) => void;
		onDragStart: (e: DragEvent) => void;
		onDragEnd: () => void;
	} = $props();

	const titulo = $derived(c.titulo ?? conteudoTipoLabel(c.tipo));
	const tipos = $derived<string[]>(c.tipos?.length ? c.tipos : c.tipo ? [c.tipo] : []);
	// Tipos em texto corrido ("Feed · Story"): ocupa uma linha só, onde as
	// pílulas de antes quebravam em duas na célula estreita.
	const tiposTexto = $derived(tipos.map(conteudoTipoLabel).join(' · '));
	const proximo = $derived(proximoPassoPublicacao(c.status));
	// O card inteiro veste a cor do status, bem lavada.
	const fundo = $derived(conteudoStatusFundo(c.status));
	const cliente = $derived(mostrarCliente && c.cliente_nome ? (c.cliente_nome as string) : '');
</script>

<div
	role="button"
	tabindex="0"
	draggable="true"
	ondragstart={onDragStart}
	ondragend={onDragEnd}
	onclick={(e) => {
		e.stopPropagation();
		onAbrir();
	}}
	onkeydown={(e) => {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			onAbrir();
		}
	}}
	title={`${titulo} · ${conteudoStatusLabel(c.status)}${c.cliente_nome ? ' · ' + c.cliente_nome : ''}`}
	class="relative flex w-full min-w-0 cursor-grab flex-col gap-0.5 rounded-[var(--radius-sm)] border px-1 py-1 text-left transition-colors active:cursor-grabbing max-lg:gap-1 max-lg:rounded-[var(--radius)] max-lg:px-3 max-lg:py-2 {fundo}"
>
	<span
		class="truncate text-xs font-semibold leading-tight text-navy-900 max-lg:text-sm max-lg:leading-snug lg:max-xl:pointer-fine:pr-4"
		>{titulo}</span
	>
	<span class="flex min-w-0 items-center gap-1 max-lg:gap-1.5">
		<span
			class="min-w-0 truncate rounded-full px-1 py-px text-xs font-medium leading-tight max-lg:px-1.5 {toneClasses[
				conteudoStatusTone(c.status)
			]}">{conteudoStatusLabel(c.status)}</span
		>
		<!-- Um clique = um degrau: Programar → Programado → Publicado.
		     Com mouse a bolinha tem 12px e o ::after invisível leva o alvo a 28px
		     (errar a mira abria o modal). Abaixo de lg ela vira uma pílula com o
		     destino escrito ("→ Programado"): no toque não há title para explicar
		     a bolinha. Ela fica encostada à direita, longe do meio do card: com
		     44px de alvo (toque) colada no selo, o toque no meio do card, que era
		     para abrir o post, caía nela e trocava o status. A margem negativa
		     impede que o alvo estique a linha do card.
		     Computador compacto (1024–1279) com mouse: a bolinha sobe para o canto de
		     cima e o selo fica com a linha toda; no card de ~80px, dividindo a linha,
		     "Programado" virava "Progra…". -->
		{#if proximo}
			<button
				type="button"
				onclick={(e) => onStatus(proximo.valor, e)}
				title="Marcar como {proximo.label}"
				aria-label="Marcar como {proximo.label}"
				class="relative flex shrink-0 items-center after:absolute after:-inset-2 after:content-[''] pointer-coarse:-my-3.5 pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:after:hidden max-lg:ml-auto max-lg:justify-end lg:max-xl:pointer-fine:absolute lg:max-xl:pointer-fine:top-1 lg:max-xl:pointer-fine:right-1"
			>
				<span
					class="flex items-center gap-1.5 max-lg:rounded-full max-lg:border max-lg:border-grey-200 max-lg:bg-surface max-lg:py-0.5 max-lg:pl-1 max-lg:pr-2"
				>
					<span class="block size-3 shrink-0 rounded-full border transition-colors {proximo.classe}"></span>
					<span class="text-xs font-medium leading-tight text-slate lg:hidden" aria-hidden="true"
						>→ {proximo.label}</span
					>
				</span>
			</button>
		{/if}
	</span>
	<!-- A última linha deixa lugar para a lixeira (só aparece com mouse). -->
	<span
		class="truncate text-xs leading-tight text-slate max-lg:pointer-fine:pr-8 {cliente
			? ''
			: 'lg:pointer-fine:pr-5'}"
	>
		<span class="font-medium tabular-nums text-brand">{c.hora}</span>{#if tiposTexto}{' · ' +
				tiposTexto}{/if}{#if cliente}<span class="lg:hidden">{' · ' + cliente}</span>{/if}
	</span>
	{#if cliente}
		<!-- No computador o cliente ganha linha própria; abaixo de lg ele já foi
		     junto do horário, onde sobra largura. -->
		<span class="flex min-w-0 items-center gap-1 text-xs leading-tight text-grey pointer-fine:pr-5 max-lg:hidden">
			<Icon name="building" size={11} class="shrink-0" /><span class="truncate">{cliente}</span>
		</span>
	{/if}
	<!-- Excluir pelo card só com mouse: no toque, um ícone de 16px dentro do card
	     (sem confirmação) apaga um post por engano ao rolar a lista. No celular e
	     no tablet o excluir fica dentro do post aberto, no rodapé do formulário. -->
	<button
		type="button"
		onclick={onExcluir}
		title="Excluir conteúdo"
		aria-label="Excluir conteúdo"
		class="absolute bottom-1 right-1 grid size-4 place-items-center rounded-full bg-brand-danger/15 text-brand-danger transition-colors hover:bg-brand-danger hover:text-white pointer-coarse:hidden max-lg:bottom-2 max-lg:right-2 max-lg:size-6"
	><Icon name="trash" size={10} /></button>
</div>
