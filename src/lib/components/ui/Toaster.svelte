<script lang="ts">
	import { fly, fade } from 'svelte/transition';
	import { getToasts, dismiss, type ToastTone } from '$lib/toast.svelte';

	const toasts = $derived(getToasts());

	const tone: Record<ToastTone, string> = {
		success: 'border-brand-green/30 bg-brand-green/10 text-brand-green',
		error: 'border-brand-danger/30 bg-brand-danger/10 text-brand-danger',
		info: 'border-navy/20 bg-navy/5 text-navy'
	};

	const icon: Record<ToastTone, string> = { success: '✓', error: '!', info: 'i' };

	// No celular o aviso desce do topo (logo abaixo da barra): embaixo ele cobria
	// o botão SOS e os botões Salvar/Cancelar das folhas de formulário.
	function entrada(node: Element) {
		const celular = matchMedia('(max-width: 767.98px)').matches;
		return fly(node, { y: celular ? -14 : 14, duration: 220 });
	}
</script>

<!-- A região live tem de existir ANTES do texto entrar: quando role/aria-live
     nasciam junto com o toast, os leitores de tela não anunciavam nada. Este
     container está sempre no DOM; só o conteúdo é que muda. -->
<div
	role="status"
	aria-live="polite"
	aria-atomic="false"
	class="pointer-events-none fixed inset-x-3 top-[calc(var(--ds-topbar-full,0px)+0.5rem)] z-[60] flex flex-col gap-2.5 md:inset-x-auto md:top-auto md:right-5 md:bottom-[calc(1.25rem+var(--ds-safe-bottom,0px))] md:w-[min(90vw,23rem)]"
>
	{#each toasts as t (t.id)}
		<div
			class="pointer-events-auto flex items-center gap-2.5 rounded-[var(--radius-lg)] border bg-surface/85 backdrop-blur-md px-4 py-3 text-sm font-medium shadow-lg {tone[t.tone]}"
			in:entrada
			out:fade={{ duration: 150 }}
		>
			<span
				aria-hidden="true"
				class="grid size-5 shrink-0 place-items-center rounded-full text-xs font-bold {tone[t.tone]}"
				>{icon[t.tone]}</span
			>
			<span class="flex-1 text-navy-900">{t.message}</span>
			{#if t.action}
				<button
					class="shrink-0 rounded-[var(--radius)] px-2.5 py-1 text-xs font-semibold text-brand transition-colors hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 pointer-coarse:min-h-10 pointer-coarse:text-sm"
					onclick={() => {
						t.action?.run();
						dismiss(t.id);
					}}>{t.action.label}</button
				>
			{/if}
			<button
				class="-my-1 -mr-1.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 pointer-coarse:size-10"
				aria-label="Fechar"
				onclick={() => dismiss(t.id)}>✕</button
			>
		</div>
	{/each}
</div>
