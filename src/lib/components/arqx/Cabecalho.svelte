<script lang="ts">
	// Topo do ARQx: nome, as pílulas (Início e as ferramentas, no jeito do Plany e do Organyze) e
	// o selo verde de que nada sai do aparelho, que acompanha a pessoa em todas as telas.
	// No celular as pílulas mostram só o ícone; o nome continua lá para o leitor de tela. Na tela
	// de toque cada pílula tem pelo menos 44 px, o alvo mínimo para o dedo.
	import { ShieldCheck } from '@lucide/svelte';
	import { FERRAMENTAS_ARQX } from '$lib/arqx/ferramentas';
	import type { FerramentaId } from '$lib/arqx/tipos';
	import { ICONE_DA_FERRAMENTA, ICONE_INICIO } from './icones';

	let { atual, base = '/dtools/arqx' }: { atual: FerramentaId | 'inicio'; base?: string } = $props();

	const NAV = $derived([
		{ id: 'inicio', href: base, label: 'Início', icon: ICONE_INICIO },
		...FERRAMENTAS_ARQX.map((f) => ({ id: f.id, href: `${base}/${f.rota}`, label: f.titulo, icon: ICONE_DA_FERRAMENTA[f.id] }))
	]);
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
	<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
		<div>
			<h1 class="text-xl font-bold leading-none text-navy">ARQx</h1>
			<p class="mt-1 text-xs text-grey">Juntar, comprimir e converter PDF e imagem</p>
		</div>
		<nav class="max-w-full overflow-x-auto rounded-full bg-bg p-0.5 sm:ml-2" aria-label="Ferramentas do ARQx">
			<ul class="flex w-max items-center">
				{#each NAV as item (item.id)}
					{@const Ico = item.icon}
					{@const ativo = atual === item.id}
					<li>
						<a
							href={item.href}
							aria-current={ativo ? 'page' : undefined}
							title={item.label}
							class="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium no-underline transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 pointer-coarse:min-h-11 pointer-coarse:min-w-11 {ativo
								? 'bg-surface text-navy shadow-sm'
								: 'text-grey hover:text-navy'}"
						>
							<Ico size={15} aria-hidden="true" />
							<span class="sr-only lg:not-sr-only">{item.label}</span>
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	</div>
	<p
		class="inline-flex items-center gap-1.5 rounded-full bg-brand-green/12 px-2.5 py-1 text-xs font-medium text-[#067647]"
		title="O trabalho é feito aqui no navegador. Nada é enviado nem guardado."
	>
		<ShieldCheck size={14} aria-hidden="true" />
		Nada sai do seu aparelho
	</p>
</div>
