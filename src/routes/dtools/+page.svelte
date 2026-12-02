<script lang="ts">
	import { DTOOLS_FERRAMENTAS, DTOOLS_ROADMAP, DTOOLS_SOLICITAR_URL } from '$lib/dtools';
	import { Card } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
</script>

<div class="space-y-4">
	<!-- Identidade / boas-vindas (hero) -->
	<Card>
		<div class="flex items-start gap-4">
			<span class="grid size-12 shrink-0 place-items-center rounded-[var(--radius-lg)] bg-brand text-white shadow-md sm:size-14">
				<Icon name="dtools" size={28} />
			</span>
			<div class="min-w-0">
				<h1 class="text-2xl font-bold text-navy leading-none">DTools</h1>
				<p class="text-xs font-semibold text-grey uppercase tracking-[0.14em] mt-1.5">
					Central de Ferramentas Dunamis Company
				</p>
				<!-- "Pelo menu à esquerda" não valia no celular, onde o menu é a gaveta do
				     botão ☰: agora as ferramentas estão logo abaixo, em qualquer tela. -->
				<p class="text-sm text-slate mt-3 max-w-2xl">
					Ferramentas exclusivas da Dunamis, integradas ao sistema. Abra cada uma aqui embaixo ou
					pelo menu, com o mesmo login e a mesma experiência.
				</p>
			</div>
		</div>
	</Card>

	<!-- Ferramentas ativas: o cartão inteiro é o link (alvo grande no toque). -->
	<section aria-labelledby="dtools-ativas">
		<h2 id="dtools-ativas" class="sr-only">Ferramentas ativas</h2>
		<ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
			{#each DTOOLS_FERRAMENTAS as f (f.href)}
				<li class="min-w-0">
					<a
						href={f.href}
						class="group flex h-full items-start gap-3 rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 no-underline shadow-sm transition-colors hover:border-brand/40 hover:bg-brand/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
					>
						<span class="grid size-10 shrink-0 place-items-center rounded-[var(--radius)] bg-brand/10 text-brand">
							<Icon name={f.icon} size={20} />
						</span>
						<span class="min-w-0 flex-1">
							<span class="block text-sm font-semibold text-navy">{f.label}</span>
							{#if f.descricao}
								<span class="mt-0.5 block text-sm text-grey">{f.descricao}</span>
							{/if}
						</span>
						<span class="mt-2.5 shrink-0 text-grey transition-transform group-hover:translate-x-0.5 group-hover:text-brand">
							<Icon name="chevron" size={18} />
						</span>
					</a>
				</li>
			{/each}
		</ul>
	</section>

	<!-- Painéis -->
	<div class="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 items-start">
		<!-- Resumo do hub -->
		<Card>
			<h3 class="text-xs font-semibold text-grey uppercase tracking-wider mb-3">Resumo</h3>
			<div class="grid grid-cols-2 gap-3">
				<div class="rounded-[var(--radius)] bg-bg p-3 text-center">
					<div class="text-2xl font-bold text-navy tabular-nums">{DTOOLS_FERRAMENTAS.length}</div>
					<div class="text-xs text-grey font-medium mt-0.5">
						{DTOOLS_FERRAMENTAS.length === 1 ? 'Ferramenta ativa' : 'Ferramentas ativas'}
					</div>
				</div>
				<div class="rounded-[var(--radius)] bg-bg p-3 text-center">
					<div class="text-2xl font-bold text-brand tabular-nums">{DTOOLS_ROADMAP.length}</div>
					<div class="text-xs text-grey font-medium mt-0.5">Em breve</div>
				</div>
			</div>
		</Card>

		<!-- Solicitar ferramenta (CTA) -->
		<Card>
			<h3 class="text-sm font-semibold text-navy mb-1">Precisa de uma ferramenta?</h3>
			<p class="text-sm text-grey mb-4">
				Tem uma ideia ou uma rotina que dá para automatizar? Solicite uma nova ferramenta para o
				DTools.
			</p>
			<a
				href={DTOOLS_SOLICITAR_URL}
				class="inline-flex w-full items-center justify-center gap-2 h-10 pointer-coarse:h-11 rounded-[var(--radius)] bg-brand text-white font-semibold text-sm no-underline shadow-[0_2px_10px_-2px_color-mix(in_srgb,var(--color-brand)_55%,transparent)] transition-all hover:brightness-[1.07] active:scale-[0.98]"
			>
				<Icon name="plus" size={16} /> Solicitar ferramenta
			</a>
		</Card>

		<!-- Em breve / roadmap -->
		<Card>
			<h3 class="text-xs font-semibold text-grey uppercase tracking-wider mb-3">Em breve</h3>
			{#if DTOOLS_ROADMAP.length}
				<ul class="space-y-2">
					{#each DTOOLS_ROADMAP as r (r.label)}
						<li class="flex items-center gap-3">
							<span class="grid size-8 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-bg text-grey">
								<Icon name={r.icon} size={16} />
							</span>
							<span class="min-w-0 flex-1 text-sm text-slate">{r.label}</span>
							<span class="shrink-0 text-xs font-bold uppercase tracking-wide text-grey bg-bg px-2 py-0.5 rounded-full">
								em breve
							</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-grey">Novas ferramentas aparecerão aqui em breve.</p>
			{/if}
		</Card>
	</div>
</div>
