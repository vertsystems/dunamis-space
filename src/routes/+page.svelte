<script lang="ts">
	import { formatBRL } from '$lib/clientes';
	import { stageDot, iniciais } from '$lib/crm';
	import { diasAte, formatDateBR, prazoContratoLabel } from '$lib/alertas';
	import { Card, Badge, Skeleton } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
	import OrganyzeResumo from '$lib/components/organyze/ResumoHome.svelte';
	import PagsupResumo from '$lib/components/pagsup/ResumoHome.svelte';

	let { data } = $props();

	const stats = $derived([
		{ label: 'Clientes ativos', value: String(data.ativos), accent: 'text-navy', icon: 'contact' },
		{ label: 'Negócios em aberto', value: String(data.negociosAbertos), accent: 'text-navy', icon: 'funnel' },
		{
			label: 'Publicações atrasadas',
			value: String(data.atrasadas),
			accent: data.atrasadas > 0 ? 'text-brand-danger' : 'text-brand-green',
			icon: 'calendar'
		},
		{ label: 'Publicações da semana', value: String(data.publicacoesSemana), accent: 'text-navy', icon: 'edit' }
	]);

	const maxFunil = $derived(Math.max(1, ...data.pipeline.funil.map((f) => f.count)));
	const totalFunil = $derived(data.pipeline.funil.reduce((s, f) => s + f.count, 0));

	// Funil de conteúdo — substituiu o resumo do Kanban, aposentado junto com o
	// módulo de Tarefas.
	const FUNIL_TILES = [
		{ chave: 'afazer', label: 'A fazer', href: '/calendario?view=lista' },
		{ chave: 'andamento', label: 'Em andamento', href: '/calendario?view=lista' },
		{ chave: 'semData', label: 'Sem data', href: '/calendario?view=lista' }
	] as const;

	function quandoPub(v: string | null): string {
		if (!v) return '—';
		return new Date(v).toLocaleString('pt-BR', {
			day: '2-digit',
			month: '2-digit',
			hour: '2-digit',
			minute: '2-digit'
		});
	}

	// Cor determinística do avatar a partir do nome (variação visual consistente).
	const AVATAR_CORES = ['bg-navy', 'bg-brand', 'bg-brand-green', 'bg-brand-danger', 'bg-slate'];
	function corAvatar(nome: string): string {
		let h = 0;
		for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) >>> 0;
		return AVATAR_CORES[h % AVATAR_CORES.length];
	}

	// Link de ação no canto dos cartões ("Ver todos", "Abrir Comercial"…). No toque a
	// área clicável cresce para 44px; a margem negativa devolve a altura, para o
	// cabeçalho do cartão não engordar no celular. Com mouse fica como sempre foi.
	const LINK_ACAO =
		'inline-flex items-center justify-end text-brand hover:underline pointer-coarse:-my-3 pointer-coarse:min-h-11 pointer-coarse:min-w-11';
	// Item de lista que é link: a linha inteira (título + detalhe) é o alvo do toque.
	const LINK_ITEM = 'group block py-1.5 text-sm no-underline break-words pointer-coarse:py-2.5';
</script>

<!-- Coluna flex só para poder reordenar no celular (order); no tablet e no
     computador a ordem é a do código. No celular os Alertas sobem para logo depois
     dos Clientes: é o que "precisa da sua atenção", e no fim da página ficava a
     três telas de rolagem. -->
<div class="flex flex-col">
<div class="mb-4">
	<h1 class="text-base font-semibold text-navy">Visão Geral</h1>
	<p class="text-sm text-grey">Resumo rápido do que precisa da sua atenção.</p>
</div>

<!-- Faixa de indicadores (operacional) -->
<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
	{#each stats as s (s.label)}
		<Card class="max-sm:p-4">
			<div class="flex items-start justify-between gap-2 xl:gap-3">
				<div class="min-w-0">
					<div class="text-xs uppercase tracking-wide text-grey font-semibold">{s.label}</div>
					<div class="text-2xl sm:text-3xl font-bold mt-1 tabular-nums {s.accent}">{s.value}</div>
				</div>
				<!-- shrink-0: sem ele o ícone era espremido pelo rótulo de duas linhas.
				     Abaixo de 1280px o cartão é estreito (4 por linha a partir de 768) e o
				     ícone menor deixa "PUBLICAÇÕES" caber sem encostar nele. -->
				<span class="grid size-8 shrink-0 place-items-center rounded-[var(--radius)] bg-bg text-slate xl:size-10">
					<Icon name={s.icon} size={20} />
				</span>
			</div>
		</Card>
	{/each}
</div>

<!-- Clientes (bolinhas com iniciais) -->
<Card class="mt-6">
	<div class="flex items-center justify-between gap-2 mb-4">
		<h2 class="text-sm font-semibold text-navy flex items-center gap-2">
			<Icon name="contact" size={17} /> Clientes
			<span class="text-sm font-normal text-grey">({data.clientes.length})</span>
		</h2>
		<a class="{LINK_ACAO} text-sm" href="/cadastro">Ver todos</a>
	</div>

	{#if data.clientes.length}
		<!-- Bolinha, coluna e nome 30% maiores que o original (48px / 76px / 0.7rem).
		     No celular vira uma faixa que rola de lado (até a borda do cartão): em
		     grade, cada três clientes somavam uma linha de 120px à página. A largura
		     de 5.25rem deixa um pedaço do quarto cliente à vista (de 360 a 390px),
		     que é o que mostra que a faixa rola. -->
		<div
			class="flex snap-x gap-x-2 overflow-x-auto [scrollbar-width:none] max-md:-mx-5 max-md:scroll-px-5 max-md:px-5 max-md:py-1 md:grid md:grid-cols-[repeat(auto-fill,minmax(99px,1fr))] md:gap-y-4 md:overflow-visible"
		>
			{#each data.clientes as c (c.id)}
				<a
					href={`/cadastro/${c.id}`}
					class="group flex w-[5.25rem] shrink-0 snap-start flex-col items-center gap-1.5 text-center md:w-auto"
					title={c.nome}
				>
					{#if c.logo_url}
						<img
							src={c.logo_url}
							alt={c.nome}
							class="size-[3.9rem] rounded-full object-cover shadow-sm outline-2 outline-offset-1 outline-dotted outline-grey transition group-hover:scale-105 group-hover:shadow-md"
						/>
					{:else}
						<span
							class="grid size-[3.9rem] place-items-center rounded-full text-base font-bold text-white shadow-sm outline-2 outline-offset-1 outline-dotted outline-grey transition group-hover:scale-105 group-hover:shadow-md {corAvatar(c.nome)}"
							>{iniciais(c.nome)}</span
						>
					{/if}
					<span class="w-full text-[0.91rem] leading-tight text-slate line-clamp-2">{c.nome}</span>
				</a>
			{/each}
		</div>
	{:else}
		<p class="text-sm text-grey">Nenhum cliente ativo ainda.</p>
	{/if}
</Card>

<!-- Ferramentas (Organyze e Pag's Up) — streamed, como os alertas. Mesmo formato
     e largura dos painéis temáticos lá embaixo. -->
{#await data.ferramentas}
	<div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6 max-md:order-2">
		{#each Array(2) as _, i (i)}
			<Card>
				<Skeleton class="h-4 w-32" />
				<div class="mt-4 grid grid-cols-3 gap-2">
					{#each Array(3) as _, j (j)}
						<Skeleton class="h-14 w-full" />
					{/each}
				</div>
				<div class="mt-4 space-y-3">
					<Skeleton class="h-3 w-full" />
					<Skeleton class="h-3 w-4/5" />
					<Skeleton class="h-3 w-2/3" />
				</div>
			</Card>
		{/each}
	</div>
{:then f}
	<div class="grid grid-cols-1 gap-4 mt-6 max-md:order-2 {f.pagsup ? 'lg:grid-cols-2' : ''}">
		<OrganyzeResumo resumo={f.organyze} hoje={f.hoje} />
		{#if f.pagsup}
			<PagsupResumo resumo={f.pagsup} hoje={f.hoje} />
		{/if}
	</div>
{:catch}
	<Card class="mt-6 max-md:order-2">
		<p class="text-sm text-brand-danger">
			Não foi possível carregar o resumo das ferramentas.
			<a class="text-brand hover:underline" href="/dtools/organyze">Abrir o Organyze</a>.
		</p>
	</Card>
{/await}

<!-- Blocos temáticos — sem items-start: os dois cards esticam até a mesma altura,
     como os blocos das ferramentas acima. -->
<div class="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6 max-md:order-2">
	<!-- Pipeline de vendas -->
	<Card>
		<h2 class="text-sm font-semibold text-navy flex items-center gap-2 mb-4"><Icon name="funnel" size={17} /> Pipeline de vendas</h2>

		{#if data.pipeline.crmPendente}
			<div class="rounded-[var(--radius)] bg-brand-amber/15 px-4 py-3 text-sm text-brand-brown">
				CRM ainda não ativado no banco.
			</div>
		{:else}
			<div class="flex items-center justify-between mb-2">
				<h3 class="text-xs uppercase tracking-wide font-semibold text-grey">Resumo</h3>
				<a class="{LINK_ACAO} text-xs" href="/comercial">Abrir Comercial</a>
			</div>
			<!-- No celular o valor em aberto ocupa a linha toda: em três colunas de
			     ~90px, um "R$ 120.000,00" passava da borda do quadrinho. -->
			<div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-4">
				<div class="min-w-0 rounded-[var(--radius)] bg-bg p-3 max-sm:col-span-2">
					<div class="text-xs uppercase tracking-wide text-grey font-semibold">Em aberto</div>
					<div class="text-base font-semibold text-navy tabular-nums mt-0.5 break-words">{formatBRL(data.pipeline.valorAberto)}</div>
				</div>
				<div class="rounded-[var(--radius)] bg-bg p-3">
					<div class="text-xs uppercase tracking-wide text-grey font-semibold">Ganhos no mês</div>
					<div class="text-base font-semibold text-brand-green tabular-nums mt-0.5">{data.pipeline.ganhosMes}</div>
				</div>
				<div class="rounded-[var(--radius)] bg-bg p-3">
					<div class="text-xs uppercase tracking-wide text-grey font-semibold">Conversão</div>
					<div class="text-base font-semibold text-navy tabular-nums mt-0.5">{data.pipeline.taxaConversao}%</div>
				</div>
			</div>

			{#if totalFunil}
				<div class="space-y-2">
					{#each data.pipeline.funil as f (f.nome)}
						<div class="flex items-center gap-2">
							<div class="w-28 shrink-0 flex items-center gap-1.5 text-xs text-slate truncate">
								<span class="size-2 rounded-full shrink-0 {stageDot(f.cor)}"></span>
								<span class="truncate">{f.nome}</span>
							</div>
							<div class="flex-1 h-4 rounded-[var(--radius-sm)] bg-bg overflow-hidden">
								<div class="h-full {stageDot(f.cor)}" style="width: {Math.round((f.count / maxFunil) * 100)}%"></div>
							</div>
							<div class="w-6 shrink-0 text-right text-xs tabular-nums text-slate">{f.count}</div>
						</div>
					{/each}
				</div>
			{:else}
				<p class="text-sm text-grey">Nenhum negócio em aberto ainda.</p>
			{/if}
		{/if}
	</Card>

	<!-- Operação -->
	<Card>
		<h2 class="text-sm font-semibold text-navy flex items-center gap-2 mb-4"><Icon name="check" size={17} /> Operação</h2>

		<div class="flex items-center justify-between mb-2">
			<h3 class="text-xs uppercase tracking-wide font-semibold text-grey">Conteúdo</h3>
			<a class="{LINK_ACAO} text-xs" href="/calendario">Calendário</a>
		</div>
		<div class="grid grid-cols-3 gap-2">
			{#each FUNIL_TILES as t (t.chave)}
				<a href={t.href} class="rounded-[var(--radius)] bg-bg p-3 text-center no-underline transition-colors hover:bg-grey-200/50">
					<div class="text-base font-semibold text-navy tabular-nums">{data.operacao.funil[t.chave]}</div>
					<div class="text-xs uppercase tracking-wide text-grey font-semibold mt-0.5">{t.label}</div>
				</a>
			{/each}
		</div>
		{#if data.atrasadas > 0}
			<p class="text-xs text-brand-danger mt-2">{data.atrasadas} publicação(ões) atrasada(s)</p>
		{/if}

		<div class="border-t border-grey-200 mt-4 pt-4">
			<!-- O título deste bloco repetia "Conteúdo" (o do bloco de cima) e a lista
			     ganhava um segundo título logo abaixo; ficou um só, o que diz o que é. -->
			<div class="flex items-center justify-between mb-2">
				<h3 class="text-xs uppercase tracking-wide font-semibold text-grey">Publicações da semana</h3>
				<a class="{LINK_ACAO} text-xs" href="/calendario?view=lista">Ver</a>
			</div>
			{#if data.operacao.conteudoEmAprovacao > 0}
				<!-- A tela de aprovações foi aposentada; o indicador continua útil. -->
				<span class="inline-flex items-center gap-1.5 mb-2">
					<Badge tone="warning">{data.operacao.conteudoEmAprovacao} aprovação(ões) pendente(s)</Badge>
				</span>
			{/if}
			{#if data.operacao.publicacoes.length}
				<ul class="divide-y divide-grey-200/60">
					{#each data.operacao.publicacoes as p (p.id)}
						<li>
							<a class={LINK_ITEM} href={`/conteudo/${p.id}`}>
								<span class="text-brand group-hover:underline">{p.titulo}</span>
								<span class="block text-xs text-grey">{quandoPub(p.data_publicacao)}{p.cliente_nome ? ` · ${p.cliente_nome}` : ''}</span>
							</a>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-grey">Nenhuma publicação programada para os próximos 7 dias.</p>
			{/if}
		</div>
	</Card>
</div>

<!-- Alertas inteligentes — streamed (skeleton enquanto carrega) -->
<Card class="mt-6 max-md:order-1">
	{#await data.alertas}
		<div class="flex items-center justify-between mb-4">
			<h2 class="text-sm font-semibold text-navy">Alertas inteligentes</h2>
			<Skeleton class="h-5 w-20" rounded="full" />
		</div>
		<div class="grid md:grid-cols-3 gap-6">
			{#each Array(3) as _, i (i)}
				<div class="space-y-3">
					<Skeleton class="h-4 w-40" />
					<Skeleton class="h-3 w-full" />
					<Skeleton class="h-3 w-5/6" />
					<Skeleton class="h-3 w-2/3" />
				</div>
			{/each}
		</div>
	{:then alertas}
		{@const total = alertas.contratos.length + alertas.atrasados.length + alertas.semInteracao.length}
		<div class="flex items-center justify-between mb-4">
			<h2 class="text-sm font-semibold text-navy">Alertas inteligentes</h2>
			<Badge tone={total ? 'danger' : 'success'}>
				{total ? `${total} ${total === 1 ? 'alerta' : 'alertas'}` : 'Tudo em dia'}
			</Badge>
		</div>

		{#if total === 0}
			<p class="text-slate">✅ Nenhum alerta no momento. Contratos, publicações e contatos com clientes estão em dia.</p>
		{:else}
			<div class="grid md:grid-cols-3 gap-6">
				<!-- Contratos vencendo -->
				<section>
					<h3 class="flex items-center gap-2 font-semibold text-sm mb-3">
						<span class="size-2.5 rounded-full bg-brand-danger"></span>
						Contratos vencendo <span class="text-grey font-normal">({alertas.contratos.length})</span>
					</h3>
					{#if alertas.contratos.length}
						<ul class="divide-y divide-grey-200/60">
							{#each alertas.contratos as c (c.id)}
								{@const dias = diasAte(c.data_fim)}
								<li>
									<a class={LINK_ITEM} href={`/contratos/${c.id}`}>
										<span class="text-brand group-hover:underline">{c.cliente_nome ?? 'Contrato'}</span>
										<span class="block text-xs {dias !== null && dias < 0 ? 'text-brand-danger' : 'text-grey'}">
											{prazoContratoLabel(dias)} · {formatDateBR(c.data_fim)}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-grey text-sm">Nenhum contrato vencendo.</p>
					{/if}
				</section>

				<!-- Publicações atrasadas -->
				<section>
					<h3 class="flex items-center gap-2 font-semibold text-sm mb-3">
						<span class="size-2.5 rounded-full bg-brand-danger"></span>
						Publicações atrasadas <span class="text-grey font-normal">({data.atrasadas})</span>
					</h3>
					{#if alertas.atrasados.length}
						<ul class="divide-y divide-grey-200/60">
							{#each alertas.atrasados as c (c.id)}
								{@const dias = diasAte(c.data_publicacao.slice(0, 10))}
								<li>
									<a class={LINK_ITEM} href={`/conteudo/${c.id}`}>
										<span class="text-brand group-hover:underline">{c.titulo || 'Sem título'}</span>
										<span class="block text-xs text-brand-danger">
											{prazoContratoLabel(dias)}{c.cliente_nome ? ' · ' + c.cliente_nome : ''}
										</span>
									</a>
								</li>
							{/each}
						</ul>
						{#if data.atrasadas > alertas.atrasados.length}
							<p class="text-sm mt-2"><a class="inline-flex items-center text-brand hover:underline pointer-coarse:min-h-11" href="/calendario?view=lista">+ ver todas no calendário</a></p>
						{/if}
					{:else}
						<p class="text-grey text-sm">Nenhuma publicação atrasada.</p>
					{/if}
				</section>

				<!-- Clientes sem interação -->
				<section>
					<h3 class="flex items-center gap-2 font-semibold text-sm mb-3">
						<span class="size-2.5 rounded-full bg-brand-amber"></span>
						Clientes sem interação <span class="text-grey font-normal">({alertas.semInteracao.length})</span>
					</h3>
					{#if alertas.semInteracao.length}
						<ul class="divide-y divide-grey-200/60">
							{#each alertas.semInteracao as c (c.id)}
								<li>
									<a class={LINK_ITEM} href={`/clientes/${c.id}`}>
										<span class="text-brand group-hover:underline">{c.nome}</span>
										<span class="block text-xs text-grey">
											{c.ultima ? `última interação ${formatDateBR(c.ultima)}` : 'nenhuma interação registrada'}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-grey text-sm">Todos os clientes ativos tiveram interação recente.</p>
					{/if}
				</section>
			</div>
		{/if}
	{:catch}
		<p class="text-brand-danger">Não foi possível carregar os alertas. Tente atualizar a página.</p>
	{/await}
</Card>
</div>
