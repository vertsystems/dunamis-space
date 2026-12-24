<script lang="ts">
	// Campo dos 4 números. É `text` com bolinhas por CSS, e não `password`, de propósito: em campo
	// de senha o navegador oferece guardar a chave, e aí quem usa o aparelho entra sem saber dela.
	let {
		label,
		name,
		value = $bindable(''),
		foco = false,
		disabled = false,
		erro = false,
		onCompleta
	}: {
		label: string;
		name: string;
		value?: string;
		foco?: boolean;
		disabled?: boolean;
		erro?: boolean;
		onCompleta?: () => void;
	} = $props();

	let campo = $state<HTMLInputElement | null>(null);
	$effect(() => {
		if (foco && !disabled) campo?.focus();
	});
</script>

<div>
	<label for="chave-{name}" class="mb-1.5 block text-sm font-medium text-navy">{label}</label>
	<input
		bind:this={campo}
		id="chave-{name}"
		{name}
		{disabled}
		type="text"
		inputmode="numeric"
		pattern="[0-9]{'{4}'}"
		maxlength="4"
		required
		autocomplete="off"
		data-1p-ignore
		data-lpignore="true"
		aria-invalid={erro ? 'true' : undefined}
		aria-describedby={erro ? 'chave-erro' : undefined}
		{value}
		oninput={(e) => {
			value = e.currentTarget.value.replace(/\D/g, '').slice(0, 4);
			e.currentTarget.value = value;
			if (value.length === 4) onCompleta?.();
		}}
		class="bolinhas h-12 w-full rounded-[var(--radius)] border border-grey-200 bg-surface px-3.5 text-center text-xl tracking-[0.6em] text-navy-900 shadow-xs transition-colors hover:border-grey focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 disabled:opacity-60"
	/>
</div>

<style>
	.bolinhas {
		-webkit-text-security: disc;
	}
</style>
