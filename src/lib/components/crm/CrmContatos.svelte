<script lang="ts">
	// Na DataTable: no computador a tabela de sempre; no celular cada contato vira
	// um cartão (nome e e-mail no título, o resto em "RÓTULO .... valor").
	import { Badge, Card, DataTable, Input, Select, EmptyState } from '$lib/components/ui';
	import type { ColumnDef } from '$lib/components/ui';
	import { Globe } from '@lucide/svelte';
	import WhatsappIcon from '$lib/components/icons/WhatsappIcon.svelte';
	import InstagramIcon from '$lib/components/icons/InstagramIcon.svelte';
	import { formatBRL, type Contato } from '$lib/crm';

	let {
		contatos = [],
		onOpen
	}: {
		contatos?: Contato[];
		onOpen: (id: string) => void;
	} = $props();

	// Acesso rápido: normaliza os campos em URLs abríveis.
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

	let busca = $state('');
	let origemFiltro = $state('');

	const origens = $derived([...new Set(contatos.map((c) => c.origem).filter(Boolean))] as string[]);

	const porTexto =
		(f: (c: Contato) => string) =>
		(a: { original: Contato }, b: { original: Contato }) =>
			f(a.original).localeCompare(f(b.original), 'pt-BR');

	const columns: ColumnDef<Contato>[] = [
		{ id: 'nome', accessorFn: (c) => c.nome, sortingFn: porTexto((c) => c.nome), meta: { label: 'Contato' } },
		{ id: 'acesso', accessorFn: () => '', enableSorting: false, meta: { label: 'Acesso' } },
		{
			id: 'empresa',
			accessorFn: (c) => c.empresa ?? '',
			sortingFn: porTexto((c) => c.empresa ?? ''),
			meta: { label: 'Empresa' }
		},
		{
			id: 'origem',
			accessorFn: (c) => c.origem ?? '',
			sortingFn: porTexto((c) => c.origem ?? ''),
			meta: { label: 'Origem' }
		},
		{
			id: 'responsavel',
			accessorFn: (c) => c.responsavel_nome ?? '',
			sortingFn: porTexto((c) => c.responsavel_nome ?? ''),
			meta: { label: 'Responsável' }
		},
		{ id: 'negocios', accessorFn: (c) => c.negocios_qtd, meta: { label: 'Negócios', thClass: 'text-right' } },
		{ id: 'valor', accessorFn: (c) => c.valor_total, meta: { label: 'Valor total', thClass: 'text-right' } },
		{ id: 'tags', accessorFn: () => '', enableSorting: false, meta: { label: 'Tags' } }
	];

	const filtrados = $derived.by(() => {
		const q = busca.trim().toLowerCase();
		return contatos.filter((c) => {
			if (origemFiltro && c.origem !== origemFiltro) return false;
			if (q) {
				const alvo = `${c.nome} ${c.empresa ?? ''} ${c.email ?? ''}`.toLowerCase();
				if (!alvo.includes(q)) return false;
			}
			return true;
		});
	});
</script>

<!-- Celular: busca na largura toda, origem e contagem na linha de baixo. -->
<div class="mb-3 flex flex-wrap items-end gap-2">
	<Input
		type="search"
		placeholder="Buscar contato"
		aria-label="Buscar contato"
		bind:value={busca}
		wrapperClass="w-full sm:w-64"
	/>
	<Select bind:value={origemFiltro} wrapperClass="min-w-0 flex-1 sm:w-44 sm:flex-none" aria-label="Origem">
		<option value="">Todas as origens</option>
		{#each origens as o (o)}
			<option value={o}>{o}</option>
		{/each}
	</Select>
	<span class="ml-auto text-sm text-grey">{filtrados.length} contato(s)</span>
</div>

<!-- Ícone de acesso: 32px no mouse, 44px no toque. -->
{#snippet acesso(href: string, rotulo: string, extra: string, icone: 'site' | 'insta' | 'whats')}
	<a
		{href}
		target="_blank"
		rel="noopener"
		title={rotulo}
		aria-label={rotulo}
		class="grid size-8 place-items-center rounded-md transition hover:bg-surface pointer-coarse:size-11 {extra}"
		onclick={(e) => e.stopPropagation()}
	>
		{#if icone === 'site'}<Globe size={17} strokeWidth={2.25} />
		{:else if icone === 'insta'}<InstagramIcon size={18} />
		{:else}<WhatsappIcon size={18} />{/if}
	</a>
{/snippet}

<Card padding="none" class="overflow-hidden">
	<!-- Sem ordenação escolhida: a ordem do servidor (os mais novos primeiro). -->
	<DataTable {columns} data={filtrados}>
		{#snippet row(r)}
			{@const c = r.original}
			{@const iu = instaUrl(c.instagram)}
			{@const wu = whatsUrl(c.whatsapp ?? c.telefone)}
			{@const su = siteUrl(c.site)}
			<tr
				class="cursor-pointer border-b border-grey-200/60 last:border-0 hover:bg-bg"
				onclick={() => onOpen(c.id)}
			>
				<!-- md:max-w: o e-mail comprido trunca em vez de alargar a coluna e
				     empurrar o resto da tabela para fora do quadro. -->
				<td class="px-4 py-3 md:max-w-64">
					<div class="min-w-0">
						<!-- Botão na 1ª célula: dá acesso por teclado à linha (a linha inteira
						     segue clicável no mouse). stopPropagation evita abrir duas vezes. -->
						<button
							type="button"
							class="block rounded-[var(--radius-sm)] text-left font-medium text-navy [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
							onclick={(e) => {
								e.stopPropagation();
								onOpen(c.id);
							}}
						>
							{c.nome}
						</button>
						{#if c.email}<div class="truncate text-xs text-grey" title={c.email}>{c.email}</div>{/if}
					</div>
				</td>
				<td class="px-4 py-3" data-celular={su || iu || wu ? undefined : 'oculto'}>
					<div class="flex items-center gap-0.5 pointer-coarse:-my-2">
						{#if su}{@render acesso(su, 'Abrir site', 'text-grey hover:text-brand', 'site')}{/if}
						{#if iu}{@render acesso(iu, 'Abrir Instagram', 'hover:scale-110', 'insta')}{/if}
						{#if wu}{@render acesso(wu, 'Abrir WhatsApp', 'text-[#25D366] hover:scale-110', 'whats')}{/if}
						{#if !su && !iu && !wu}<span class="text-grey">—</span>{/if}
					</div>
				</td>
				<!-- No cartão do celular, linha sem dado some (o "—" só faz volume). -->
				<td class="px-4 py-3 text-slate md:min-w-40" data-celular={c.empresa ? undefined : 'oculto'}>{c.empresa ?? '—'}</td>
				<td class="px-4 py-3" data-celular={c.origem ? undefined : 'oculto'}>
					{#if c.origem}<Badge tone="neutral">{c.origem}</Badge>{:else}<span class="text-grey">—</span>{/if}
				</td>
				<td class="px-4 py-3 text-slate md:min-w-32" data-celular={c.responsavel_nome ? undefined : 'oculto'}>
					{c.responsavel_nome ?? '—'}
				</td>
				<td class="px-4 py-3 text-right tabular-nums text-slate">{c.negocios_qtd}</td>
				<td class="px-4 py-3 text-right tabular-nums text-navy whitespace-nowrap">{formatBRL(c.valor_total)}</td>
				<td class="px-4 py-3" data-celular={c.tags.length ? undefined : 'oculto'}>
					<div class="flex flex-wrap justify-end gap-1 md:justify-start">
						{#each c.tags.slice(0, 3) as t (t)}
							<span class="rounded-full bg-bg px-1.5 py-0.5 text-xs text-slate whitespace-nowrap">{t}</span>
						{/each}
					</div>
				</td>
			</tr>
		{/snippet}
		{#snippet empty()}
			<tr>
				<td colspan="8" class="px-2">
					<EmptyState icon="contact" title="Nenhum contato" description="Cadastre leads e contatos no CRM." />
				</td>
			</tr>
		{/snippet}
	</DataTable>
</Card>
