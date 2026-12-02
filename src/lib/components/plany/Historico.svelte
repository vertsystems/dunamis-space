<script lang="ts">
	// Histórico do post (roteiro, tela 5): painel lateral com a linha do tempo. Mostra quem
	// fez cada ação; quando foi o robô, aparece "Robô". Abre por plany.historicoDe e lê os
	// eventos do banco ao abrir (e de novo a cada recarga dos dados, para o robô aparecer).
	import { fade, fly } from 'svelte/transition';
	import { untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { travarRolagem } from '$lib/travaRolagem';
	import { Bot, CalendarClock, CircleCheck, CircleX, ExternalLink, Pencil, Plus, RefreshCw, Ban, X } from '@lucide/svelte';
	import { plany } from '$lib/plany/estado.svelte';
	import { STATUS_POST, TIPO, dataHoraCurta, dataHoraLonga } from '$lib/plany/regras';
	import type { PostEvento } from '$lib/plany/tipos';
	import { Badge } from '$lib/components/ui';
	import Miniatura from './Miniatura.svelte';

	const post = $derived(plany.historicoDe ? plany.post(plany.historicoDe) : undefined);
	const conta = $derived(post ? plany.conta(post.conta_id) : undefined);
	const eventos = $derived(post ? [...plany.eventosDo(post.id)].reverse() : []);
	let lendo = $state(false);

	$effect(() => {
		const id = post?.id;
		void plany.geracao;
		if (!id) return;
		// untrack: ler a lista aqui faria a gravação dela rodar este efeito de novo, sem fim
		untrack(() => {
			lendo = !plany.eventos[id];
			plany.carregarEventos(id).finally(() => (lendo = false));
		});
	});

	const fechar = () => (plany.historicoDe = null);

	// No celular o painel vira folha de baixo (como o Modal); aberto, o fundo não rola.
	const celular = new MediaQuery('max-width: 767.98px');
	$effect(() => {
		if (!post) return;
		return travarRolagem();
	});

	const ROTULO: Record<PostEvento['evento'], { texto: string; icone: typeof Plus; cor: string }> = {
		criado: { texto: 'Criado', icone: Plus, cor: 'text-slate bg-bg' },
		editado: { texto: 'Editado', icone: Pencil, cor: 'text-slate bg-bg' },
		agendado: { texto: 'Agendado', icone: CalendarClock, cor: 'text-brand bg-brand/10' },
		tentativa: { texto: 'Tentativa de publicação', icone: RefreshCw, cor: 'text-[#7a5310] bg-brand-amber/15' },
		publicado: { texto: 'Publicado', icone: CircleCheck, cor: 'text-[#067647] bg-brand-green/12' },
		erro: { texto: 'Erro', icone: CircleX, cor: 'text-[#b42318] bg-brand-danger/12' },
		cancelado: { texto: 'Cancelado', icone: Ban, cor: 'text-slate bg-bg' }
	};

	function detalhe(e: PostEvento): string | null {
		const d = e.detalhes as Record<string, string | number | boolean | undefined>;
		if (e.evento === 'agendado' && d.publicarAgora) return 'Publicar agora';
		if (e.evento === 'agendado' && d.de && d.para) return `De ${dataHoraCurta(String(d.de))} para ${dataHoraCurta(String(d.para))}`;
		if (e.evento === 'agendado' && d.para) return `Para ${dataHoraCurta(String(d.para))}`;
		if (e.evento === 'tentativa' && d.numero) return `${d.numero}ª tentativa`;
		if (e.evento === 'erro' && d.mensagem) return String(d.mensagem);
		const campos = (e.detalhes as { campos?: string[] }).campos;
		if (e.evento === 'editado' && campos?.length) return `Mudou: ${campos.join(', ')}`;
		if (e.evento === 'criado' && d.copiaDe) return 'Cópia de outro post (Duplicar)';
		if (e.evento === 'cancelado' && d.estava === 'erro') return 'Estava com erro';
		return null;
	}

	function tecla(ev: KeyboardEvent) {
		if (ev.key === 'Escape' && plany.historicoDe) fechar();
	}
</script>

<svelte:window onkeydown={tecla} />

{#if post}
	<div class="fixed inset-0 z-50 bg-navy/30" transition:fade={{ duration: 150 }} onclick={fechar} aria-hidden="true"></div>
	<aside
		class="fixed z-50 flex flex-col border-grey-200 bg-surface shadow-2xl max-md:inset-x-0 max-md:bottom-0 max-md:max-h-[calc(100dvh-0.75rem)] max-md:rounded-t-[var(--radius-xl)] max-md:border-t md:inset-y-0 md:right-0 md:w-full md:max-w-[420px] md:border-l"
		transition:fly={celular.current ? { y: 420, duration: 200 } : { x: 420, duration: 200 }}
		aria-label="Histórico do post"
	>
		<header class="flex shrink-0 items-start gap-3 border-b border-grey-200 p-4">
			<Miniatura {post} tamanho={44} />
			<div class="min-w-0 flex-1">
				<p class="text-sm font-semibold text-navy">{TIPO[post.tipo].rotulo} · @{conta?.usuario}</p>
				<p class="mt-0.5 text-xs text-grey">
					{post.agendado_para ? dataHoraCurta(post.agendado_para) : 'Sem data'} · {plany.cliente(post.cliente_id)?.nome}
				</p>
				<div class="mt-1.5"><Badge tone={STATUS_POST[post.status].tom}>{STATUS_POST[post.status].rotulo}</Badge></div>
			</div>
			<button class="grid shrink-0 place-items-center rounded-[var(--radius-sm)] p-1.5 text-grey hover:bg-bg hover:text-navy pointer-coarse:-mr-2 pointer-coarse:-mt-1.5 pointer-coarse:size-11" onclick={fechar} aria-label="Fechar histórico">
				<X size={18} />
			</button>
		</header>

		{#if post.link_publicado}
			<a
				href={post.link_publicado}
				target="_blank"
				rel="noopener"
				class="mx-4 mt-3 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-brand no-underline hover:underline"
			>
				Ver no Instagram <ExternalLink size={14} />
			</a>
		{/if}
		{#if post.status === 'erro' && post.erro_mensagem}
			<p class="mx-4 mt-3 rounded-[var(--radius)] bg-brand-danger/10 px-3 py-2 text-sm text-[#b42318]">{post.erro_mensagem}</p>
		{/if}

		<ol class="min-h-0 flex-1 space-y-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+var(--ds-safe-bottom,0px))]">
			{#if lendo && !eventos.length}
				<li class="text-sm text-grey">Carregando o histórico…</li>
			{/if}
			{#each eventos as e, i (e.id)}
				{@const r = ROTULO[e.evento]}
				{@const Ico = r.icone}
				{@const extra = detalhe(e)}
				<li class="relative flex gap-3 pb-4">
					{#if i < eventos.length - 1}
						<span class="absolute left-[13px] top-7 bottom-0 w-px bg-grey-200" aria-hidden="true"></span>
					{/if}
					<span class="relative grid size-7 shrink-0 place-items-center rounded-full {r.cor}"><Ico size={14} /></span>
					<div class="min-w-0 flex-1 pt-0.5">
						<p class="text-sm font-medium text-navy">{r.texto}</p>
						{#if extra}<p class="mt-0.5 text-xs text-slate">{extra}</p>{/if}
						{#if e.evento === 'publicado' && (e.detalhes as { link?: string }).link}
							<a href={(e.detalhes as { link: string }).link} target="_blank" rel="noopener" class="text-xs text-brand">abrir o post</a>
						{/if}
						<p class="mt-0.5 flex items-center gap-1 text-xs text-grey">
							{#if e.usuario_id === null}<Bot size={12} /> Robô{:else}{e.usuario_nome}{/if}
							· {dataHoraLonga(e.criado_em)}
						</p>
					</div>
				</li>
			{/each}
		</ol>
	</aside>
{/if}
