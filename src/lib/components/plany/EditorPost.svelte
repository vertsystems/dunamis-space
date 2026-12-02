<script lang="ts">
	// Criar / Editar post do Plany (roteiro, tela 3). Cliente e conta, tipo, mídias (com a
	// conferência das regras do Instagram na hora), legenda com contadores, opções avançadas,
	// data e hora em Brasília e a prévia ao lado. Um post agendado pode ser editado até o robô
	// começar a publicar: em "Publicando" a edição trava.
	import { goto } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import {
		ArrowDown,
		ArrowUp,
		Ban,
		ChevronDown,
		Copy,
		ExternalLink,
		GripVertical,
		History,
		Info,
		Lock,
		Trash2,
		Upload,
		TriangleAlert
	} from '@lucide/svelte';
	import { plany, type AcaoDoPost } from '$lib/plany/estado.svelte';
	import {
		FOTOS_ACEITAS,
		LIMITES,
		RECORTES,
		STATUS_POST,
		TIPO,
		TIPOS,
		VIDEOS_ACEITOS,
		conferirMidia,
		contarLegenda,
		deBrasilia,
		diaEmBrasilia,
		horaEmBrasilia,
		nomeDaProporcao,
		nomeDoArquivo,
		podeEditar,
		problemaDoHorario,
		problemasDaLegenda,
		problemasDoConjunto,
		problemasDosColaboradores,
		somarDias,
		type ConferenciaMidia,
		type InfoMidia
	} from '$lib/plany/regras';
	import { CORES_MINIATURA } from '$lib/plany/exemplo';
	import type { PostMidia, TipoPost } from '$lib/plany/tipos';
	import { Badge, Button, Input, Select, Textarea } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';
	import { ICONE_DO_TIPO } from './icones';
	import PreviaInstagram from './PreviaInstagram.svelte';

	let {
		postId = null,
		dataInicial = null,
		clienteInicial = null,
		base = '/dtools/plany'
	}: { postId?: string | null; dataInicial?: string | null; clienteInicial?: string | null; base?: string } = $props();

	// svelte-ignore state_referenced_locally
	const original = postId ? plany.post(postId) : undefined;
	const travado = original ? !podeEditar(original.status) : false;

	type Item = PostMidia & { nome: string; tamanhoBytes: number; urlLocal: string | null; legivel: boolean };

	// ------------------------------------------------------------ campos
	// svelte-ignore state_referenced_locally
	let cliente = $state(original?.cliente_id ?? clienteInicial ?? '');
	let contaId = $state(original?.conta_id ?? '');
	let tipo = $state<TipoPost>(original?.tipo ?? 'feed_foto');
	let legenda = $state(original?.legenda ?? '');
	let colaboradores = $state((original?.colaboradores ?? []).join(', '));
	let textoAlt = $state(original?.texto_alternativo ?? '');
	let capaSeg = $state(original?.capa_momento_ms ? original.capa_momento_ms / 1000 : 0);
	let mostrarNoFeed = $state(original?.mostrar_no_feed ?? true);
	let avancado = $state(false);
	const amanha = somarDias(diaEmBrasilia(new Date()), 1);
	// svelte-ignore state_referenced_locally
	let dia = $state(original?.agendado_para ? diaEmBrasilia(original.agendado_para) : (dataInicial ?? amanha));
	let hora = $state(original?.agendado_para ? horaEmBrasilia(original.agendado_para) : '18:00');
	let itens = $state<Item[]>(
		(original?.midias ?? []).map((m) => ({ ...m, nome: `exemplo-${m.ordem}.${m.tipo === 'video' ? 'mp4' : 'jpg'}`, tamanhoBytes: m.tamanho_bytes ?? 0, urlLocal: null, legivel: true }))
	);
	let tentou = $state(false);
	let arrastado = $state<number | null>(null);

	const contasDoCliente = $derived(plany.contas.filter((c) => c.cliente_id === cliente));
	const conta = $derived(plany.conta(contaId));
	const regra = $derived(TIPO[tipo]);

	// conta escolhida tem de ser do cliente; com uma só, já vem escolhida
	$effect(() => {
		if (contaId && !contasDoCliente.some((c) => c.id === contaId)) contaId = '';
		if (!contaId && contasDoCliente.length === 1) contaId = contasDoCliente[0].id;
	});

	// ------------------------------------------------------------ mídias
	function info(i: Item): InfoMidia {
		return { nome: i.nome, tipo: i.tipo, formato: i.formato ?? '', tamanhoBytes: i.tamanhoBytes, largura: i.largura ?? 0, altura: i.altura ?? 0, duracaoSeg: i.duracao_seg };
	}
	function conferencia(i: Item): ConferenciaMidia {
		if (!i.legivel)
			return { bloqueios: [], avisos: ['Este navegador não abre o arquivo para medir. O servidor confere no upload.'], recortar: false };
		return conferirMidia(info(i), tipo);
	}
	const conferencias = $derived(itens.map(conferencia));

	async function ler(f: File): Promise<Item> {
		const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
		const video = f.type.startsWith('video/') || ext === 'mp4' || ext === 'mov';
		const formato = f.type || (video ? (ext === 'mov' ? 'video/quicktime' : 'video/mp4') : ext === 'heic' || ext === 'heif' ? 'image/heic' : `image/${ext}`);
		const id = crypto.randomUUID();
		const urlLocal = URL.createObjectURL(f);
		const item: Item = {
			id,
			post_id: original?.id ?? '',
			ordem: 0,
			tipo: video ? 'video' : 'imagem',
			url_publica: null,
			largura: null,
			altura: null,
			duracao_seg: null,
			tamanho_bytes: f.size,
			formato,
			nome: f.name,
			tamanhoBytes: f.size,
			urlLocal,
			legivel: true,
			cor: CORES_MINIATURA[itens.length % CORES_MINIATURA.length]
		};
		try {
			if (video) {
				const v = document.createElement('video');
				v.preload = 'metadata';
				v.src = urlLocal;
				await new Promise((ok, falha) => {
					v.onloadedmetadata = ok;
					v.onerror = falha;
				});
				Object.assign(item, { largura: v.videoWidth, altura: v.videoHeight, duracao_seg: Math.round(v.duration * 10) / 10 });
			} else {
				const b = await createImageBitmap(f);
				Object.assign(item, { largura: b.width, altura: b.height });
				b.close();
			}
		} catch {
			item.legivel = false;
		}
		return item;
	}

	async function adicionar(lista: FileList | File[] | null) {
		if (!lista?.length) return;
		const arquivos = [...lista];
		const cabem = regra.maxItens === 1 ? 1 : arquivos.length;
		if (regra.maxItens === 1 && itens.length) itens.forEach((i) => i.urlLocal && URL.revokeObjectURL(i.urlLocal));
		const novos = await Promise.all(arquivos.slice(0, cabem).map(ler));
		itens = (regra.maxItens === 1 ? novos : [...itens, ...novos]).map((m, i) => ({ ...m, ordem: i + 1 }));
	}

	function mover(de: number, para: number) {
		if (para < 0 || para >= itens.length || de === para) return;
		const lista = [...itens];
		const [m] = lista.splice(de, 1);
		lista.splice(para, 0, m);
		itens = lista.map((x, i) => ({ ...x, ordem: i + 1 }));
	}
	function remover(i: number) {
		const m = itens[i];
		if (m.urlLocal) URL.revokeObjectURL(m.urlLocal);
		itens = itens.filter((_, j) => j !== i).map((x, j) => ({ ...x, ordem: j + 1 }));
	}
	/** Recorte pelo centro: na prévia só muda a medida (o corte de verdade vem com o upload). */
	function recortar(i: number, proporcao: number) {
		const m = itens[i];
		if (!m.largura || !m.altura) return;
		const r = m.largura / m.altura;
		const [l, a] = r > proporcao ? [Math.round(m.altura * proporcao), m.altura] : [m.largura, Math.round(m.largura / proporcao)];
		itens[i] = { ...m, largura: l, altura: a };
		toast.info(`Recortada em ${nomeDaProporcao(l, a)}, pelo centro.`);
	}
	onDestroy(() => itens.forEach((i) => i.urlLocal && URL.revokeObjectURL(i.urlLocal)));

	// ------------------------------------------------------------ conferência geral
	const contagem = $derived(contarLegenda(legenda));
	const listaColab = $derived(colaboradores.split(/[,\s]+/).filter(Boolean));
	const quando = $derived(deBrasilia(dia, hora));
	const erroHorario = $derived(problemaDoHorario(quando));

	const problemas = $derived.by(() => {
		const p: string[] = [];
		if (!cliente) p.push('Escolha o cliente.');
		else if (!contaId) p.push('Escolha a conta do Instagram.');
		p.push(...problemasDoConjunto(itens.length, tipo));
		conferencias.forEach((c, i) => c.bloqueios.forEach((b) => p.push(`Mídia ${i + 1}: ${b}`)));
		if (regra.legenda) p.push(...problemasDaLegenda(legenda));
		p.push(...problemasDosColaboradores(listaColab, tipo));
		if (regra.textoAlternativo && [...textoAlt].length > LIMITES.textoAlternativo)
			p.push(`O texto alternativo passa de ${LIMITES.textoAlternativo.toLocaleString('pt-BR')} caracteres.`);
		if (conta && (conta.status === 'desconectada' || conta.status === 'erro')) p.push(`@${conta.usuario} está desconectada: reconecte antes de agendar.`);
		return p;
	});

	function salvar(acao: AcaoDoPost) {
		tentou = true;
		if (!cliente || !contaId) return toast.error(!cliente ? 'Escolha o cliente.' : 'Escolha a conta do Instagram.');
		if (acao !== 'rascunho') {
			if (problemas.length) return toast.error(problemas[0]);
			if (acao === 'agendar' && erroHorario) return toast.error(erroHorario);
		}
		const post = plany.salvar(
			{
				cliente_id: cliente,
				conta_id: contaId,
				tipo,
				legenda: regra.legenda ? legenda : '',
				colaboradores: regra.colaboradores ? listaColab : [],
				texto_alternativo: regra.textoAlternativo && textoAlt.trim() ? textoAlt.trim() : null,
				capa_momento_ms: tipo === 'reels' ? Math.round(capaSeg * 1000) : null,
				mostrar_no_feed: mostrarNoFeed,
				agendado_para: quando?.toISOString() ?? null,
				midias: itens.map(({ nome: _n, tamanhoBytes: _t, urlLocal: _u, legivel: _l, ...m }) => ({ ...m }))
			},
			acao,
			original?.id
		);
		const textos: Record<AcaoDoPost, string> = {
			rascunho: 'Rascunho salvo.',
			agendar: `Agendado para ${dia.slice(8)}/${dia.slice(5, 7)} às ${hora}.`,
			publicar: 'Enviado ao robô: em instantes ele publica (na prévia, de mentira).'
		};
		toast.success(textos[acao]);
		goto(acao === 'publicar' ? `${base}/fila` : base);
		return post;
	}

	const mb = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
	const aceitar = $derived(
		[...(regra.aceita.includes('imagem') ? FOTOS_ACEITAS : []), ...(regra.aceita.includes('video') ? VIDEOS_ACEITOS : []), ...(regra.aceita.includes('imagem') ? ['.heic', '.heif'] : [])].join(',')
	);
</script>

<div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
	<div class="space-y-4">
		{#if original}
			<div class="flex flex-wrap items-center gap-2">
				<Badge tone={STATUS_POST[original.status].tom}>{STATUS_POST[original.status].rotulo}</Badge>
				{#if original.link_publicado}
					<a href={original.link_publicado} target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-sm font-semibold text-brand pointer-coarse:-my-3 pointer-coarse:min-h-11">Ver no Instagram <ExternalLink size={13} /></a>
				{/if}
				<span class="flex-1"></span>
				<Button variant="ghost" size="sm" onclick={() => (plany.historicoDe = original.id)}><History size={15} /> Histórico</Button>
				<Button
					variant="ghost"
					size="sm"
					onclick={() => {
						const c = plany.duplicar(original.id);
						if (c) goto(`${base}/post/${c.id}`);
						toast.success('Cópia criada como rascunho.');
					}}><Copy size={15} /> Duplicar</Button
				>
				{#if !travado}
					<Button
						variant="ghost"
						size="sm"
						onclick={() => {
							plany.cancelar(original.id);
							toast.success('Post cancelado.');
							goto(base);
						}}><Ban size={15} /> Cancelar post</Button
					>
				{/if}
			</div>
			{#if original.status === 'erro' && original.erro_mensagem}
				<p class="flex items-start gap-2 rounded-[var(--radius)] bg-brand-danger/10 px-3 py-2 text-sm text-[#b42318]">
					<TriangleAlert size={16} class="mt-0.5 shrink-0" /><span><strong>Não publicou:</strong> {original.erro_mensagem} Corrija e agende de novo.</span>
				</p>
			{/if}
			{#if travado}
				<p class="flex items-start gap-2 rounded-[var(--radius)] bg-bg px-3 py-2 text-sm text-slate">
					<Lock size={16} class="mt-0.5 shrink-0" />
					{original.status === 'publicando'
						? 'O robô está publicando este post agora: a edição fica travada.'
						: original.status === 'publicado'
							? 'Este post já foi publicado. Para repetir, use Duplicar.'
							: 'Post cancelado. Para usar de novo, use Duplicar.'}
				</p>
			{/if}
		{/if}

		<fieldset disabled={travado} class="space-y-4 disabled:opacity-70">
			<!-- 1. Cliente e conta -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">1. Cliente e conta</h2>
				<div class="grid gap-3 sm:grid-cols-2">
					<Select label="Cliente" name="cliente" bind:value={cliente}>
						<option value="">Escolha…</option>
						{#each plany.clientes.filter((c) => plany.contas.some((x) => x.cliente_id === c.id) || c.id === cliente) as c (c.id)}
							<option value={c.id}>{c.nome}</option>
						{/each}
					</Select>
					<Select label="Conta do Instagram" name="conta" bind:value={contaId} disabled={!cliente || !contasDoCliente.length}>
						<option value="">{cliente && !contasDoCliente.length ? 'Cliente sem conta' : 'Escolha…'}</option>
						{#each contasDoCliente as c (c.id)}
							<option value={c.id}>@{c.usuario}{c.status === 'desconectada' ? ' (desconectada)' : ''}</option>
						{/each}
					</Select>
				</div>
				{#if cliente && !contasDoCliente.length}
					<p class="mt-2 text-xs text-grey">Este cliente ainda não tem conta. <a href="{base}/contas" class="text-brand">Adicionar em Contas</a>.</p>
				{/if}
			</section>

			<!-- 2. Tipo -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">2. Tipo</h2>
				<div class="grid grid-cols-2 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Tipo do post">
					{#each TIPOS as t (t.id)}
						{@const Ico = ICONE_DO_TIPO[t.id]}
						<button
							type="button"
							role="radio"
							aria-checked={tipo === t.id}
							class="flex flex-col items-center gap-1.5 rounded-[var(--radius)] border px-2 py-3 text-xs font-semibold transition-colors {tipo === t.id
								? 'border-brand bg-brand/5 text-navy'
								: 'border-grey-200 text-slate hover:border-grey'}"
							onclick={() => (tipo = t.id)}
						>
							<Ico size={20} class={tipo === t.id ? 'text-brand' : 'text-grey'} />
							{t.rotulo}
						</button>
					{/each}
				</div>
			</section>

			<!-- 3. Mídias -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<div class="mb-3 flex items-baseline justify-between gap-2">
					<h2 class="text-sm font-semibold text-navy">3. Mídias</h2>
					<span class="text-xs text-grey">
						{tipo === 'carrossel' ? `${itens.length} de até ${LIMITES.carrosselMax}` : regra.aceita.includes('video') ? 'MP4 ou MOV' : 'JPEG, PNG, WebP ou HEIC'}
					</span>
				</div>
				<label
					class="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius)] border-2 border-dashed border-grey-200 px-4 py-6 text-center transition-colors hover:border-brand/50 hover:bg-brand/5"
					ondragover={(e) => e.preventDefault()}
					ondrop={(e) => {
						e.preventDefault();
						adicionar(e.dataTransfer?.files ?? null);
					}}
				>
					<Upload size={20} class="text-grey" />
					<!-- Na tela de toque não há o que arrastar: o convite é tocar. -->
					<span class="text-sm font-medium text-navy pointer-coarse:hidden">Arraste {tipo === 'carrossel' ? 'os arquivos' : 'o arquivo'} aqui ou clique para escolher</span>
					<span class="hidden text-sm font-medium text-navy pointer-coarse:inline">Toque para escolher {tipo === 'carrossel' ? 'os arquivos' : 'o arquivo'}</span>
					<span class="text-xs text-grey">
						{regra.aceita.includes('imagem') ? 'Fotos viram JPEG sRGB e ganham nome simples no upload.' : ''}
						{tipo === 'story_video' ? 'Story: 3 a 60 s, até 100 MB.' : tipo === 'reels' ? 'Reels: 3 s a 15 min, até 300 MB.' : ''}
					</span>
					<input type="file" class="sr-only" accept={aceitar} multiple={tipo === 'carrossel'} onchange={(e) => adicionar((e.currentTarget as HTMLInputElement).files)} />
				</label>

				{#if itens.length}
					<ul class="mt-3 space-y-2">
						{#each itens as m, i (m.id)}
							{@const c = conferencias[i]}
							<li
								class="rounded-[var(--radius)] border border-grey-200 p-2 {arrastado === i ? 'opacity-50' : ''}"
								draggable={tipo === 'carrossel'}
								ondragstart={() => (arrastado = i)}
								ondragend={() => (arrastado = null)}
								ondragover={(e) => e.preventDefault()}
								ondrop={() => {
									if (arrastado !== null) mover(arrastado, i);
									arrastado = null;
								}}
							>
								<div class="flex items-center gap-2">
									{#if tipo === 'carrossel'}<GripVertical size={16} class="shrink-0 cursor-grab text-grey" />{/if}
									<span class="w-4 shrink-0 text-right text-xs font-bold tabular-nums text-grey">{m.ordem}</span>
									<span class="size-11 shrink-0 overflow-hidden rounded-[6px]" style:background={m.urlLocal ? '#000' : m.cor}>
										{#if m.urlLocal && m.tipo === 'imagem'}<img src={m.urlLocal} alt="" class="size-full object-cover" />{/if}
										{#if m.urlLocal && m.tipo === 'video'}<!-- svelte-ignore a11y_media_has_caption --><video src={m.urlLocal} class="size-full object-cover" muted></video>{/if}
									</span>
									<div class="min-w-0 flex-1">
										<p class="truncate text-sm text-navy" title={m.nome}>{m.nome}</p>
										<p class="text-xs text-grey">
											{m.tipo === 'video' ? 'Vídeo' : 'Foto'}
											{#if m.largura && m.altura}· {m.largura}×{m.altura} ({nomeDaProporcao(m.largura, m.altura)}){/if}
											{#if m.duracao_seg}· {m.duracao_seg.toLocaleString('pt-BR')} s{/if}
											{#if m.tamanhoBytes}· {mb(m.tamanhoBytes)}{/if}
										</p>
										{#if m.urlLocal}
											<p class="text-xs text-grey">Sobe como <code class="text-slate">{nomeDoArquivo(m.id, m.tipo === 'imagem' ? 'image/jpeg' : (m.formato ?? ''))}</code></p>
										{/if}
									</div>
									{#if tipo === 'carrossel'}
										<button type="button" class="grid size-7 shrink-0 place-items-center rounded text-grey pointer-coarse:size-11 hover:bg-bg hover:text-navy disabled:opacity-30" disabled={i === 0} onclick={() => mover(i, i - 1)} aria-label="Subir"><ArrowUp size={14} /></button>
										<button type="button" class="grid size-7 shrink-0 place-items-center rounded text-grey pointer-coarse:size-11 hover:bg-bg hover:text-navy disabled:opacity-30" disabled={i === itens.length - 1} onclick={() => mover(i, i + 1)} aria-label="Descer"><ArrowDown size={14} /></button>
									{/if}
									<button type="button" class="grid size-7 shrink-0 place-items-center rounded text-grey pointer-coarse:size-11 hover:bg-bg hover:text-brand-danger" onclick={() => remover(i)} aria-label="Tirar"><Trash2 size={14} /></button>
								</div>
								{#each c.bloqueios as b (b)}
									<p class="mt-1.5 flex items-start gap-1.5 text-xs text-[#b42318]"><TriangleAlert size={13} class="mt-px shrink-0" />{b}</p>
								{/each}
								{#if c.recortar}
									<div class="mt-1.5 flex flex-wrap items-center gap-1.5">
										<span class="text-xs text-slate">Recortar em:</span>
										{#each RECORTES as r (r.id)}
											<button type="button" class="rounded-full border border-grey-200 px-2.5 py-0.5 text-xs font-semibold text-navy hover:border-brand hover:text-brand pointer-coarse:min-h-10 pointer-coarse:px-3.5" onclick={() => recortar(i, r.proporcao)}>{r.rotulo}</button>
										{/each}
									</div>
								{/if}
								{#each c.avisos as a (a)}
									<p class="mt-1.5 flex items-start gap-1.5 text-xs text-[#7a5310]"><Info size={13} class="mt-px shrink-0" />{a}</p>
								{/each}
							</li>
						{/each}
					</ul>
				{/if}
				{#each problemasDoConjunto(itens.length, tipo).filter((p) => itens.length > 0 || tentou) as p (p)}
					<p class="mt-2 text-xs text-[#b42318]">{p}</p>
				{/each}
				{#if tipo.startsWith('story')}
					<p class="mt-3 flex items-start gap-1.5 text-xs text-grey">
						<Info size={13} class="mt-px shrink-0" />Música da biblioteca do Instagram e figurinhas interativas (enquete, link) não saem por aqui: o Instagram não publica esses itens por fora do app.
					</p>
				{/if}
			</section>

			<!-- 4. Legenda -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">4. Legenda</h2>
				{#if regra.legenda}
					<Textarea name="legenda" rows={6} bind:value={legenda} placeholder="Escreva a legenda…" />
					<div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
						<span class={contagem.caracteres > LIMITES.legenda ? 'font-semibold text-[#b42318]' : 'text-grey'}
							>{contagem.caracteres.toLocaleString('pt-BR')} / {LIMITES.legenda.toLocaleString('pt-BR')} caracteres</span
						>
						<span class={contagem.hashtags > LIMITES.hashtags ? 'font-semibold text-[#b42318]' : 'text-grey'}>{contagem.hashtags} / {LIMITES.hashtags} hashtags</span>
						<span class={contagem.mencoes > LIMITES.mencoes ? 'font-semibold text-[#b42318]' : 'text-grey'}>{contagem.mencoes} / {LIMITES.mencoes} menções</span>
					</div>
					{#each problemasDaLegenda(legenda) as p (p)}
						<p class="mt-1 text-xs text-[#b42318]">{p}</p>
					{/each}
				{:else}
					<p class="text-sm text-grey">Story não tem legenda.</p>
				{/if}
			</section>

			<!-- 5. Opções avançadas -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
				<button type="button" class="flex w-full items-center justify-between p-4 text-left" onclick={() => (avancado = !avancado)} aria-expanded={avancado}>
					<span class="text-sm font-semibold text-navy">5. Opções avançadas</span>
					<ChevronDown size={16} class="text-grey transition-transform {avancado ? 'rotate-180' : ''}" />
				</button>
				{#if avancado}
					<div class="space-y-4 border-t border-grey-200 p-4">
						{#if regra.colaboradores}
							<div>
								<Input label="Colaboradores (até {LIMITES.colaboradores})" name="colabs" bind:value={colaboradores} placeholder="@parceiro, @outraconta" autocomplete="off" />
								{#each problemasDosColaboradores(listaColab, tipo) as p (p)}<p class="mt-1 text-xs text-[#b42318]">{p}</p>{/each}
							</div>
						{:else}
							<p class="text-xs text-grey">Stories não aceitam colaboradores nem texto alternativo.</p>
						{/if}
						{#if regra.textoAlternativo}
							<div>
								<Textarea label="Texto alternativo (descrição das fotos para leitor de tela)" name="alt" rows={2} bind:value={textoAlt} maxlength={LIMITES.textoAlternativo} />
								<p class="mt-1 text-xs text-grey">{[...textoAlt].length} / {LIMITES.textoAlternativo.toLocaleString('pt-BR')} · só nas fotos de feed e de carrossel</p>
							</div>
						{/if}
						{#if tipo === 'reels'}
							<div>
								<label for="capa" class="mb-1 block text-sm font-medium text-navy">Capa do Reels: momento do vídeo</label>
								<div class="flex items-center gap-3">
									<input id="capa" type="range" min="0" max={Math.max(1, itens[0]?.duracao_seg ?? 30)} step="0.5" bind:value={capaSeg} class="flex-1 accent-[var(--color-brand)]" />
									<span class="w-14 text-right text-sm tabular-nums text-slate">{capaSeg.toLocaleString('pt-BR')} s</span>
								</div>
								<p class="mt-1 text-xs text-grey">Ou mande uma imagem própria para a capa (JPEG, 9:16) — entra com o upload de verdade.</p>
							</div>
							<label class="flex items-center gap-2 text-sm text-navy pointer-coarse:min-h-11">
								<input type="checkbox" bind:checked={mostrarNoFeed} class="size-4 accent-[var(--color-brand)]" /> Mostrar o Reels também no feed
							</label>
						{/if}
					</div>
				{/if}
			</section>

			<!-- 6. Data e hora -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">6. Data e hora <span class="font-normal text-grey">(horário de Brasília)</span></h2>
				<!-- Dia e hora lado a lado também no celular, cada um com metade da linha. -->
				<div class="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
					<Input label="Dia" name="dia" type="date" bind:value={dia} min={diaEmBrasilia(new Date())} wrapperClass="min-w-0" />
					<Input label="Hora" name="hora" type="time" bind:value={hora} step="300" wrapperClass="min-w-0" />
				</div>
				{#if erroHorario && (tentou || original)}
					<p class="mt-2 text-xs text-[#b42318]">{erroHorario}</p>
				{:else if !erroHorario}
					<p class="mt-2 text-xs text-grey">Pode editar até o robô começar a publicar.</p>
				{/if}
			</section>
		</fieldset>

		{#if tentou && problemas.length}
			<div class="rounded-[var(--radius)] bg-brand-danger/10 px-3 py-2 text-sm text-[#b42318]">
				<p class="font-semibold">Antes de agendar:</p>
				<ul class="ml-4 list-disc">
					{#each problemas as p (p)}<li>{p}</li>{/each}
				</ul>
			</div>
		{/if}

		{#if !travado}
			<!-- Computador (1024+): barra presa no pé, como antes; ali o SOS fica sobre a coluna da
			     prévia. Celular e tablet: no fim do formulário. Presa, ela ficava embaixo do botão SOS
			     (que cobria o "Agendar", no canto de baixo à direita) e, no celular, tomava duas linhas
			     da tela. No celular "Agendar" vem em cima, com a largura toda. -->
			<div class="grid grid-cols-2 gap-2 border-t border-grey-200 py-3 md:flex md:flex-wrap md:justify-end lg:sticky lg:bottom-0 lg:z-10 lg:-mx-1 lg:bg-bg/95 lg:px-1 lg:backdrop-blur">
				<Button variant="ghost" onclick={() => goto(base)} class="max-md:order-4 max-md:col-span-2">Voltar</Button>
				<Button variant="secondary" onclick={() => salvar('rascunho')} class="max-md:order-2">Salvar rascunho</Button>
				<Button variant="secondary" onclick={() => salvar('publicar')} class="max-md:order-3">Publicar agora</Button>
				<Button onclick={() => salvar('agendar')} class="max-md:order-1 max-md:col-span-2">Agendar</Button>
			</div>
		{/if}
	</div>

	<!-- 7. Prévia -->
	<aside class="space-y-2 lg:sticky lg:top-4">
		<p class="text-xs font-semibold uppercase tracking-wide text-grey">Prévia</p>
		<PreviaInstagram
			usuario={conta?.usuario ?? 'conta'}
			foto={conta?.foto_url ?? null}
			{tipo}
			midias={itens.map((m) => ({ id: m.id, tipo: m.tipo, largura: m.largura, altura: m.altura, cor: m.cor, urlLocal: m.urlLocal }))}
			legenda={regra.legenda ? legenda : ''}
			colaboradores={regra.colaboradores ? listaColab : []}
			{mostrarNoFeed}
		/>
		<p class="text-center text-xs text-grey">Simulação aproximada de como sai no Instagram.</p>
	</aside>
</div>
