<script lang="ts">
	// Caixa de adicionar tarefa do modo Dia: título, lado (Empresa / Vida
	// Pessoal) e, opcionalmente, o dia para o qual a tarefa é agendada.
	import { organyze } from '$lib/organyze/store.svelte';
	import { CATEGORIAS, CATEGORIA_COR, CATEGORIA_LABEL } from '$lib/organyze/types';
	import type { Categoria } from '$lib/organyze/types';
	import { fmtDiaMes } from '$lib/organyze/ui';
	import { Button } from '$lib/components/ui';
	import { CalendarClock, Plus } from '@lucide/svelte';

	let titulo = $state('');
	// Dia em que a tarefa vai cair no quadro. Vazio = o dia em foco.
	let agendarPara = $state('');
	// Horário dentro do dia. Vazio = tarefa do dia, sem hora marcada.
	let hora = $state('');
	let lado = $state<Categoria>('empresa');
	let mostrarAgenda = $state(false);

	function adicionar() {
		if (organyze.addTarefa(titulo, agendarPara || null, lado, hora || null)) {
			titulo = '';
			agendarPara = '';
			hora = '';
			mostrarAgenda = false;
		}
	}
</script>

<div class="space-y-2">
	<!-- Lado da nova tarefa: Empresa | Vida Pessoal -->
	<div class="inline-flex rounded-[var(--radius)] border border-grey-200 bg-surface p-0.5">
		{#each CATEGORIAS as cat (cat)}
			<button
				class="rounded-[calc(var(--radius)-3px)] px-3 py-1 text-xs font-semibold transition-colors pointer-coarse:min-h-10 pointer-coarse:px-4 pointer-coarse:text-sm"
				aria-pressed={lado === cat}
				class:text-white={lado === cat}
				class:text-grey={lado !== cat}
				style:background={lado === cat ? CATEGORIA_COR[cat] : 'transparent'}
				onclick={() => (lado = cat)}
			>
				{CATEGORIA_LABEL[cat]}
			</button>
		{/each}
	</div>
	<div class="flex gap-2">
		<input
			aria-label="Nova tarefa"
			enterkeyhint="done"
			class="h-11 min-w-0 w-full rounded-[var(--radius)] border border-grey-200 bg-surface px-4 text-sm text-navy-900 shadow-xs placeholder:text-grey/90 transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25"
			placeholder="O que precisa ser feito?"
			bind:value={titulo}
			onkeydown={(e) => e.key === 'Enter' && adicionar()}
		/>
		<button
			class="grid size-11 shrink-0 place-items-center rounded-[var(--radius)] border transition-colors"
			class:border-grey-200={!mostrarAgenda && !agendarPara && !hora}
			class:text-grey={!mostrarAgenda && !agendarPara && !hora}
			class:border-brand={mostrarAgenda || agendarPara || hora}
			class:text-brand={mostrarAgenda || agendarPara || hora}
			title="Agendar dia e hora (opcional)"
			aria-label="Agendar dia e hora"
			onclick={() => (mostrarAgenda = !mostrarAgenda)}
		>
			<CalendarClock size={18} />
		</button>
		<!-- No celular o botão fica só com o "+" (o nome segue para leitor de tela):
		     com o texto, o campo encolhia até cortar a própria dica. -->
		<Button onclick={adicionar} disabled={!titulo.trim()} class="shrink-0 max-sm:px-3" aria-label="Adicionar tarefa">
			<Plus size={18} /> <span class="max-sm:sr-only">Adicionar</span>
		</Button>
	</div>
	{#if mostrarAgenda}
		<div class="flex flex-wrap items-center gap-2 px-1">
			<span class="text-xs font-medium text-grey">Agendar para:</span>
			<input
				type="date"
				bind:value={agendarPara}
				aria-label="Dia da tarefa"
				class="h-8 pointer-coarse:h-11 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-xs text-navy outline-none focus-visible:border-brand [color-scheme:light]"
			/>
			<span class="text-xs text-grey">às</span>
			<input
				type="time"
				bind:value={hora}
				aria-label="Hora da tarefa"
				class="h-8 pointer-coarse:h-11 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-xs text-navy outline-none focus-visible:border-brand [color-scheme:light]"
			/>
			{#if agendarPara || hora}
				<!-- Deixa claro que a tarefa não vai ficar no quadro que está à vista. -->
				{#if agendarPara}
					<span class="text-xs text-grey">
						aparece só no quadro de {fmtDiaMes(agendarPara)}
					</span>
				{/if}
				<button
					class="text-xs font-medium text-grey hover:text-brand-danger pointer-coarse:min-h-10 pointer-coarse:px-2"
					onclick={() => {
						agendarPara = '';
						hora = '';
					}}
				>
					limpar
				</button>
			{/if}
		</div>
	{/if}
</div>
