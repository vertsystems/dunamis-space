<script lang="ts" module>
	export type DropdownItem = {
		label: string;
		icon?: string;
		onSelect: () => void;
		danger?: boolean;
	};
</script>

<script lang="ts">
	// Menu de ações acessível (teclado, foco, posicionamento, click-outside) sobre Bits UI.
	import type { Snippet } from 'svelte';
	import { DropdownMenu } from 'bits-ui';
	import Icon from '$lib/components/Icon.svelte';

	let {
		items,
		align = 'end',
		triggerClass = '',
		contentClass = '',
		trigger
	}: {
		items: DropdownItem[];
		align?: 'start' | 'center' | 'end';
		triggerClass?: string;
		/** Classes extras da lista. Ex.: `max-md:w-[var(--bits-dropdown-menu-anchor-width)]` deixa a
		 *  lista com a largura do gatilho no celular (gatilho de largura toda). */
		contentClass?: string;
		/** conteúdo do gatilho (renderizado dentro do botão do menu) */
		trigger: Snippet;
	} = $props();
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger class={triggerClass}>
		{@render trigger()}
	</DropdownMenu.Trigger>
	<DropdownMenu.Portal>
		<!-- collisionPadding: o menu desvia da borda da tela (e não cola nela) no
		     celular. Largura e altura limitadas ao que sobra da tela; passando
		     disso, rola por dentro. As variáveis do bits-ui para este menu têm o
		     prefixo --bits-dropdown-menu- (com --bits-menu- a altura não era limitada). -->
		<DropdownMenu.Content
			{align}
			sideOffset={6}
			collisionPadding={8}
			class="z-50 max-h-[var(--bits-dropdown-menu-content-available-height)] min-w-44 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-1 shadow-lg focus:outline-none {contentClass}"
		>
			{#each items as it (it.label)}
				<DropdownMenu.Item
					onSelect={it.onSelect}
					class="flex w-full cursor-pointer select-none items-center gap-2 rounded-[var(--radius)] px-3 py-2 text-left text-sm transition-colors focus:outline-none pointer-coarse:min-h-11 {it.danger
						? 'text-brand-danger data-[highlighted]:bg-brand-danger/10'
						: 'text-navy data-[highlighted]:bg-bg'}"
				>
					{#if it.icon}<Icon name={it.icon} size={15} />{/if}
					{it.label}
				</DropdownMenu.Item>
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
