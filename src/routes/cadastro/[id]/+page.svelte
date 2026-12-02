<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { podeEditar, podeExcluir } from '$lib/permissoes';
	import ClienteForm from '$lib/components/ClienteForm.svelte';
	import CalendarioConteudos from '$lib/components/CalendarioConteudos.svelte';
	import VaultCard from '$lib/components/VaultCard.svelte';
	import CargoBadge from '$lib/components/CargoBadge.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { Card, Badge, Button, Breadcrumb, Modal } from '$lib/components/ui';
	import { statusTone, statusLabel, formatBRL } from '$lib/clientes';
	import { VALOR_MASCARA } from '$lib/valores';
	import { iniciais } from '$lib/crm';
	import { toast } from '$lib/toast.svelte';

	let { data, form } = $props();
	const c = $derived(data.cliente);
	const perms = $derived(page.data.permissoes);

	// Cor determinística do avatar a partir do nome.
	const AVATAR_CORES = ['bg-navy', 'bg-brand', 'bg-brand-green', 'bg-brand-danger', 'bg-slate'];
	function corAvatar(nome: string): string {
		let h = 0;
		for (let i = 0; i < nome.length; i++) h = (h * 31 + nome.charCodeAt(i)) >>> 0;
		return AVATAR_CORES[h % AVATAR_CORES.length];
	}

	function fmtData(s: string | null): string | null {
		if (!s) return null;
		const [a, m, d] = s.slice(0, 10).split('-');
		return d && m && a ? `${d}/${m}/${a}` : s;
	}

	// --- Dados de identidade (só os preenchidos) ---
	// `largo`: no celular a lista tem duas colunas; razão social (texto longo) e
	// CNPJ (18 caracteres, quebrava no meio a 360px) ocupam as duas.
	const dados = $derived(
		[
			{ label: 'Razão social', value: c.razao_social, largo: true },
			{ label: 'CNPJ / CPF', value: c.cnpj_cpf, largo: true },
			{ label: 'Cliente desde', value: fmtData(c.data_inicio) },
			// Sem permissão a linha aparece mascarada em vez de sumir: some seria
			// dizer "este cliente não tem valor", o que nem sempre é verdade.
			{
				label: 'MRR',
				value: data.podeValores ? (c.mrr != null ? formatBRL(c.mrr) : null) : VALOR_MASCARA
			},
			{ label: 'Plano', value: c.plano_ref },
			{ label: 'Forma de pagamento', value: c.forma_pagamento },
			{ label: 'Dia de vencimento', value: c.dia_vencimento != null ? String(c.dia_vencimento) : null },
			{ label: 'Cidade / UF', value: c.cidade ? `${c.cidade}${c.estado ? ' / ' + c.estado : ''}` : null }
		].filter((d) => d.value != null && d.value !== '')
	);
	// Grupos de contato (só os que têm algum dado).
	const contatos = $derived(
		[
			{ titulo: 'Diretor', nome: c.contato_nome, email: c.contato_email, whatsapp: c.contato_whatsapp },
			{ titulo: 'Financeiro', nome: c.contato_financeiro, email: c.contato_financeiro_email, whatsapp: c.contato_financeiro_whatsapp },
			{ titulo: 'Operação', nome: c.contato_operacao, email: c.contato_operacao_email, whatsapp: c.contato_operacao_whatsapp }
		].filter((g) => g.nome || g.email || g.whatsapp)
	);
	const temContato = $derived(contatos.length > 0);

	// --- Edição em modal ---
	let editAberto = $state(false);
	function aposEditar() {
		editAberto = false;
		toast.success('Cliente salvo');
		invalidateAll();
	}
	let confirmDelete = $state(false);
	let excluindo = $state(false);
</script>

<Breadcrumb items={[{ label: 'Clientes', href: '/cadastro' }, { label: c.nome }]} />

<!-- Header estilo perfil: avatar (iniciais) + nome + status + responsável -->
<Card>
	<!-- No celular o Editar desce para uma linha própria (largura toda): ao lado
	     do nome ele espremia o título numa coluna de uma palavra por linha. -->
	<div class="flex flex-wrap items-start gap-x-4 gap-y-3">
		{#if c.logo_url}
			<img src={c.logo_url} alt={c.nome} class="size-12 shrink-0 rounded-full object-cover shadow-sm sm:size-16" />
		{:else}
			<span
				class="grid size-12 shrink-0 place-items-center rounded-full text-base font-semibold text-white shadow-sm sm:size-16 sm:text-lg {corAvatar(c.nome)}"
			>{iniciais(c.nome)}</span>
		{/if}
		<div class="min-w-0 flex-1">
			<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
				<h1 class="min-w-0 text-lg font-semibold leading-snug text-navy wrap-break-word sm:text-[1.3rem]">{c.nome}</h1>
				<Badge tone={statusTone(c.status)}>{statusLabel(c.status)}</Badge>
			</div>
			{#if c.segmento}
				<p class="mt-0.5 text-sm text-grey">{c.segmento}</p>
			{/if}
			{#if c.responsaveis?.length}
				<!-- Discreto como antes (era um scale de 80%), mas com tamanhos reais:
				     o scale deixava nome e rótulo com 9,6 a 11px na tela. -->
				<div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
					<span class="text-xs text-grey">Resp.:</span>
					{#each c.responsaveis as r (r.id)}
						<span class="flex min-w-0 items-center gap-1.5">
							{#if r.avatar_url}
								<img src={r.avatar_url} alt={r.nome} class="size-5 shrink-0 rounded-full object-cover shadow-sm" />
							{:else}
								<span class="grid size-5 shrink-0 place-items-center rounded-full text-[0.55rem] font-semibold text-white {corAvatar(r.nome)}">{iniciais(r.nome)}</span>
							{/if}
							<span class="text-xs font-medium text-navy">{r.nome}</span>
							{#each r.funcoes as f (f)}<CargoBadge funcao={f} />{/each}
						</span>
					{/each}
				</div>
			{/if}
		</div>
		{#if podeEditar(perms, 'clientes')}
			<Button variant="secondary" class="max-sm:w-full" onclick={() => (editAberto = true)}>
				<Icon name="edit" size={15} /> Editar
			</Button>
		{/if}
	</div>
</Card>

{#if temContato}
	<Card class="mt-4">
		<h2 class="mb-3 text-sm font-semibold text-navy">Contato</h2>
		<div class="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each contatos as g (g.titulo)}
				<div class="min-w-0">
					<p class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-grey">{g.titulo}</p>
					<!-- No toque cada link é uma linha de 44px (alvo do dedo); o e-mail
					     comprido quebra dentro da coluna em vez de vazar. -->
					<div class="space-y-1.5 pointer-coarse:space-y-0">
						{#if g.nome}
							<div class="flex items-center gap-2 text-sm"><Icon name="users" size={15} class="shrink-0" /><span class="min-w-0 text-navy wrap-break-word">{g.nome}</span></div>
						{/if}
						{#if g.email}
							<a href={`mailto:${g.email}`} class="flex items-center gap-2 text-sm text-brand hover:underline pointer-coarse:min-h-11"><Icon name="mail" size={15} class="shrink-0" /><span class="min-w-0 wrap-anywhere">{g.email}</span></a>
						{/if}
						{#if g.whatsapp}
							<a href={`https://wa.me/${g.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noopener" class="flex items-center gap-2 text-sm text-brand hover:underline pointer-coarse:min-h-11"><Icon name="phone" size={15} class="shrink-0" />{g.whatsapp}</a>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</Card>
{/if}

{#if dados.length}
	<Card class="mt-4">
		<h2 class="mb-3 text-sm font-semibold text-navy">Identidade</h2>
		<!-- Duas colunas já no celular: são valores curtos (data, plano, dia) e uma
		     coluna só deixava a ficha comprida demais. -->
		<dl class="grid grid-cols-2 gap-x-4 gap-y-3 sm:gap-x-6 lg:grid-cols-3">
			{#each dados as d (d.label)}
				<div class="min-w-0 {d.largo ? 'max-sm:col-span-2' : ''}">
					<dt class="text-xs text-grey">{d.label}</dt>
					<dd class="text-sm font-medium text-navy wrap-break-word">{d.value}</dd>
				</div>
			{/each}
		</dl>
	</Card>
{/if}

<!-- Vault: acessos deste cliente. `data.vault` só vem preenchido para quem tem o
     módulo 'vault' — sem permissão a seção nem existe. -->
{#if data.vault}
	<VaultCard vault={data.vault} colaboradores={data.calendario.colaboradores} {form} />
{/if}

<!-- Calendário de posts do cliente (mesmo do marketing, filtrado a este cliente) -->
<div class="mt-6">
	<h2 class="mb-3 text-sm font-semibold text-navy">Calendário de posts</h2>
	<CalendarioConteudos
		data={data.calendario}
		{form}
		clienteFixo={c.id}
		basePath={`/cadastro/${c.id}`}
		mostrarCabecalho={false}
	/>
</div>

<!-- Zona de perigo -->
{#if podeExcluir(perms, 'clientes')}
<Card class="mt-4">
	<h2 class="mb-3 text-sm font-semibold text-brand-danger">Zona de perigo</h2>
	{#if confirmDelete}
		<form method="POST" action="?/delete">
			<p class="mb-3 text-sm text-slate">Excluir este cliente? Esta ação não pode ser desfeita.</p>
			<div class="flex gap-2">
				<Button variant="danger" type="submit" loading={excluindo} onclick={() => (excluindo = true)}>Sim, excluir</Button>
				<Button variant="secondary" onclick={() => (confirmDelete = false)}>Cancelar</Button>
			</div>
		</form>
	{:else}
		<Button variant="danger" onclick={() => (confirmDelete = true)}>Excluir cliente</Button>
	{/if}
</Card>
{/if}

<Modal open={editAberto} title="Editar cliente" size="lg" onClose={() => (editAberto = false)}>
	<ClienteForm
		action="?/update"
		submitLabel="Salvar alterações"
		colaboradores={data.calendario.colaboradores}
		cliente={form?.values ?? c}
		error={form?.error ?? null}
		onCancel={() => (editAberto = false)}
		onDone={aposEditar}
	/>
</Modal>
