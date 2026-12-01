<script lang="ts">
	// O aviso de privacidade do ARQx, no verde de segurança do Plany (Contas.svelte). É a
	// pergunta que a equipe faz antes de soltar PDF de cliente numa ferramenta: "isso vai para
	// algum lugar?". A resposta tem de estar à vista, e curta.
	// compacta: uma linha, para as telas das ferramentas. Sem ela: o quadro com os três pontos,
	// para a tela inicial.
	import { CloudOff, DatabaseZap, Eraser, ShieldCheck } from '@lucide/svelte';

	let { compacta = false, class: extra = '' }: { compacta?: boolean; class?: string } = $props();

	const PONTOS = [
		{ icon: CloudOff, titulo: 'Nada é enviado', texto: 'O trabalho é feito aqui no navegador, sem passar por servidor.' },
		{ icon: DatabaseZap, titulo: 'Nada fica guardado', texto: 'Nem no dspace, nem em outro lugar.' },
		{ icon: Eraser, titulo: 'Some ao finalizar', texto: 'Baixou? Clique em Finalizado e tudo é apagado desta tela.' }
	];
</script>

{#if compacta}
	<p class="flex items-start gap-2 text-xs text-slate {extra}">
		<ShieldCheck size={15} class="mt-px shrink-0 text-[#067647]" aria-hidden="true" />
		<span>
			<strong class="font-semibold text-navy">Os arquivos não saem do seu aparelho.</strong> Tudo é feito aqui no navegador,
			nada é enviado nem guardado, e tudo é apagado ao clicar em Finalizado.
		</span>
	</p>
{:else}
	<section
		class="rounded-[var(--radius-lg)] border border-brand-green/25 bg-surface p-4 shadow-xs sm:p-5 {extra}"
		aria-labelledby="arqx-privacidade"
	>
		<div class="flex items-start gap-3">
			<span class="grid size-9 shrink-0 place-items-center rounded-full bg-brand-green/12 text-[#067647]">
				<ShieldCheck size={18} aria-hidden="true" />
			</span>
			<div class="min-w-0">
				<h2 id="arqx-privacidade" class="text-sm font-semibold text-navy">Os arquivos não saem do seu aparelho</h2>
				<p class="mt-0.5 text-sm text-slate">Pode usar com PDF de cliente, contrato ou foto pessoal.</p>
			</div>
		</div>
		<ul class="mt-4 grid gap-3 sm:grid-cols-3">
			{#each PONTOS as p (p.titulo)}
				{@const Ico = p.icon}
				<li class="flex items-start gap-2.5 rounded-[var(--radius)] bg-bg px-3 py-2.5">
					<Ico size={16} class="mt-0.5 shrink-0 text-[#067647]" aria-hidden="true" />
					<p class="text-xs text-slate">
						<strong class="block text-sm font-semibold text-navy">{p.titulo}</strong>
						{p.texto}
					</p>
				</li>
			{/each}
		</ul>
		<p class="mt-3 text-xs text-grey">Fechar ou recarregar a página também apaga tudo.</p>
	</section>
{/if}
