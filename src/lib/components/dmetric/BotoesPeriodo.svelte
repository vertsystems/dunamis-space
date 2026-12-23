<script lang="ts">
	// O período em botões, um clique cada (no lugar da lista). O nome inteiro
	// aparece ao passar o mouse e é o que o leitor de tela diz.
	import { PERIODOS, type Periodo } from '$lib/dmetric/painel';

	let { valor, onescolher }: { valor: Periodo; onescolher: (p: Periodo) => void } = $props();
</script>

<div
	role="group"
	aria-label="Período"
	class="grid grid-cols-6 gap-0.5 rounded-[var(--radius)] border border-grey-200 bg-surface p-0.5 shadow-xs max-md:min-w-0 max-md:flex-1 md:flex md:shrink-0"
>
	{#each PERIODOS as p (p.id)}
		<button
			type="button"
			aria-pressed={valor === p.id}
			aria-label={p.rotulo}
			title={p.rotulo}
			onclick={() => valor !== p.id && onescolher(p.id)}
			class="h-[30px] min-w-8 rounded-[var(--radius-sm)] px-1.5 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 pointer-coarse:h-11 max-md:min-w-0 md:pointer-coarse:min-w-11 {valor === p.id
				? 'bg-brand text-white'
				: 'text-slate hover:bg-bg hover:text-navy'}"
		>
			{p.curto}
		</button>
	{/each}
</div>
