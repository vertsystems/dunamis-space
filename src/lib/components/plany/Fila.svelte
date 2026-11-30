<script lang="ts">
	// Fila do Plany (roteiro, tela 2): os próximos posts em ordem de data e hora, com filtros
	// por cliente, status e período. Ações em cada linha: editar, duplicar, publicar agora,
	// cancelar e histórico. A aba "Com erro" fica em destaque, com o motivo em português.
	import { goto } from '$app/navigation';
	import { Ban, Copy, History, Pencil, SendHorizontal, TriangleAlert, ExternalLink } from '@lucide/svelte';
	import { plany } from '$lib/plany/estado.svelte';
	import { STATUS_POST, TIPO, dataHoraCurta, podeEditar } from '$lib/plany/regras';
	import type { Post, StatusPost } from '$lib/plany/tipos';
	import { Badge, EmptyState } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';
	import Miniatura from './Miniatura.svelte';

	let { base = '/dtools/plany', abaInicial = 'proximos' }: { base?: string; abaInicial?: 'proximos' | 'erro' | 'feitos' } = $props();

	// svelte-ignore state_referenced_locally
	let aba = $state<'proximos' | 'erro' | 'feitos'>(abaInicial);
	let cliente = $state('');
	let status = $state<'' | StatusPost>('');
	let periodo = $state<'7' | '30' | '90' | ''>('30');

	const ABAS = $derived([
		{ id: 'proximos', rotulo: 'Próximos', n: plany.posts.filter((p) => ['rascunho', 'agendado', 'publicando'].includes(p.status)).length },
		{ id: 'erro', rotulo: 'Com erro', n: plany.comErro },
		{ id: 'feitos', rotulo: 'Publicados e cancelados', n: plany.posts.filter((p) => p.status === 'publicado' || p.status === 'cancelado').length }
	] as const);

	const STATUS_DA_ABA: Record<typeof aba, StatusPost[]> = {
		proximos: ['agendado', 'publicando', 'rascunho'],
		erro: ['erro'],
		feitos: ['publicado', 'cancelado']
	};

	const linhas = $derived.by(() => {
		const agora = Date.now();
		const dias = periodo ? Number(periodo) * 86_400_000 : Infinity;
		const lista = plany.posts.filter((p) => {
			if (!STATUS_DA_ABA[aba].includes(p.status)) return false;
			if (status && p.status !== status) return false;
			if (cliente && p.cliente_id !== cliente) return false;
			if (aba !== 'erro' && p.agendado_para && periodo) {
				const t = new Date(p.agendado_para).getTime();
				// Próximos olha para a frente; publicados e cancelados, para trás
				if (aba === 'proximos' ? t > agora + dias : t < agora - dias) return false;
			}
			return true;
		});
		const chave = (p: Post) => p.agendado_para ?? '9999';
		return lista.sort((a, b) => (aba === 'feitos' ? chave(b).localeCompare(chave(a)) : chave(a).localeCompare(chave(b))));
	});

	const conta = (p: Post) => plany.conta(p.conta_id);

	function duplicar(p: Post) {
		const novo = plany.duplicar(p.id);
		if (novo) toast.action('Cópia criada como rascunho, sem data.', 'Abrir', () => goto(`${base}/post/${novo.id}`), 'success');
	}
	function publicarAgora(p: Post) {
		plany.publicarAgora(p.id);
		toast.info('Enviado ao robô: em instantes ele publica (na prévia, de mentira).');
	}
	function cancelar(p: Post) {
		plany.cancelar(p.id);
		toast.action('Post cancelado.', 'Ver histórico', () => (plany.historicoDe = p.id));
	}
</script>

<div class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-grey-200 p-3">
		<div class="inline-flex rounded-[var(--radius)] bg-bg p-0.5" role="tablist">
			{#each ABAS as a (a.id)}
				<button
					role="tab"
					aria-selected={aba === a.id}
					class="inline-flex items-center gap-1.5 rounded-[calc(var(--radius)-0.15rem)] px-3 py-1.5 text-xs font-semibold transition-colors {aba === a.id
						? 'bg-surface text-navy shadow-sm'
						: 'text-grey hover:text-navy'}"
					onclick={() => {
						aba = a.id;
						status = '';
					}}
				>
					{#if a.id === 'erro'}<TriangleAlert size={13} class={a.n ? 'text-brand-danger' : ''} />{/if}
					{a.rotulo}
					<span
						class="rounded-full px-1.5 text-[10px] tabular-nums {a.id === 'erro' && a.n ? 'bg-brand-danger text-white' : 'bg-grey-200/60 text-slate'}"
						>{a.n}</span
					>
				</button>
			{/each}
		</div>
		<div class="flex flex-wrap items-center gap-2">
			<select bind:value={cliente} class="h-8 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy" aria-label="Cliente">
				<option value="">Todos os clientes</option>
				{#each plany.clientes.filter((c) => plany.contas.some((x) => x.cliente_id === c.id)) as c (c.id)}
					<option value={c.id}>{c.nome}</option>
				{/each}
			</select>
			{#if aba !== 'erro'}
				<select bind:value={status} class="h-8 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy" aria-label="Status">
					<option value="">Todos os status</option>
					{#each STATUS_DA_ABA[aba] as s (s)}
						<option value={s}>{STATUS_POST[s].rotulo}</option>
					{/each}
				</select>
				<select bind:value={periodo} class="h-8 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy" aria-label="Período">
					<option value="7">{aba === 'proximos' ? 'Próximos 7 dias' : 'Últimos 7 dias'}</option>
					<option value="30">{aba === 'proximos' ? 'Próximos 30 dias' : 'Últimos 30 dias'}</option>
					<option value="90">{aba === 'proximos' ? 'Próximos 90 dias' : 'Últimos 90 dias'}</option>
					<option value="">Qualquer data</option>
				</select>
			{/if}
		</div>
	</div>

	{#if linhas.length === 0}
		<EmptyState
			icon={aba === 'erro' ? 'check' : 'calendar'}
			title={aba === 'erro' ? 'Nenhum post com erro' : 'Nada por aqui'}
			description={aba === 'erro' ? 'Quando o robô não conseguir publicar, o post aparece aqui com o motivo.' : 'Mude os filtros ou crie um post.'}
		/>
	{:else}
		<div class="overflow-x-auto">
			<table class="w-full text-sm">
				<thead>
					<tr class="border-b border-grey-200 text-left text-xs uppercase tracking-wide text-grey">
						<th class="px-3 py-2 font-semibold">Post</th>
						<th class="px-3 py-2 font-semibold">Cliente e conta</th>
						<th class="px-3 py-2 font-semibold">Legenda</th>
						<th class="px-3 py-2 font-semibold">Data e hora</th>
						<th class="px-3 py-2 font-semibold">Status</th>
						<th class="px-3 py-2 text-right font-semibold">Ações</th>
					</tr>
				</thead>
				<tbody>
					{#each linhas as p (p.id)}
						{@const c = conta(p)}
						{@const st = STATUS_POST[p.status]}
						<tr class="border-b border-grey-200 last:border-0 hover:bg-bg/50">
							<td class="px-3 py-2">
								<div class="flex items-center gap-2">
									<Miniatura post={p} tamanho={36} />
									<span class="text-xs font-medium text-slate">{TIPO[p.tipo].rotulo}{p.tipo === 'carrossel' ? ` · ${p.midias.length}` : ''}</span>
								</div>
							</td>
							<td class="px-3 py-2">
								<p class="font-medium text-navy">{plany.cliente(p.cliente_id)?.nome}</p>
								<p class="text-xs text-grey">@{c?.usuario}</p>
							</td>
							<td class="max-w-[280px] px-3 py-2">
								<p class="truncate text-slate">{p.legenda || (p.tipo.startsWith('story') ? 'Story (sem legenda)' : '—')}</p>
								{#if p.status === 'erro' && p.erro_mensagem}
									<p class="mt-1 flex items-start gap-1 text-xs whitespace-normal text-[#b42318]">
										<TriangleAlert size={13} class="mt-px shrink-0" />{p.erro_mensagem}
									</p>
								{:else if p.proxima_tentativa_em && p.status === 'agendado'}
									<p class="mt-1 text-xs text-[#7a5310]">Nova tentativa às {dataHoraCurta(p.proxima_tentativa_em).split(', ').at(-1)}</p>
								{/if}
							</td>
							<td class="whitespace-nowrap px-3 py-2 tabular-nums text-slate">{p.agendado_para ? dataHoraCurta(p.agendado_para) : 'Sem data'}</td>
							<td class="px-3 py-2"><Badge tone={st.tom}>{st.rotulo}</Badge></td>
							<td class="px-3 py-2">
								<div class="flex justify-end gap-0.5">
									{#if p.link_publicado}
										<a href={p.link_publicado} target="_blank" rel="noopener" class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:bg-bg hover:text-brand" title="Ver no Instagram" aria-label="Ver no Instagram"><ExternalLink size={15} /></a>
									{/if}
									{#if podeEditar(p.status)}
										<button class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:bg-bg hover:text-navy" title="Editar" aria-label="Editar" onclick={() => goto(`${base}/post/${p.id}`)}><Pencil size={15} /></button>
									{/if}
									<button class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:bg-bg hover:text-navy" title="Duplicar" aria-label="Duplicar" onclick={() => duplicar(p)}><Copy size={15} /></button>
									{#if p.status === 'agendado' || p.status === 'erro' || p.status === 'rascunho'}
										<button class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:bg-bg hover:text-brand" title="Publicar agora" aria-label="Publicar agora" onclick={() => publicarAgora(p)}><SendHorizontal size={15} /></button>
										<button class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:bg-bg hover:text-brand-danger" title="Cancelar" aria-label="Cancelar" onclick={() => cancelar(p)}><Ban size={15} /></button>
									{/if}
									<button class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:bg-bg hover:text-navy" title="Histórico" aria-label="Histórico" onclick={() => (plany.historicoDe = p.id)}><History size={15} /></button>
								</div>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
