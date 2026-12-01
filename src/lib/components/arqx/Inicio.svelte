<script lang="ts">
	// Tela inicial do ARQx: as ferramentas em cartões grandes, no jeito do iLovePDF, e o aviso
	// de privacidade logo abaixo. O cartão inteiro é o link (alvo grande, bom no celular). No
	// celular o cartão fica deitado (ícone ao lado do texto): as quatro cabem quase sem rolar, em
	// vez de ocupar três telas.
	import { ArrowRight } from '@lucide/svelte';
	import { FERRAMENTAS_ARQX } from '$lib/arqx/ferramentas';
	import { ICONE_DA_FERRAMENTA, TOM_DA_FERRAMENTA } from './icones';
	import Privacidade from './Privacidade.svelte';

	let { base = '/dtools/arqx' }: { base?: string } = $props();
</script>

<div class="space-y-5">
	<section aria-labelledby="arqx-inicio">
		<h2 id="arqx-inicio" class="mb-3 text-base font-semibold text-navy">O que você quer fazer?</h2>
		<ul class="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
			{#each FERRAMENTAS_ARQX as f (f.id)}
				{@const Ico = ICONE_DA_FERRAMENTA[f.id]}
				<li>
					<a
						href="{base}/{f.rota}"
						class="group flex h-full items-center gap-4 rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 no-underline shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 focus-visible:ring-offset-2 focus-visible:ring-offset-bg active:translate-y-0 sm:flex-col sm:items-start sm:gap-0 sm:p-5"
					>
						<span class="grid size-12 shrink-0 place-items-center rounded-[var(--radius)] {TOM_DA_FERRAMENTA[f.id]}">
							<Ico size={24} aria-hidden="true" />
						</span>
						<div class="min-w-0 flex-1 sm:flex sm:w-full sm:flex-col">
							<h3 class="text-base font-semibold text-navy sm:mt-4">{f.titulo}</h3>
							<p class="mt-0.5 text-sm text-slate sm:mt-1">{f.descricao}</p>
							<span
								class="mt-auto hidden items-center gap-1 pt-4 text-sm font-semibold text-[color:color-mix(in_srgb,var(--color-brand)_80%,black)] sm:inline-flex"
								aria-hidden="true"
							>
								Abrir <ArrowRight size={15} class="transition-transform group-hover:translate-x-0.5" />
							</span>
						</div>
						<ArrowRight size={18} class="shrink-0 text-grey sm:hidden" aria-hidden="true" />
					</a>
				</li>
			{/each}
		</ul>
	</section>

	<Privacidade />
</div>
