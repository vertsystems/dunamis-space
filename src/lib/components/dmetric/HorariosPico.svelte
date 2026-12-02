<script lang="ts">
	// Horários de pico: dia da semana × hora do dia (Brasília), pintado pela
	// quantidade de visitas que chegaram em cada horário no período. Serve para
	// escolher quando postar e quando deixar anúncio no ar.
	import { DIAS_SEMANA, faixaHorario, gradeHorarios, numero } from '$lib/dmetric/painel';

	let { porHora }: { porHora: { dow: number; hora: number; visitas: number }[] } = $props();

	const g = $derived(gradeHorarios(porHora));

	// Escala sequencial de um tom só (azul): 0 = nenhuma visita; 1–5 até o pico.
	const CORES = ['#eef1f5', '#cde2fb', '#9ec5f4', '#5598e7', '#256abf', '#104281'];
	const CURTO = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

	// A dica mora fora da área que rola de lado (no celular a grade rola): lá
	// dentro, a da primeira linha, que abre para cima, ficava cortada.
	let caixa = $state<HTMLDivElement>();
	let largura = $state(0);
	let dica = $state<{ dow: number; hora: number; x: number; y: number } | null>(null);

	function mostrar(e: PointerEvent, dow: number, hora: number) {
		if (!caixa) return;
		const alvo = (e.currentTarget as HTMLElement).getBoundingClientRect();
		const r = caixa.getBoundingClientRect();
		dica = { dow, hora, x: alvo.left + alvo.width / 2 - r.left, y: alvo.top - r.top };
	}

	// Perto das bordas a dica vira para dentro, para não sair do card.
	const lado = (x: number) => (x > largura * 0.8 ? 'calc(-100% + 12px)' : x < largura * 0.2 ? '-12px' : '-50%');

	const faixa = (h: number) => `${h}h–${(h + 1) % 24}h`;
	const resumo = $derived(
		g.pico
			? `Horários de pico: o mais movimentado é ${DIAS_SEMANA[g.pico.dow].toLowerCase()} às ${g.pico.hora}h.`
			: 'Horários de pico: sem visitas no período.'
	);
</script>

{#if !g.total}
	<p class="py-6 text-center text-xs text-grey">
		Os horários aparecem aqui conforme o script registra visitas (as de antes de 12/10/2026 não guardaram a hora).
	</p>
{:else}
	<div class="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate">
		{#if g.pico}
			<p>
				Pico: <b class="font-semibold text-navy">{DIAS_SEMANA[g.pico.dow].toLowerCase()}, {faixa(g.pico.hora)}</b>
				<span class="text-grey">({numero(g.pico.visitas)} {g.pico.visitas === 1 ? 'visita' : 'visitas'})</span>
			</p>
		{/if}
		{#if g.melhorDia}
			<p>
				Dia mais movimentado: <b class="font-semibold text-navy">{DIAS_SEMANA[g.melhorDia.dow].toLowerCase()}</b>
				<span class="text-grey">({numero(g.melhorDia.visitas)})</span>
			</p>
		{/if}
	</div>

	<div class="relative" bind:this={caixa} bind:clientWidth={largura} role="img" aria-label={resumo}>
		<div class="overflow-x-auto" onscroll={() => (dica = null)}>
			<div class="grid min-w-[640px] gap-[3px]" style="grid-template-columns: 2.25rem repeat(24, minmax(0, 1fr));">
				<!-- Horas, de 3 em 3. A coluna dos dias fica presa à esquerda: no celular a grade
				     rola de lado e, sem ela, as linhas perdiam o nome do dia. -->
				<span class="sticky left-0 z-[1] bg-surface"></span>
				{#each Array(24) as _, h (h)}
					<span class="text-center text-xs tabular-nums text-grey">{h % 3 === 0 ? `${h}h` : ''}</span>
				{/each}

				{#each g.grade as linha, dow (dow)}
					<span class="sticky left-0 z-[1] self-stretch bg-surface pr-1 text-xs font-medium leading-[18px] text-slate">{CURTO[dow]}</span>
					{#each linha as v, hora (hora)}
						<!-- svelte-ignore a11y_no_static_element_interactions -->
						<div
							class="h-[18px] rounded-[3px] transition-[filter] hover:brightness-90 {dica?.dow === dow && dica?.hora === hora
								? 'ring-2 ring-navy-900/70 ring-offset-1'
								: ''}"
							style="background: {CORES[faixaHorario(v, g.maior)]}"
							onpointerenter={(e) => mostrar(e, dow, hora)}
							onpointerleave={() => (dica = null)}
						></div>
					{/each}
				{/each}
			</div>
		</div>

		{#if dica}
			{@const v = g.grade[dica.dow][dica.hora]}
			<div
				class="pointer-events-none absolute z-20 whitespace-nowrap rounded-[var(--radius)] border border-grey-200 bg-surface px-3 py-2 shadow-lg"
				style="left: {dica.x}px; top: {dica.y}px; transform: translate({lado(dica.x)}, calc(-100% - 8px));"
			>
				<p class="text-sm font-bold tabular-nums text-navy-900">{numero(v)} {v === 1 ? 'visita' : 'visitas'}</p>
				<p class="text-xs text-slate">{DIAS_SEMANA[dica.dow]} · {faixa(dica.hora)}</p>
			</div>
		{/if}
	</div>

	<div class="mt-3 flex items-center justify-end gap-1.5 text-xs text-grey" aria-hidden="true">
		Menos
		{#each CORES.slice(1) as c (c)}<span class="size-2.5 rounded-[2px]" style="background: {c}"></span>{/each}
		Mais
	</div>
{/if}
