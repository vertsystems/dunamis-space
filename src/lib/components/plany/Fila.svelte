<script lang="ts">
	// Fila do Plany (roteiro, tela 2): os próximos posts em ordem de data e hora, com filtros
	// por cliente, status e período. Ações em cada linha: editar, duplicar, publicar agora,
	// cancelar e histórico. A aba "Com erro" fica em destaque, com o motivo em português.
	import { goto } from '$app/navigation';
	import { Ban, Copy, Eye, History, Pencil, SendHorizontal, TriangleAlert, ExternalLink } from '@lucide/svelte';
	import { plany } from '$lib/plany/estado.svelte';
	import { STATUS_POST, TIPO, dataHoraCurta, podeEditar } from '$lib/plany/regras';
	import { podeDuplicar } from '$lib/plany/limpeza';
	import type { Post, StatusPost } from '$lib/plany/tipos';
	import { Badge, DataTable, EmptyState } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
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

	const columns: ColumnDef<Post>[] = [
		// md:px-3: o mesmo recuo das células (o da DataTable é maior e a tabela passava da largura).
		{ id: 'post', enableSorting: false, meta: { label: 'Post', thClass: 'md:px-3' } },
		{ id: 'cliente', enableSorting: false, meta: { label: 'Cliente e conta', thClass: 'md:px-3' } },
		// Abaixo de 1280 a coluna Legenda some e a legenda desce para a célula do cliente: com ela,
		// o status e as ações ficavam fora do quadro no tablet e no computador estreito.
		{ id: 'legenda', enableSorting: false, meta: { label: 'Legenda', thClass: 'md:px-3 md:max-xl:hidden' } },
		{ id: 'data', enableSorting: false, meta: { label: 'Data e hora', thClass: 'md:px-3' } },
		{ id: 'status', enableSorting: false, meta: { label: 'Status', thClass: 'md:px-3' } },
		{ id: 'acoes', enableSorting: false, meta: { label: 'Ações', rotuloCelular: '', thClass: 'text-right md:px-3' } }
	];
	// Botão de ícone das ações: 44 px no toque.
	const acao = 'grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:bg-bg pointer-coarse:size-11';

	/** O post que está gravando: os botões dele ficam parados até voltar. */
	let ocupado = $state<string | null>(null);
	async function fazer(p: Post, acao: () => Promise<void>) {
		if (ocupado) return;
		ocupado = p.id;
		try {
			await acao();
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Não deu para gravar. Tente de novo.');
		} finally {
			ocupado = null;
		}
	}
	const duplicar = (p: Post) =>
		fazer(p, async () => {
			const id = await plany.duplicar(p.id);
			toast.action('Cópia criada como rascunho, sem data.', 'Abrir', () => goto(`${base}/post/${id}`), 'success');
		});
	const publicarAgora = (p: Post) =>
		fazer(p, async () => {
			await plany.publicarAgora(p.id);
			toast.info('Na fila do robô: ele publica em até 1 minuto (em simulação).');
		});
	const cancelar = (p: Post) =>
		fazer(p, async () => {
			if (!confirm('Cancelar este post? Ele sai da fila e não volta. Para usar de novo, só duplicando.')) return;
			await plany.cancelar(p.id);
			toast.action('Post cancelado.', 'Ver histórico', () => (plany.historicoDe = p.id));
		});
</script>

{#snippet legendaDe(p: Post)}
	<p class="truncate text-slate">{p.legenda || (p.tipo.startsWith('story') ? 'Story (sem legenda)' : '—')}</p>
	{#if p.status === 'erro' && p.erro_mensagem}
		<p class="mt-1 flex items-start gap-1 text-xs whitespace-normal text-[#b42318]">
			<TriangleAlert size={13} class="mt-px shrink-0" />{p.erro_mensagem}
		</p>
	{:else if p.proxima_tentativa_em && p.status === 'agendado'}
		<p class="mt-1 text-xs whitespace-normal text-[#7a5310]">
			{p.erro_mensagem ? `${p.erro_mensagem} ` : ''}Nova tentativa às {dataHoraCurta(p.proxima_tentativa_em).split(', ').at(-1)} ({p.tentativas}ª falhou).
		</p>
	{:else if p.status === 'publicando'}
		<p class="mt-1 text-xs text-[#7a5310]">O robô está publicando agora.</p>
	{/if}
{/snippet}

<div class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
	<div class="flex flex-wrap items-center justify-between gap-3 border-b border-grey-200 p-3">
		<!-- As abas rolam na própria faixa no celular, sem quebrar "Com erro" em duas linhas. -->
		<div class="inline-flex max-w-full overflow-x-auto rounded-[var(--radius)] bg-bg p-0.5 [scrollbar-width:none]" role="tablist">
			{#each ABAS as a (a.id)}
				<button
					role="tab"
					aria-selected={aba === a.id}
					class="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[calc(var(--radius)-0.15rem)] px-3 py-1.5 text-xs font-semibold transition-colors pointer-coarse:min-h-10 {aba === a.id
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
						class="rounded-full px-1.5 text-[11px] tabular-nums {a.id === 'erro' && a.n ? 'bg-brand-danger text-white' : 'bg-grey-200/60 text-slate'}"
						>{a.n}</span
					>
				</button>
			{/each}
		</div>
		<!-- Celular: cada select com a largura do seu texto (sem min-w-0). Se status e período não
		     couberem lado a lado, descem um embaixo do outro em vez de cortar "Todos os statu…". -->
		<div class="flex flex-wrap items-center gap-2 max-sm:w-full">
			<select bind:value={cliente} class="h-8 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy pointer-coarse:h-11 max-sm:w-full" aria-label="Cliente">
				<option value="">Todos os clientes</option>
				{#each plany.clientes.filter((c) => plany.contas.some((x) => x.cliente_id === c.id)) as c (c.id)}
					<option value={c.id}>{c.nome}</option>
				{/each}
			</select>
			{#if aba !== 'erro'}
				<select bind:value={status} class="h-8 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy pointer-coarse:h-11 max-sm:flex-1" aria-label="Status">
					<option value="">Todos os status</option>
					{#each STATUS_DA_ABA[aba] as s (s)}
						<option value={s}>{STATUS_POST[s].rotulo}</option>
					{/each}
				</select>
				<select bind:value={periodo} class="h-8 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-sm text-navy pointer-coarse:h-11 max-sm:flex-1" aria-label="Período">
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
		<!-- DataTable: no celular cada post vira um cartão (a tabela de seis colunas rolava de lado e
		     escondia a data, o status e as ações). A ordem é a da fila, sem ordenar por coluna. -->
		<DataTable {columns} data={linhas}>
			{#snippet row(r)}
				{@const p = r.original}
				{@const c = conta(p)}
				{@const st = STATUS_POST[p.status]}
				<tr class="border-b border-grey-200 last:border-0 hover:bg-bg/50">
					<td class="px-3 py-2">
						<div class="flex items-center gap-2">
							<Miniatura post={p} tamanho={36} />
							<!-- Tablet: só a miniatura (o tipo fica para o leitor de tela), para a linha caber. -->
							<span class="text-xs font-medium text-slate max-md:text-sm max-md:font-semibold max-md:text-navy md:max-lg:sr-only lg:whitespace-nowrap">{TIPO[p.tipo].rotulo}{p.tipo === 'carrossel' ? ` · ${p.midias.length}` : ''}</span>
						</div>
					</td>
					<!-- Tablet e computador estreito (768–1279): esta coluna fica com o que sobra da linha
					     (w-full + max-w-0) e corta nome, conta e legenda com reticências. -->
					<td class="px-3 py-2 md:max-xl:w-full md:max-xl:max-w-0">
						<!-- Um bloco só: no cartão do celular, nome e @ ficam um embaixo do outro. -->
						<div class="min-w-0">
							<p class="font-medium text-navy md:max-xl:truncate" title={plany.cliente(p.cliente_id)?.nome}>{plany.cliente(p.cliente_id)?.nome}</p>
							<p class="text-xs text-grey md:max-xl:truncate">@{c?.usuario}</p>
							<!-- Sem coluna própria nessa faixa, a legenda (e o erro) vem aqui. -->
							<div class="mt-1 hidden md:max-xl:block">{@render legendaDe(p)}</div>
						</div>
					</td>
					<!-- xl: a coluna ocupa o que sobra da linha e corta a legenda (w-full + max-w-0),
					     em vez de empurrar o status e as ações para fora do quadro. -->
					<td class="px-3 py-2 max-md:max-w-none md:max-xl:hidden xl:w-full xl:max-w-0" data-celular="cheio">
						{@render legendaDe(p)}
					</td>
					<td class="whitespace-nowrap px-3 py-2 tabular-nums text-slate">{p.agendado_para ? dataHoraCurta(p.agendado_para) : 'Sem data'}</td>
					<td class="px-3 py-2"><Badge tone={st.tom}>{st.rotulo}</Badge></td>
					<td class="px-3 py-2">
						<div class="flex justify-end gap-0.5">
							{#if p.link_publicado}
								<a href={p.link_publicado} target="_blank" rel="noopener" class="{acao} hover:text-brand" title="Ver no Instagram" aria-label="Ver no Instagram"><ExternalLink size={15} /></a>
							{/if}
							{#if plany.podeEditar}
								{#if podeEditar(p.status)}
									<button class="{acao} hover:text-navy" title="Editar" aria-label="Editar" onclick={() => goto(`${base}/post/${p.id}`)}><Pencil size={15} /></button>
								{/if}
								{#if podeDuplicar(p)}<button class="{acao} hover:text-navy disabled:opacity-40" title="Duplicar" aria-label="Duplicar" disabled={ocupado === p.id} onclick={() => duplicar(p)}><Copy size={15} /></button>{/if}
								{#if p.status === 'agendado' || p.status === 'erro' || p.status === 'rascunho'}
									<button class="{acao} hover:text-brand disabled:opacity-40" title="Publicar agora" aria-label="Publicar agora" disabled={ocupado === p.id} onclick={() => publicarAgora(p)}><SendHorizontal size={15} /></button>
									<button class="{acao} hover:text-brand-danger disabled:opacity-40" title="Cancelar" aria-label="Cancelar" disabled={ocupado === p.id} onclick={() => cancelar(p)}><Ban size={15} /></button>
								{/if}
							{:else if p.status !== 'publicando'}
								<button class="{acao} hover:text-navy" title="Ver o post" aria-label="Ver o post" onclick={() => goto(`${base}/post/${p.id}`)}><Eye size={15} /></button>
							{/if}
							<button class="{acao} hover:text-navy" title="Histórico" aria-label="Histórico" onclick={() => (plany.historicoDe = p.id)}><History size={15} /></button>
						</div>
					</td>
				</tr>
			{/snippet}
		</DataTable>
	{/if}
</div>
