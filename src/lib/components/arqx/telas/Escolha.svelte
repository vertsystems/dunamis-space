<script lang="ts" module>
	import type { IconeLucide } from '../icones';

	export type OpcaoEscolha<T extends string> = {
		valor: T;
		rotulo: string;
		/** Cartões: a linha que explica o efeito. Segmentos: vira a dica ao passar o mouse. */
		detalhe?: string;
		icone?: IconeLucide;
	};
</script>

<script lang="ts" generics="T extends string">
	// ARQx — escolher uma entre poucas opções (nível, qualidade, tamanho da página). Por baixo é
	// rádio de verdade: as setas do teclado andam entre as opções e o leitor de tela diz "2 de 3,
	// selecionado" sem nada a mais. O visual segue as pílulas do Cabecalho.
	//   segmentos: lado a lado, para opção de uma ou duas palavras (A4, Carta, Da imagem);
	//   cartoes: um embaixo do outro, com uma linha dizendo o que acontece (Leve, Recomendada…).
	let {
		legenda,
		opcoes,
		valor = $bindable(),
		variante = 'segmentos',
		dica = ''
	}: {
		legenda: string;
		opcoes: OpcaoEscolha<T>[];
		valor: T;
		variante?: 'segmentos' | 'cartoes';
		/** Linha pequena embaixo do grupo. */
		dica?: string;
	} = $props();

	const uid = $props.id();
	// Com ícone, o ícone vai em cima do rótulo: na coluna de opções cada segmento tem uns 80 px, e
	// "Automática" com o ícone ao lado não caberia.
	const comIcone = $derived(opcoes.some((o) => o.icone));
</script>

<fieldset class="min-w-0" aria-describedby={dica ? `${uid}-dica` : undefined}>
	<legend class="mb-2 text-sm font-semibold text-navy">{legenda}</legend>

	{#if variante === 'cartoes'}
		<div class="grid gap-2">
			{#each opcoes as o (o.valor)}
				<label
					class="group flex cursor-pointer items-start gap-3 rounded-[var(--radius)] border border-grey-200 bg-surface px-3 py-2.5 transition-colors hover:border-grey has-[:checked]:border-brand has-[:checked]:bg-brand/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/35"
				>
					<input type="radio" name={uid} value={o.valor} bind:group={valor} class="sr-only" />
					<!-- O círculo do rádio, desenhado: o de verdade fica escondido mas continua no teclado. -->
					<span
						class="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-full border-2 border-grey/60 bg-surface transition-colors group-has-[:checked]:border-[color:color-mix(in_srgb,var(--color-brand)_90%,black)]"
						aria-hidden="true"
					>
						<span
							class="size-2 rounded-full bg-[color:color-mix(in_srgb,var(--color-brand)_90%,black)] opacity-0 transition-opacity group-has-[:checked]:opacity-100"
						></span>
					</span>
					<span class="min-w-0">
						<span class="block text-sm font-semibold text-navy">{o.rotulo}</span>
						{#if o.detalhe}<span class="mt-0.5 block text-xs leading-snug text-slate">{o.detalhe}</span>{/if}
					</span>
				</label>
			{/each}
		</div>
	{:else}
		<div class="grid auto-cols-fr grid-flow-col gap-1 rounded-[var(--radius)] bg-bg p-1">
			{#each opcoes as o (o.valor)}
				{@const Ico = o.icone}
				<label
					title={o.detalhe}
					class="flex min-h-10 min-w-0 cursor-pointer items-center justify-center rounded-[calc(var(--radius)-4px)] text-center font-medium text-slate transition-colors hover:text-navy has-[:checked]:bg-surface has-[:checked]:text-navy has-[:checked]:shadow-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/35 {comIcone
						? 'flex-col gap-1 px-1 py-2 text-xs'
						: 'gap-1.5 px-1 py-1.5 text-[13px]'}"
				>
					<input type="radio" name={uid} value={o.valor} bind:group={valor} class="sr-only" />
					{#if Ico}<Ico size={17} class="shrink-0" aria-hidden="true" />{/if}
					<span class="min-w-0 leading-tight">{o.rotulo}</span>
				</label>
			{/each}
		</div>
	{/if}

	{#if dica}<p id="{uid}-dica" class="mt-1.5 text-xs text-grey">{dica}</p>{/if}
</fieldset>
