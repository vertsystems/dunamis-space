<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import { fade, fly, scale } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import Icon from '$lib/components/Icon.svelte';
	import { travarRolagem } from '$lib/travaRolagem';

	let {
		open = false,
		title = '',
		subtitle = '',
		size = 'md',
		onClose,
		children,
		rodape
	}: {
		open?: boolean;
		title?: string;
		subtitle?: string;
		size?: 'sm' | 'md' | 'lg' | 'xl';
		onClose: () => void;
		children: Snippet;
		/** Botões do pé, fora da área que rola: ficam sempre à vista, inclusive no
		 *  celular com o teclado aberto. Formulários com FormShell não precisam
		 *  disto — o rodapé deles já gruda no pé do modal no celular. */
		rodape?: Snippet;
	} = $props();

	// Só a partir do tablet: no celular a folha ocupa a largura toda.
	const maxW = { sm: 'md:max-w-sm', md: 'md:max-w-lg', lg: 'md:max-w-2xl', xl: 'md:max-w-7xl' };

	const FOCAVEIS =
		'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

	let dialogEl = $state<HTMLElement | null>(null);
	let gatilho: HTMLElement | null = null; // elemento focado antes de abrir
	let snapshot: string | null = null; // estado do form ao abrir (p/ detectar edição)

	// Ao abrir: guarda o gatilho e move o foco para o diálogo. Ao fechar: devolve.
	$effect(() => {
		if (open) {
			gatilho = document.activeElement as HTMLElement | null;
			tick().then(() => {
				// preventScroll: focar a caixa fazia o véu (que rola no tablet e no
				// computador) rolar para mostrar o diálogo inteiro, e um modal mais
				// alto que a tela abria com o título e o X cortados lá em cima.
				dialogEl?.focus({ preventScroll: true });
				if (dialogEl?.parentElement) dialogEl.parentElement.scrollTop = 0;
				snapshot = serializarForm();
			});
		} else if (gatilho) {
			gatilho.focus();
			gatilho = null;
			snapshot = null;
		}
	});

	// Trava a rolagem do fundo enquanto o modal está aberto. Antes, rolar dentro de
	// um modal longo fazia a página atrás deslizar e perder a posição na lista.
	// A contagem fica em $lib/travaRolagem: com dois modais no ar (agenda do dia →
	// editar post, no calendário), cada um guardar e devolver o overflow deixava a
	// página travada depois que os dois fechavam.
	$effect(() => {
		if (!open) return;
		return travarRolagem();
	});

	// --- Proteção contra descarte acidental do que foi digitado ---
	// Os formulários de criação não têm auto-save: um clique fora ou um Esc jogava
	// fora uma legenda inteira sem confirmação nem rascunho.
	function serializarForm(): string | null {
		const form = dialogEl?.querySelector('form');
		if (!form) return null;
		return [...new FormData(form).entries()]
			.map(([k, v]) => `${k}=${typeof v === 'string' ? v : v.name}`)
			.join('&');
	}

	function temAlteracoes(): boolean {
		if (snapshot === null) return false;
		const atual = serializarForm();
		return atual !== null && atual !== snapshot;
	}

	function tentarFechar() {
		if (temAlteracoes() && !confirm('Você tem alterações não salvas. Descartar?')) return;
		onClose();
	}

	// No celular o modal é uma folha que sobe do pé da tela; no tablet e no
	// computador segue o diálogo central que cresce de leve. A escolha é feita na
	// hora de abrir (a largura não muda com o modal aberto, na prática).
	function entrada(node: Element) {
		return matchMedia('(max-width: 767.98px)').matches
			? fly(node, { y: 56, duration: 220, easing: cubicOut })
			: scale(node, { start: 0.96, opacity: 0, duration: 200, easing: cubicOut });
	}

	function focaveis(): HTMLElement[] {
		if (!dialogEl) return [];
		return [...dialogEl.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((el) => el.offsetParent !== null);
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			tentarFechar();
			return;
		}
		if (e.key !== 'Tab') return;
		// Focus-trap: mantém o Tab circulando dentro do diálogo.
		const f = focaveis();
		if (f.length === 0) {
			e.preventDefault();
			dialogEl?.focus();
			return;
		}
		const primeiro = f[0];
		const ultimo = f[f.length - 1];
		const ativo = document.activeElement;
		if (e.shiftKey && (ativo === primeiro || ativo === dialogEl)) {
			e.preventDefault();
			ultimo.focus();
		} else if (!e.shiftKey && ativo === ultimo) {
			e.preventDefault();
			primeiro.focus();
		}
	}
</script>

<svelte:window onkeydown={open ? onKey : undefined} />

{#if open}
	<!-- Celular (até 767px): folha de baixo, com o cabeçalho fixo, o corpo rolando
	     por dentro e o rodapé à vista. Tablet e computador: diálogo central como
	     sempre foi, com o fundo rolando quando o conteúdo é mais alto que a tela. -->
	<div
		class="modal-veu fixed inset-0 z-50 flex items-end justify-center bg-navy-900/30 backdrop-blur-[3px] md:items-start md:overflow-y-auto md:p-4 md:pt-[8vh]"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) tentarFechar();
		}}
		transition:fade={{ duration: 160 }}
	>
		<div
			bind:this={dialogEl}
			tabindex="-1"
			class="modal-caixa flex w-full {maxW[size]} flex-col border-grey-200 bg-surface shadow-2xl focus:outline-none transition-[max-width] duration-300 ease-out max-md:rounded-t-[var(--radius-xl)] max-md:border-t md:rounded-[var(--radius-xl)] md:border"
			role="dialog"
			aria-modal="true"
			aria-label={title}
			transition:entrada
		>
			<div class="flex shrink-0 items-start justify-between gap-3 border-b border-grey-200 px-5 py-4 max-md:py-3">
				<div class="min-w-0 max-md:self-center">
					<h2 class="text-sm font-semibold text-navy max-md:text-base">{title}</h2>
					{#if subtitle}<p class="mt-0.5 text-xs text-grey first-letter:uppercase">{subtitle}</p>{/if}
				</div>
				<button
					type="button"
					class="grid size-8 shrink-0 place-items-center rounded-[var(--radius)] text-grey transition-colors hover:bg-bg hover:text-navy pointer-coarse:-mr-2 pointer-coarse:size-11"
					onclick={tentarFechar}
					aria-label="Fechar"
				>
					<Icon name="x" size={18} />
				</button>
			</div>
			<div class="modal-corpo p-5" class:com-rodape={!!rodape}>
				{@render children()}
			</div>
			{#if rodape}
				<div class="modal-rodape flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-grey-200 px-5 py-3">
					{@render rodape()}
				</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	@media (max-width: 767.98px) {
		/* A folha nunca passa da altura da tela (dvh: desconta as barras do
		   navegador do celular); o que sobra rola dentro do corpo, sem arrastar a
		   página de trás (overscroll contido). */
		.modal-caixa {
			max-height: calc(100dvh - var(--ds-safe-top, 0px) - 0.75rem);
		}

		.modal-corpo {
			flex: 1 1 auto;
			min-height: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
			/* Barra de gestos do iPhone: o fim do conteúdo não fica embaixo dela. */
			padding-bottom: calc(1.25rem + var(--ds-safe-bottom, 0px));
		}

		.modal-corpo.com-rodape {
			padding-bottom: 1.25rem;
		}

		.modal-rodape {
			padding-bottom: calc(0.75rem + var(--ds-safe-bottom, 0px));
		}

		/* Rodapé do FormShell (Salvar / Cancelar) grudado no pé da folha: com um
		   formulário longo ele não some rolagem abaixo. O valor negativo do bottom
		   e das margens cobre o respiro do corpo, para a faixa encostar na borda. */
		.modal-corpo :global([data-form-rodape]) {
			position: sticky;
			bottom: calc(-1.25rem - var(--ds-safe-bottom, 0px));
			z-index: 2;
			margin: 1.25rem -1.25rem calc(-1.25rem - var(--ds-safe-bottom, 0px));
			padding: 0.75rem 1.25rem calc(0.75rem + var(--ds-safe-bottom, 0px));
			border-top: 1px solid var(--color-grey-200);
			background: var(--color-surface);
		}

		/* Salvar e Cancelar dividem a largura: alvo grande para o polegar. A base
		   é o próprio texto (auto, não 0): com o mínimo de 44px do Button no toque,
		   base 0 deixava o botão mais estreito que o rótulo ("Salvar alterações"
		   vazava) quando havia três botões ou texto longo. */
		.modal-corpo :global([data-form-rodape]) > :global(button),
		.modal-rodape > :global(button) {
			flex: 1 1 auto;
		}
	}

	/* Celular deitado (passa de 768px de largura, mas tem ~390px de altura): o
	   diálogo de tablet era mais alto que a tela, abria já rolado e o X e os botões
	   sumiam. Aqui ele cabe na tela, com o corpo rolando por dentro e o rodapé
	   (o do FormShell ou o snippet rodape) sempre à vista. */
	@media (min-width: 768px) and (max-height: 500px) and (pointer: coarse) {
		.modal-veu {
			align-items: center;
			overflow: hidden;
			padding: max(0.5rem, var(--ds-safe-top, 0px)) 0.5rem max(0.5rem, var(--ds-safe-bottom, 0px));
		}

		.modal-caixa {
			max-height: 100%;
		}

		.modal-corpo {
			flex: 1 1 auto;
			min-height: 0;
			overflow-y: auto;
			overscroll-behavior: contain;
		}

		.modal-corpo :global([data-form-rodape]) {
			position: sticky;
			bottom: -1.25rem;
			z-index: 2;
			margin: 1.25rem -1.25rem -1.25rem;
			padding: 0.75rem 1.25rem;
			border-top: 1px solid var(--color-grey-200);
			background: var(--color-surface);
		}
	}
</style>
