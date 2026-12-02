<script lang="ts">
	// As actions do módulo moram todas em /comercial (ver comercial.svelte.ts).
	// Aqui elas PRECISAM ser absolutas: o drawer abre de qualquer tela do módulo,
	// e um `?/acao` relativo resolveria para a rota atual — em /comercial/contatos
	// isso vira uma rota sem action nenhuma, e salvar responde "Erro ao salvar".
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { ACTIONS } from '$lib/comercial.svelte';
	import { travarRolagem } from '$lib/travaRolagem';
	import { Badge, Button, Input, Select } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { Globe } from '@lucide/svelte';
	import WhatsappIcon from '$lib/components/icons/WhatsappIcon.svelte';
	import InstagramIcon from '$lib/components/icons/InstagramIcon.svelte';
	import CrmNegocioForm from './CrmNegocioForm.svelte';
	import CrmContatoForm from './CrmContatoForm.svelte';
	import {
		ATIVIDADE_TIPOS,
		MOTIVOS_PERDA,
		atividadeTipo,
		formatBRL,
		formatData,
		formatDataHora,
		negocioStatusLabel,
		negocioStatusTone,
		stageDot,
		vencimentoDe,
		vencimentoTone,
		type Negocio,
		type Contato,
		type Atividade,
		type Stage,
		type Colaborador
	} from '$lib/crm';

	// Acesso rápido (WhatsApp/Instagram/Site) — normaliza os campos em URLs.
	function instaUrl(v: string | null): string | null {
		if (!v) return null;
		const s = v.trim();
		if (!s) return null;
		return /^https?:\/\//i.test(s) ? s : `https://instagram.com/${s.replace(/^@/, '')}`;
	}
	function siteUrl(v: string | null): string | null {
		if (!v) return null;
		const s = v.trim();
		if (!s) return null;
		return /^https?:\/\//i.test(s) ? s : `https://${s}`;
	}
	function whatsUrl(tel: string | null): string | null {
		if (!tel) return null;
		const d = tel.replace(/\D/g, '');
		if (d.length < 8) return null;
		return `https://wa.me/${d.startsWith('55') ? d : `55${d}`}`;
	}

	let {
		open = false,
		tipo,
		id,
		negocios = [],
		contatos = [],
		atividades = [],
		stages = [],
		colaboradores = [],
		clientes = [],
		pipelineAtivoId = null,
		podeEditar = false,
		podeExcluir = false,
		onClose,
		onToggleAtividade,
		onOpenNegocio,
		onOpenContato
	}: {
		open?: boolean;
		tipo: 'negocio' | 'contato';
		id: string | null;
		negocios?: Negocio[];
		contatos?: Contato[];
		atividades?: Atividade[];
		stages?: Stage[];
		colaboradores?: Colaborador[];
		clientes?: { id: string; nome: string }[];
		/** Gate de UI: nenhum componente do CRM checava permissão, então quem tinha
		    só "ver" via os botões e batia num 403 de tela cheia ao clicar. */
		podeEditar?: boolean;
		podeExcluir?: boolean;
		pipelineAtivoId?: string | null;
		onClose: () => void;
		onToggleAtividade: (id: string, concluida: boolean) => void;
		onOpenNegocio: (id: string) => void;
		onOpenContato: (id: string) => void;
	} = $props();

	const negocio = $derived(tipo === 'negocio' && id ? (negocios.find((n) => n.id === id) ?? null) : null);
	const contato = $derived(tipo === 'contato' && id ? (contatos.find((c) => c.id === id) ?? null) : null);
	const existe = $derived(tipo === 'negocio' ? !!negocio : !!contato);

	// Contato vinculado ao negócio aberto.
	const contatoDoNegocio = $derived(
		negocio?.contato_id ? (contatos.find((c) => c.id === negocio.contato_id) ?? null) : null
	);
	// Negócios do contato aberto.
	const negociosDoContato = $derived(contato ? negocios.filter((n) => n.contato_id === contato.id) : []);

	// Atividades do registro aberto.
	const minhasAtividades = $derived.by(() => {
		const lista =
			tipo === 'negocio'
				? atividades.filter((a) => a.negocio_id === id)
				: atividades.filter((a) => a.contato_id === id);
		return [...lista].sort((a, b) => {
			if (a.concluida !== b.concluida) return a.concluida ? 1 : -1;
			return (a.data_hora ?? a.created_at).localeCompare(b.data_hora ?? b.created_at);
		});
	});

	const stageDoNegocio = $derived(negocio?.stage_id ? stages.find((s) => s.id === negocio.stage_id) : null);
	// Etapas do funil do próprio negócio (para o select de edição).
	const stagesDoNegocio = $derived(
		negocio ? stages.filter((s) => s.pipeline_id === negocio.pipeline_id) : []
	);

	let addSaving = $state(false);
	let statusSaving = $state(false);
	let delSaving = $state(false);
	let perderMode = $state(false);
	let confirmDel = $state(false);

	function erroDe(result: { data?: unknown }): string {
		return (result.data as { error?: string })?.error ?? 'Não foi possível concluir a ação.';
	}

	// Reseta estados efêmeros ao trocar de registro.
	$effect(() => {
		id;
		perderMode = false;
		confirmDel = false;
	});

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') onClose();
	}

	// Painel aberto: o fundo não rola junto (no celular o dedo arrastava a lista de
	// trás) — mesma trava contada dos modais.
	$effect(() => {
		if (!open) return;
		return travarRolagem();
	});

	// Foco vai para o painel ao abrir e volta para quem abriu ao fechar (leitor de
	// tela e teclado não ficam perdidos atrás do véu).
	let painel = $state<HTMLElement | null>(null);
	let gatilho: HTMLElement | null = null;
	$effect(() => {
		if (open) {
			gatilho = document.activeElement as HTMLElement | null;
			tick().then(() => painel?.focus());
		} else if (gatilho) {
			gatilho.focus();
			gatilho = null;
		}
	});

	// Classes comuns: ícone de acesso (32px no mouse, 44px no toque) e o X.
	const iconeAcesso =
		'grid size-8 place-items-center rounded-md transition hover:bg-bg pointer-coarse:size-11';
	const botaoFechar =
		'grid size-8 shrink-0 place-items-center rounded-[var(--radius)] text-grey transition-colors hover:bg-bg hover:text-navy pointer-coarse:-mr-2 pointer-coarse:-mt-1.5 pointer-coarse:size-11';
</script>

<svelte:window onkeydown={open ? onKey : undefined} />

{#if open}
	<!-- z-50 nos dois (camada de gaveta/modal): o botão SOS (z-40) fica por baixo
	     do véu. No celular o painel ocupa a tela toda; o topo e o pé respeitam a área
	     segura do iPhone e o corpo rola por dentro sem arrastar a página. -->
	<div class="fixed inset-0 z-50 bg-navy-900/40" role="presentation" onclick={onClose}></div>
	<div
		bind:this={painel}
		tabindex="-1"
		role="dialog"
		aria-modal="true"
		class="fixed inset-y-0 right-0 z-50 flex w-full max-w-[480px] flex-col bg-surface pt-[var(--ds-safe-top)] shadow-2xl focus:outline-none"
		aria-label="Detalhe"
	>
		{#if !existe}
			<div class="flex items-center justify-between px-5 py-4 border-b border-grey-200">
				<span class="text-navy font-semibold">Registro não encontrado</span>
				<button type="button" class={botaoFechar} onclick={onClose} aria-label="Fechar">
					<Icon name="x" size={18} />
				</button>
			</div>
		{:else if tipo === 'negocio' && negocio}
			<!-- ===================== NEGÓCIO ===================== -->
			<header class="flex items-start justify-between gap-3 px-5 py-4 border-b border-grey-200">
				<div class="min-w-0">
					<div class="flex items-center gap-2 flex-wrap">
						<Badge tone={negocioStatusTone(negocio.status)}>{negocioStatusLabel(negocio.status)}</Badge>
						{#if stageDoNegocio}
							<span class="inline-flex items-center gap-1.5 text-xs text-slate">
								<span class="size-2 rounded-full {stageDot(stageDoNegocio.cor)}"></span>
								{stageDoNegocio.nome}
							</span>
						{/if}
					</div>
					<h2 class="text-sm font-semibold text-navy mt-1 break-words">{negocio.titulo}</h2>
					<div class="text-sm text-grey mt-0.5 tabular-nums">{formatBRL(negocio.valor)}</div>
				</div>
				<button type="button" class={botaoFechar} onclick={onClose} aria-label="Fechar">
					<Icon name="x" size={20} />
				</button>
			</header>

			<div class="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(1rem+var(--ds-safe-bottom))]">
				<!-- Ganho / Perdido / Reabrir -->
				<div class="flex flex-wrap gap-2">
					{#if negocio.status !== 'ganho'}
						<form method="POST" action="{ACTIONS}?/negocio_status" use:enhance={() => { statusSaving = true; return async ({ result, update }) => { await update(); statusSaving = false; if (result.type === 'failure') toast.error(erroDe(result)); }; }}>
							<input type="hidden" name="id" value={negocio.id} />
							<input type="hidden" name="status" value="ganho" />
							<Button variant="success" size="sm" type="submit" loading={statusSaving}>
								<Icon name="check" size={15} /> Marcar ganho
							</Button>
						</form>
					{/if}
					{#if negocio.status === 'aberto'}
						<Button variant="secondary" size="sm" type="button" onclick={() => (perderMode = !perderMode)}>
							<Icon name="x" size={15} /> Marcar perdido
						</Button>
					{/if}
					{#if negocio.status !== 'aberto'}
						<form method="POST" action="{ACTIONS}?/negocio_status" use:enhance={() => { statusSaving = true; return async ({ result, update }) => { await update(); statusSaving = false; if (result.type === 'failure') toast.error(erroDe(result)); }; }}>
							<input type="hidden" name="id" value={negocio.id} />
							<input type="hidden" name="status" value="aberto" />
							<Button variant="ghost" size="sm" type="submit">Reabrir</Button>
						</form>
					{/if}
				</div>

				{#if perderMode && negocio.status === 'aberto'}
					<form method="POST" action="{ACTIONS}?/negocio_status" class="flex flex-wrap items-end gap-2" use:enhance={() => { statusSaving = true; return async ({ result, update }) => { await update(); statusSaving = false; if (result.type === 'success') perderMode = false; else if (result.type === 'failure') toast.error(erroDe(result)); }; }}>
						<input type="hidden" name="id" value={negocio.id} />
						<input type="hidden" name="status" value="perdido" />
						<Select label="Motivo da perda" name="motivo_perda" wrapperClass="min-w-0 flex-1 basis-48">
							<option value="">Selecione…</option>
							{#each MOTIVOS_PERDA as m (m)}<option value={m}>{m}</option>{/each}
						</Select>
						<Button variant="danger" size="md" type="submit" loading={statusSaving}>Confirmar</Button>
					</form>
				{/if}

				{#if negocio.status === 'perdido' && negocio.motivo_perda}
					<div class="rounded-[var(--radius)] bg-brand-danger/8 px-3 py-2 text-sm text-brand-danger">
						Perdido: {negocio.motivo_perda}
					</div>
				{/if}

				<!-- Contato vinculado -->
				{#if contatoDoNegocio}
					{@const c = contatoDoNegocio}
					{@const iu = instaUrl(c.instagram)}
					{@const su = siteUrl(c.site)}
					{@const wu = whatsUrl(c.whatsapp ?? c.telefone)}
					<div class="rounded-[var(--radius-lg)] border border-grey-200 p-3">
						<div class="flex items-center justify-between gap-2">
							<div class="min-w-0">
								<div class="font-medium text-navy truncate" title={c.nome}>{c.nome}</div>
								{#if c.empresa}<div class="text-xs text-grey truncate" title={c.empresa}>{c.empresa}</div>{/if}
							</div>
							<div class="flex shrink-0 items-center gap-0.5 pointer-coarse:-my-1.5">
								{#if wu}
									<a href={wu} target="_blank" rel="noopener" title="Abrir WhatsApp" aria-label="Abrir WhatsApp" class="{iconeAcesso} text-[#25D366] hover:scale-110">
										<WhatsappIcon size={18} />
									</a>
								{/if}
								{#if iu}
									<a href={iu} target="_blank" rel="noopener" title="Abrir Instagram" aria-label="Abrir Instagram" class="{iconeAcesso} hover:scale-110">
										<InstagramIcon size={18} />
									</a>
								{/if}
								{#if su}
									<a href={su} target="_blank" rel="noopener" title="Abrir site" aria-label="Abrir site" class="{iconeAcesso} text-grey hover:text-brand">
										<Globe size={17} strokeWidth={2.25} />
									</a>
								{/if}
								<button type="button" class="ml-1 text-xs text-brand hover:underline pointer-coarse:ml-0 pointer-coarse:min-h-11 pointer-coarse:px-2 pointer-coarse:text-sm" onclick={() => onOpenContato(c.id)}>Abrir</button>
							</div>
						</div>
						{@render meiosDeContato(c.email, c.whatsapp, null, 'mt-2')}
					</div>
				{/if}

				<!-- Editar negócio -->
				<div>
					<h3 class="text-xs uppercase tracking-wide font-semibold text-grey mb-2">Dados do negócio</h3>
					<CrmNegocioForm
						negocio={negocio}
						stages={stagesDoNegocio}
						contatos={contatos.map((c) => ({ id: c.id, nome: c.nome, empresa: c.empresa }))}
						{colaboradores}
						action="{ACTIONS}?/negocio_atualizar"
						submitLabel="Salvar alterações"
						{podeEditar}
					/>
				</div>

				<!-- Atividades -->
				{@render blocoAtividades(negocio.id, null)}

				<!-- Excluir -->
				{@render zonaPerigo(`${ACTIONS}?/negocio_excluir`, negocio.id, 'Excluir negócio')}
			</div>
		{:else if tipo === 'contato' && contato}
			<!-- ===================== CONTATO ===================== -->
			<header class="flex items-start justify-between gap-3 px-5 py-4 border-b border-grey-200">
				<div class="min-w-0">
					<h2 class="text-sm font-semibold text-navy break-words">{contato.nome}</h2>
					<div class="text-sm text-grey mt-0.5 break-words">
						{contato.empresa ?? ''}{contato.cargo ? ` · ${contato.cargo}` : ''}
					</div>
					{@render meiosDeContato(contato.email, contato.whatsapp, contato.telefone, 'mt-1.5')}
				</div>
				<button type="button" class={botaoFechar} onclick={onClose} aria-label="Fechar">
					<Icon name="x" size={20} />
				</button>
			</header>

			<div class="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 pt-4 pb-[calc(1rem+var(--ds-safe-bottom))]">
				<!-- Negócios do contato -->
				<div>
					<div class="flex items-center justify-between mb-2">
						<h3 class="text-xs uppercase tracking-wide font-semibold text-grey">Negócios ({negociosDoContato.length})</h3>
					</div>
					{#if negociosDoContato.length}
						<div class="space-y-1.5">
							{#each negociosDoContato as n (n.id)}
								<button
									type="button"
									class="w-full flex items-center justify-between gap-2 rounded-[var(--radius)] border border-grey-200 px-3 py-2 text-left hover:bg-bg"
									onclick={() => onOpenNegocio(n.id)}
								>
									<span class="min-w-0">
										<span class="block text-sm font-medium text-navy truncate">{n.titulo}</span>
										<Badge tone={negocioStatusTone(n.status)}>{negocioStatusLabel(n.status)}</Badge>
									</span>
									<span class="text-sm tabular-nums text-navy shrink-0">{formatBRL(n.valor)}</span>
								</button>
							{/each}
						</div>
					{:else}
						<p class="text-sm text-grey">Nenhum negócio ainda.</p>
					{/if}
				</div>

				<!-- Editar contato -->
				<div>
					<h3 class="text-xs uppercase tracking-wide font-semibold text-grey mb-2">Dados do contato</h3>
					<CrmContatoForm
						contato={contato}
						{colaboradores}
						{clientes}
						action="{ACTIONS}?/contato_atualizar"
						submitLabel="Salvar alterações"
						{podeEditar}
					/>
				</div>

				<!-- Atividades -->
				{@render blocoAtividades(null, contato.id)}

				<!-- Excluir -->
				{@render zonaPerigo(`${ACTIONS}?/contato_excluir`, contato.id, 'Excluir contato')}
			</div>
		{/if}
	</div>
{/if}

<!-- E-mail, WhatsApp e telefone viram links (escrever, conversar, ligar): no
     celular é um toque em vez de copiar o número. -->
{#snippet meiosDeContato(email: string | null, whatsapp: string | null, telefone: string | null, extra: string)}
	{@const wa = whatsUrl(whatsapp)}
	{@const tel = telefone?.replace(/[^\d+]/g, '') ?? ''}
	{#if email || whatsapp || telefone}
		<div class="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate {extra}">
			{#if email}
				<a href="mailto:{email}" class="inline-flex min-w-0 items-center gap-1 hover:text-brand pointer-coarse:min-h-10 [overflow-wrap:anywhere]">
					<Icon name="mail" size={13} class="shrink-0" />{email}
				</a>
			{/if}
			{#if whatsapp}
				{#if wa}
					<a href={wa} target="_blank" rel="noopener" class="inline-flex items-center gap-1 hover:text-brand pointer-coarse:min-h-10">
						<Icon name="message" size={13} class="shrink-0" />{whatsapp}
					</a>
				{:else}
					<span class="inline-flex items-center gap-1"><Icon name="message" size={13} class="shrink-0" />{whatsapp}</span>
				{/if}
			{/if}
			{#if telefone}
				{#if tel}
					<a href="tel:{tel}" class="inline-flex items-center gap-1 hover:text-brand pointer-coarse:min-h-10">
						<Icon name="phone" size={13} class="shrink-0" />{telefone}
					</a>
				{:else}
					<span class="inline-flex items-center gap-1"><Icon name="phone" size={13} class="shrink-0" />{telefone}</span>
				{/if}
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet blocoAtividades(negocioId: string | null, contatoId: string | null)}
	<div>
		<h3 class="text-xs uppercase tracking-wide font-semibold text-grey mb-2">Atividades &amp; notas</h3>

		<form
			method="POST"
			action="{ACTIONS}?/atividade_criar"
			class="rounded-[var(--radius-lg)] bg-bg p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 mb-3"
			use:enhance={({ formData }) => {
				// datetime-local não carrega fuso; converte para instante ISO antes de gravar.
				const dh = formData.get('data_hora');
				if (typeof dh === 'string' && dh) formData.set('data_hora', new Date(dh).toISOString());
				addSaving = true;
				return async ({ result, update }) => {
					await update({ reset: result.type === 'success' });
					addSaving = false;
					if (result.type === 'failure') toast.error(erroDe(result));
				};
			}}
		>
			{#if negocioId}<input type="hidden" name="negocio_id" value={negocioId} />{/if}
			{#if contatoId}<input type="hidden" name="contato_id" value={contatoId} />{/if}
			<Select name="tipo" wrapperClass="sm:col-span-4" aria-label="Tipo">
				{#each ATIVIDADE_TIPOS as t (t.value)}<option value={t.value}>{t.label}</option>{/each}
			</Select>
			<Input name="data_hora" type="datetime-local" wrapperClass="sm:col-span-8" aria-label="Data e hora" />
			<Input name="titulo" placeholder="O que fazer ou anotar…" wrapperClass="sm:col-span-12" aria-label="Descrição" />
			<div class="sm:col-span-12">
				<Button type="submit" size="sm" loading={addSaving}>
					<Icon name="plus" size={14} /> Adicionar
				</Button>
			</div>
		</form>

		{#if minhasAtividades.length}
			<div class="rounded-[var(--radius-lg)] border border-grey-200 divide-y divide-grey-200/60">
				{#each minhasAtividades as a (a.id)}
					{@const t = atividadeTipo(a.tipo)}
					<div class="flex items-start gap-2.5 px-3 py-2.5">
						<!-- Caixa de 20px; no toque o botão tem 44px (margem negativa compensa). -->
						<button
							type="button"
							class="group/ok relative mt-0.5 grid size-5 shrink-0 place-items-center after:absolute after:-inset-3 after:content-[''] pointer-coarse:-m-3 pointer-coarse:size-11 pointer-coarse:after:inset-0"
							aria-label={a.concluida ? 'Reabrir' : 'Concluir'}
							onclick={() => onToggleAtividade(a.id, !a.concluida)}
						>
							<span
								class="grid size-5 place-items-center rounded-md border transition-colors {a.concluida
									? 'bg-brand-green border-brand-green text-white'
									: 'border-grey-200 text-transparent group-hover/ok:border-brand-green'}"
							>
								<Icon name="check" size={12} />
							</span>
						</button>
						<span class="mt-0.5 text-slate shrink-0"><Icon name={t.icon} size={14} /></span>
						<div class="min-w-0 flex-1">
							<div class="text-sm text-navy [overflow-wrap:anywhere] {a.concluida ? 'line-through text-grey' : ''}">{a.titulo || t.label}</div>
							{#if a.data_hora}
								<Badge tone={a.concluida ? 'neutral' : vencimentoTone(vencimentoDe(a.data_hora))} class="mt-0.5">
									{formatDataHora(a.data_hora)}
								</Badge>
							{/if}
						</div>
						{#if podeExcluir}
							<form method="POST" action="{ACTIONS}?/atividade_excluir" use:enhance>
								<input type="hidden" name="id" value={a.id} />
								<button type="submit" class="grid size-6 place-items-center rounded-md text-grey hover:text-brand-danger pointer-coarse:-m-2.5 pointer-coarse:size-11" aria-label="Excluir atividade">
									<Icon name="trash" size={14} />
								</button>
							</form>
						{/if}
					</div>
				{/each}
			</div>
		{:else}
			<p class="text-sm text-grey">Nenhuma atividade registrada.</p>
		{/if}
	</div>
{/snippet}

{#snippet zonaPerigo(action: string, registroId: string, label: string)}
	{#if podeExcluir}
	<div class="border-t border-grey-200 pt-4">
		{#if confirmDel}
			<div class="flex flex-wrap items-center gap-2">
				<span class="text-sm text-slate">Tem certeza?</span>
				<form method="POST" {action} use:enhance={() => { delSaving = true; return async ({ result, update }) => { await update(); delSaving = false; if (result.type === 'success') onClose(); else if (result.type === 'failure') toast.error(erroDe(result)); }; }}>
					<input type="hidden" name="id" value={registroId} />
					<Button variant="danger" size="sm" type="submit" loading={delSaving}>Sim, excluir</Button>
				</form>
				<Button variant="secondary" size="sm" type="button" onclick={() => (confirmDel = false)}>Cancelar</Button>
			</div>
		{:else}
			<button type="button" class="inline-flex items-center gap-1.5 text-sm text-brand-danger hover:underline pointer-coarse:min-h-11" onclick={() => (confirmDel = true)}>
				<Icon name="trash" size={14} /> {label}
			</button>
		{/if}
	</div>
	{/if}
{/snippet}
