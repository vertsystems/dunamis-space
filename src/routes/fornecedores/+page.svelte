<script lang="ts">
	import { enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { podeEditar, podeExcluir } from '$lib/permissoes';
	import { Button, Card, Badge, Input, Select, Textarea, Checkbox, EmptyState, DataTable, Modal } from '$lib/components/ui';
	import type { BadgeTone, ColumnDef } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
	import { Globe } from '@lucide/svelte';
	import WhatsappIcon from '$lib/components/icons/WhatsappIcon.svelte';
	import InstagramIcon from '$lib/components/icons/InstagramIcon.svelte';
	import { toast } from '$lib/toast.svelte';
	import { formatBRL } from '$lib/clientes';
	import type { Fornecedor } from './+page.server';

	let { data } = $props();
	const perms = $derived(page.data.permissoes);

	const tipoTone: Record<string, BadgeTone> = {
		freelancer: 'neutral',
		fornecedor: 'info',
		parceiro: 'brand'
	};
	const tipoLabel: Record<string, string> = {
		freelancer: 'Freelancer',
		fornecedor: 'Fornecedor',
		parceiro: 'Parceiro'
	};

	// ---------------- Modal (criar / editar) ----------------
	let modalAberto = $state(false);
	let editando = $state<Fornecedor | null>(null);
	let ativoChecked = $state(true);
	let saving = $state(false);
	let deleting = $state(false);

	function abrirNovo() {
		editando = null;
		ativoChecked = true;
		modalAberto = true;
	}
	function abrirEdicao(f: Fornecedor) {
		editando = f;
		ativoChecked = f.ativo;
		modalAberto = true;
	}
	function fechar() {
		modalAberto = false;
	}

	function custoValor(f: Fornecedor | null): string {
		return f?.custo_referencia != null
			? f.custo_referencia.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
			: '';
	}

	function contato(f: Fornecedor): string {
		return [f.email, f.telefone].filter(Boolean).join(' · ');
	}

	// Acesso rápido: normaliza os campos em URLs abríveis.
	function instaUrl(v: string | null | undefined): string | null {
		if (!v) return null;
		const s = v.trim();
		if (!s) return null;
		if (/^https?:\/\//i.test(s)) return s;
		return `https://instagram.com/${s.replace(/^@/, '')}`;
	}
	function whatsUrl(tel: string | null | undefined): string | null {
		if (!tel) return null;
		const d = tel.replace(/\D/g, '');
		if (d.length < 8) return null;
		return `https://wa.me/${d.startsWith('55') ? d : `55${d}`}`;
	}

	// Entre 768 e 1279px as oito colunas não cabem e o Acesso (atalhos) sumia na
	// rolagem lateral da tabela: Especialidade e Cidade saem do cabeçalho e vão
	// para baixo do nome, e a Avaliação vai para baixo do custo (TABLET_FORA). No
	// celular a tabela vira cartões e elas continuam como linhas do cartão; a
	// partir de 1280px tudo volta ao normal.
	const TABLET_FORA = 'md:max-xl:hidden';
	const columns: ColumnDef<Fornecedor>[] = [
		{ id: 'nome', accessorFn: (f) => f.nome ?? '', meta: { label: 'Nome' } },
		{ id: 'tipo', accessorFn: (f) => tipoLabel[f.tipo] ?? f.tipo, meta: { label: 'Tipo' } },
		{
			id: 'especialidade',
			accessorFn: (f) => f.especialidade ?? '',
			meta: { label: 'Especialidade', thClass: TABLET_FORA }
		},
		{ id: 'cidade', accessorFn: (f) => f.cidade ?? '', meta: { label: 'Cidade', thClass: TABLET_FORA } },
		{ id: 'contato', accessorFn: (f) => contato(f), meta: { label: 'Contato' } },
		{
			id: 'custo',
			accessorFn: (f) => f.custo_referencia ?? 0,
			meta: { label: 'Custo ref.', thClass: 'text-right' }
		},
		{
			id: 'avaliacao',
			accessorFn: (f) => f.avaliacao ?? 0,
			meta: { label: 'Avaliação', thClass: TABLET_FORA }
		},
		{ id: 'acesso', accessorFn: () => '', enableSorting: false, meta: { label: 'Acesso' } }
	];
</script>

<header class="mb-4 flex flex-wrap items-end justify-between gap-3">
	<div class="min-w-0">
		<h1 class="text-base font-semibold text-navy">Fornecedores / Freelancers</h1>
		<p class="text-sm text-grey">Parceiros, freelancers e fornecedores da agência.</p>
	</div>
	{#if !data.pendente && podeEditar(perms, 'fornecedores')}
		<Button class="max-sm:w-full" onclick={abrirNovo}><Icon name="plus" size={15} /> Novo fornecedor</Button>
	{/if}
</header>

{#if data.pendente}
	<div class="rounded-[var(--radius)] bg-brand-amber/15 px-4 py-3 text-sm text-brand-brown">
		Módulo ainda não ativado. Aplique a migration
		<code class="font-mono">supabase/migrations/0006_administrativo.sql</code> no SQL Editor do Supabase.
	</div>
{:else}
	{#if data.loadError}
		<div class="mb-4 rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">
			Erro ao carregar: {data.loadError}
		</div>
	{/if}

	<!-- Celular: Tipo na largura toda; Buscar esticado com o Filtrar ao lado. -->
	<form method="GET" class="mb-4 flex flex-wrap items-end gap-2">
		<Select label="Tipo" name="tipo" value={data.filtroTipo ?? ''} wrapperClass="w-full sm:w-44">
			<option value="">Todos os tipos</option>
			<option value="freelancer">Freelancer</option>
			<option value="fornecedor">Fornecedor</option>
			<option value="parceiro">Parceiro</option>
		</Select>
		<Input
			label="Buscar"
			type="search"
			name="q"
			placeholder="Nome ou cidade…"
			value={data.q ?? ''}
			wrapperClass="min-w-0 flex-1 sm:w-56 sm:flex-none"
		/>
		<Button type="submit" variant="secondary"><Icon name="search" size={15} /> Filtrar</Button>
		{#if data.filtroTipo || data.q}
			<Button type="button" variant="ghost" onclick={() => goto('/fornecedores')}>Limpar</Button>
		{/if}
	</form>

	<Card padding="none" class="overflow-hidden">
		<DataTable {columns} data={data.itens} initialSort={[{ id: 'nome', desc: false }]}>
			{#snippet row(r)}
				{@const f = r.original}
				{@const iu = instaUrl(f.instagram)}
				{@const wu = whatsUrl(f.telefone)}
				<tr
					class="cursor-pointer border-b border-grey-200/60 last:border-0 hover:bg-bg"
					onclick={() => abrirEdicao(f)}
				>
					<td class="px-4 py-3">
						<!-- Botão na 1ª célula: dá acesso por teclado à linha (a linha inteira
						     segue clicável no mouse). stopPropagation evita abrir duas vezes. -->
						<!-- O respiro negativo dá 44px de alvo no toque sem mudar o desenho. -->
						<button
							type="button"
							class="rounded-[var(--radius-sm)] text-left font-medium text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 wrap-break-word pointer-coarse:-my-3 pointer-coarse:min-h-11 pointer-coarse:py-2.5"
							onclick={(e) => {
								e.stopPropagation();
								abrirEdicao(f);
							}}
						>
							{f.nome}
						</button>
						{#if !f.ativo}
							<span class="ml-2 text-xs text-grey">(inativo)</span>
						{/if}
						<!-- Só entre 768 e 1279px, quando as duas colunas saem da tabela. -->
						{#if f.especialidade || f.cidade}
							<p class="hidden text-xs text-grey md:max-xl:block">
								{[f.especialidade, f.cidade].filter(Boolean).join(' · ')}
							</p>
						{/if}
					</td>
					<td class="px-4 py-3">
						<Badge tone={tipoTone[f.tipo] ?? 'neutral'}>{tipoLabel[f.tipo] ?? f.tipo}</Badge>
					</td>
					<td class="px-4 py-3 text-slate {TABLET_FORA}">{f.especialidade ?? '—'}</td>
					<td class="px-4 py-3 text-slate {TABLET_FORA}">{f.cidade || '—'}</td>
					<td class="px-4 py-3 text-slate">
						<!-- E-mail e telefone em linhas próprias: juntos, a coluna estreita
						     partia o telefone no meio. O e-mail pode quebrar em qualquer
						     ponto (senão empurra a tabela para fora do quadro). -->
						{#if f.email || f.telefone}
							<div class="min-w-0">
								{#if f.email}<span class="block wrap-anywhere">{f.email}</span>{/if}
								{#if f.telefone}<span class="block whitespace-nowrap">{f.telefone}</span>{/if}
							</div>
						{:else}
							—
						{/if}
					</td>
					<td class="whitespace-nowrap px-4 py-3 text-right tabular-nums text-navy">
						{f.custo_referencia != null ? formatBRL(f.custo_referencia) : '—'}
						{#if f.avaliacao != null}
							<span class="hidden text-xs text-slate md:max-xl:block">★ {f.avaliacao}/5</span>
						{/if}
					</td>
					<td class="whitespace-nowrap px-4 py-3 tabular-nums text-slate {TABLET_FORA}">
						{f.avaliacao != null ? `★ ${f.avaliacao}/5` : '—'}
					</td>
					<td class="px-4 py-3">
						<!-- Atalhos com 44px no toque (o respiro negativo segura a linha). -->
						<div class="flex items-center gap-1 pointer-coarse:-my-1.5 pointer-coarse:-mr-3 pointer-coarse:gap-0">
							{#if f.site}
								<a
									href={f.site}
									target="_blank"
									rel="noopener"
									title="Abrir site"
									aria-label="Abrir site"
									class="grid size-8 place-items-center rounded-md pointer-coarse:size-11 text-slate transition-colors hover:bg-bg hover:text-navy"
									onclick={(e) => e.stopPropagation()}
								>
									<Globe size={17} strokeWidth={2.25} />
								</a>
							{/if}
							{#if iu}
								<a
									href={iu}
									target="_blank"
									rel="noopener"
									title="Abrir Instagram"
									aria-label="Abrir Instagram"
									class="grid size-8 place-items-center rounded-md pointer-coarse:size-11 transition-transform hover:scale-110 hover:bg-bg"
									onclick={(e) => e.stopPropagation()}
								>
									<InstagramIcon size={18} />
								</a>
							{/if}
							{#if wu}
								<a
									href={wu}
									target="_blank"
									rel="noopener"
									title="Abrir WhatsApp"
									aria-label="Abrir WhatsApp"
									class="grid size-8 place-items-center rounded-md pointer-coarse:size-11 text-[#25D366] transition-transform hover:scale-110 hover:bg-bg"
									onclick={(e) => e.stopPropagation()}
								>
									<WhatsappIcon size={18} />
								</a>
							{/if}
							{#if !f.site && !iu && !wu}
								<span class="text-grey">—</span>
							{/if}
						</div>
					</td>
				</tr>
			{/snippet}
			{#snippet empty()}
				<tr><td colspan="8" class="px-2"><EmptyState icon="building" title="Nenhum fornecedor" description="Cadastre freelancers, fornecedores e parceiros." /></td></tr>
			{/snippet}
		</DataTable>
	</Card>
{/if}

<Modal
	open={modalAberto && !data.pendente}
	title={editando ? 'Editar fornecedor' : 'Novo fornecedor'}
	onClose={fechar}
>
	{#key editando?.id ?? 'novo'}
		<form
			method="POST"
			action={editando ? '?/atualizar' : '?/criar'}
			use:enhance={() => {
				saving = true;
				return async ({ result, update }) => {
					await update();
					saving = false;
					if (result.type === 'success') {
						toast.success(editando ? 'Fornecedor atualizado.' : 'Fornecedor criado.');
						fechar();
					} else if (result.type === 'failure') {
						toast.error((result.data as { error?: string })?.error ?? 'Erro ao salvar.');
					}
				};
			}}
			class="grid grid-cols-1 sm:grid-cols-2 gap-3"
		>
			{#if editando}<input type="hidden" name="id" value={editando.id} />{/if}

			<Input
				label="Nome *"
				name="nome"
				required
				value={editando?.nome ?? ''}
				placeholder="Nome do fornecedor"
				wrapperClass="sm:col-span-2"
			/>

			<Select label="Tipo" name="tipo" value={editando?.tipo ?? 'freelancer'}>
				<option value="freelancer">Freelancer</option>
				<option value="fornecedor">Fornecedor</option>
				<option value="parceiro">Parceiro</option>
			</Select>

			<Input
				label="Especialidade"
				name="especialidade"
				value={editando?.especialidade ?? ''}
				placeholder="Ex.: Edição de vídeo"
			/>

			<Input
				label="Cidade"
				name="cidade"
				value={editando?.cidade ?? ''}
				placeholder="Ex.: Sorocaba SP"
			/>

			<Input label="E-mail" name="email" type="email" value={editando?.email ?? ''} />

			<Input label="Telefone" name="telefone" type="tel" value={editando?.telefone ?? ''} />

			<Input
				label="Site"
				name="site"
				type="url"
				autocapitalize="none"
				placeholder="https://..."
				value={editando?.site ?? ''}
			/>

			<Input
				label="Instagram"
				name="instagram"
				autocapitalize="none"
				autocorrect="off"
				placeholder="@usuario ou link"
				value={editando?.instagram ?? ''}
			/>

			<Input
				label="Custo de referência (R$)"
				name="custo_referencia"
				inputmode="decimal"
				placeholder="0,00"
				value={custoValor(editando)}
			/>

			<Select
				label="Avaliação"
				name="avaliacao"
				value={editando?.avaliacao != null ? String(editando.avaliacao) : ''}
			>
				<option value="">Sem avaliação</option>
				{#each [1, 2, 3, 4, 5] as n (n)}
					<option value={String(n)}>{'★'.repeat(n)} ({n}/5)</option>
				{/each}
			</Select>

			<div class="sm:col-span-2 pt-1">
				<Checkbox label="Ativo" name="ativo" bind:checked={ativoChecked} />
			</div>

			<Textarea
				label="Observações"
				name="observacoes"
				rows={3}
				value={editando?.observacoes ?? ''}
				wrapperClass="sm:col-span-2"
			/>

			<!-- Mesmo rodapé do FormShell: data-form-rodape faz o Modal grudá-lo no pé
			     da folha no celular (Salvar sempre à vista). O Excluir fica no mesmo
			     rodapé, à direita, e envia o form de exclusão pelo atributo `form`. -->
			<div data-form-rodape class="sm:col-span-2 flex flex-wrap items-center gap-2 pt-2">
				{#if podeEditar(perms, 'fornecedores')}
					<Button type="submit" loading={saving}>Salvar</Button>
				{/if}
				<Button type="button" variant="secondary" onclick={fechar}>Cancelar</Button>
				{#if editando && podeExcluir(perms, 'fornecedores')}
					<div class="ml-auto">
						<Button type="submit" form="fornecedor-excluir" variant="danger" loading={deleting}>
							<Icon name="trash" size={15} /> Excluir
						</Button>
					</div>
				{/if}
			</div>
		</form>

		{#if editando && podeExcluir(perms, 'fornecedores')}
			<form
				id="fornecedor-excluir"
				method="POST"
				action="?/excluir"
				class="hidden"
				use:enhance={({ cancel }) => {
					if (!confirm('Excluir este fornecedor? Esta ação não pode ser desfeita.')) {
						cancel();
						return;
					}
					deleting = true;
					return async ({ result, update }) => {
						await update();
						deleting = false;
						if (result.type === 'success') {
							toast.success('Fornecedor excluído.');
							fechar();
						} else if (result.type === 'failure') {
							toast.error((result.data as { error?: string })?.error ?? 'Erro ao excluir.');
						}
					};
				}}
			>
				<input type="hidden" name="id" value={editando.id} />
			</form>
		{/if}
	{/key}
</Modal>
