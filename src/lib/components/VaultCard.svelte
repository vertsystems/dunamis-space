<script lang="ts">
	// Vault do cliente — cofre de acessos que vive só na área do cliente.
	// Governado pelo módulo de permissão 'vault': quem não tem 'ver' nem recebe
	// os dados do servidor (o load nem consulta).
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { podeEditar, podeExcluir } from '$lib/permissoes';
	import { Button, Card, Modal } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
	import ChaveVault from '$lib/components/vault/ChaveVault.svelte';
	import VaultForm from '$lib/components/VaultForm.svelte';
	import { Copy, Eye, EyeOff, Info, Pencil, Trash2, ExternalLink } from '@lucide/svelte';
	import { urlAbsoluta, urlCurta } from '$lib/vault';
	import { ehHtml, paraTexto, sanitizarHtml } from '$lib/richtext';
	import type { VaultItem } from '$lib/vault';
	import type { EstadoChave } from '$lib/vaultChave';
	import { toast } from '$lib/toast.svelte';

	let {
		vault,
		colaboradores = [],
		form = null
	}: {
		vault: { itens: VaultItem[]; pendente: boolean; erro: string | null; chave: EstadoChave };
		colaboradores?: {
			id: string;
			nome: string;
			avatar_url?: string | null;
			funcao?: string | null;
			funcoes?: string[] | null;
		}[];
		form?: Record<string, unknown> | null;
	} = $props();

	const perms = $derived(page.data.permissoes);
	const podeMexer = $derived(podeEditar(perms, 'vault'));
	const podeApagar = $derived(podeExcluir(perms, 'vault'));

	// Senhas reveladas nesta sessão de tela (id → visível). Fecha a página, some.
	let reveladas = $state<Record<string, boolean>>({});

	let criando = $state(false);
	// Observações agora são texto formatado: na lista cabe só a dica em texto
	// puro, e o conteúdo com negrito/cor/links abre neste modal.
	let vendoNota = $state<VaultItem | null>(null);
	let editando = $state<VaultItem | null>(null);
	let excluindo = $state<VaultItem | null>(null);
	let apagando = $state(false);

	function nomeResp(id: string | null): string | null {
		if (!id) return null;
		return colaboradores.find((c) => c.id === id)?.nome ?? null;
	}

	async function copiar(texto: string | null, rotulo: string) {
		if (!texto) return;
		try {
			await navigator.clipboard.writeText(texto);
			toast.success(`${rotulo} copiado`);
		} catch {
			toast.error('Não foi possível copiar. Copie manualmente.');
		}
	}

	function aposSalvar() {
		criando = false;
		editando = null;
		toast.success('Acesso salvo');
		invalidateAll();
	}
	function aposExcluir() {
		excluindo = null;
		toast.success('Acesso excluído');
		invalidateAll();
	}
</script>

<Card class="mt-4">
	<div class="mb-4 flex flex-wrap items-center justify-between gap-2">
		<h2 class="flex items-center gap-2 text-sm font-semibold text-navy">
			<Icon name="key" size={17} /> Vault
			{#if vault.chave.liberado}
				<span class="text-sm font-normal text-grey">({vault.itens.length})</span>
			{/if}
		</h2>
		{#if podeMexer && vault.chave.liberado && !vault.pendente}
			<Button size="sm" variant="secondary" onclick={() => (criando = true)}>
				<Icon name="plus" size={15} /> Adicionar acesso
			</Button>
		{/if}
	</div>

	{#if !vault.chave.liberado}
		<ChaveVault estado={vault.chave} compacto />
	{:else if vault.pendente}
		<div class="rounded-[var(--radius)] bg-brand-amber/15 px-4 py-3 text-sm text-brand-brown">
			O cofre ainda não existe no banco. Rode a migration
			<code>0051_cliente_vault.sql</code> no Supabase para liberar esta seção.
		</div>
	{:else if vault.erro}
		<div role="alert" class="text-sm text-brand-danger">{vault.erro}</div>
	{:else if !vault.itens.length}
		<p class="text-sm text-grey">
			Nenhum acesso guardado ainda. Aqui ficam logins e senhas das contas deste cliente — visíveis
			só para quem tem o Vault liberado.
		</p>
	{:else}
		<!-- Uma linha por acesso: com 10+ contas por cliente, o cartão por item fazia
		     a lista virar rolagem. O que sobrava em altura (URL, observações,
		     responsável) foi para a mesma linha, como ícone com dica.
		     Abaixo de 1024px (celular e tablet, telas de toque) cada acesso vira um
		     bloco: nome na 1ª linha; categoria, link, nota e as ações na 2ª; login e
		     senha embaixo. Os botões crescem para 44px no toque, e na linha única não
		     sobrava espaço para o nome nem para a senha. -->
		<div class="overflow-hidden rounded-[var(--radius)] border border-grey-200">
			<!-- Cabeçalho: os rótulos Login/Senha saem de dentro de cada linha. -->
			<div
				class="hidden border-b border-grey-200 bg-bg px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-grey lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:gap-x-3"
			>
				<span>Acesso</span>
				<span>Login</span>
				<span>Senha</span>
				<span class="sr-only">Ações</span>
			</div>

			<ul class="divide-y divide-grey-200/70">
				{#each vault.itens as it (it.id)}
					{@const resp = nomeResp(it.responsavel_id)}
					{@const link = urlAbsoluta(it.url)}
					{@const obs = paraTexto(it.observacoes)}
					{@const nota = [resp ? `Responsável: ${resp}` : null, obs].filter(Boolean).join('\n')}
					<li
						class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 transition-colors hover:bg-bg/60 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1.2fr)_minmax(0,1fr)_auto] lg:py-1.5"
					>
						<!-- Acesso: nome, categoria, link e nota. No computador é uma célula
						     só; abaixo de 1024px o `contents` solta nome e detalhes na grade
						     (nome na largura toda, detalhes ao lado das ações). -->
						<div class="contents lg:flex lg:min-w-0 lg:items-center lg:gap-1.5">
							<span class="col-span-2 truncate text-sm font-semibold text-navy lg:col-span-1 lg:shrink" title={it.titulo}>
								{it.titulo}
							</span>
							<div class="flex min-w-0 items-center gap-1.5 lg:shrink-0">
								{#if it.categoria}
									<span
										class="min-w-0 truncate rounded-full bg-bg px-1.5 py-0.5 text-xs font-medium text-slate"
										title={it.categoria}
									>
										{it.categoria}
									</span>
								{/if}
								{#if link}
									<a
										href={link}
										target="_blank"
										rel="noopener"
										class="grid shrink-0 place-items-center text-grey transition-colors hover:text-brand pointer-coarse:size-11"
										title={urlCurta(it.url)}
										aria-label="Abrir {urlCurta(it.url)}"
									>
										<ExternalLink size={13} />
									</a>
								{/if}
								{#if nota}
									{#if obs}
										<button
											class="grid shrink-0 place-items-center text-grey transition-colors hover:text-brand pointer-coarse:size-11"
											title={nota}
											aria-label="Ver observações de {it.titulo}"
											onclick={() => (vendoNota = it)}
										>
											<Info size={13} />
										</button>
									{:else}
										<span class="shrink-0 text-grey" title={nota}>
											<Info size={13} />
											<span class="sr-only">{nota}</span>
										</span>
									{/if}
								{/if}
							</div>
						</div>

						<!-- Login -->
						<div class="col-span-2 flex min-w-0 items-center gap-1 lg:col-span-1">
							<span class="w-12 shrink-0 text-xs text-grey lg:hidden">Login</span>
							<span class="min-w-0 flex-1 truncate text-sm text-slate" title={it.login ?? ''}>
								{it.login || '—'}
							</span>
							{#if it.login}
								<button
									class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
									aria-label="Copiar login"
									title="Copiar login"
									onclick={() => copiar(it.login, 'Login')}
								>
									<Copy size={13} />
								</button>
							{/if}
						</div>

						<!-- Senha -->
						<div class="col-span-2 flex min-w-0 items-center gap-1 lg:col-span-1">
							<span class="w-12 shrink-0 text-xs text-grey lg:hidden">Senha</span>
							<span class="min-w-0 flex-1 truncate font-mono text-sm text-slate">
								{#if !it.senha}
									—
								{:else if reveladas[it.id]}
									{it.senha}
								{:else}
									••••••••
								{/if}
							</span>
							{#if it.senha}
								<button
									class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
									aria-label={reveladas[it.id] ? 'Ocultar senha' : 'Mostrar senha'}
									title={reveladas[it.id] ? 'Ocultar' : 'Mostrar'}
									onclick={() => (reveladas = { ...reveladas, [it.id]: !reveladas[it.id] })}
								>
									{#if reveladas[it.id]}<EyeOff size={13} />{:else}<Eye size={13} />{/if}
								</button>
								<button
									class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
									aria-label="Copiar senha"
									title="Copiar senha"
									onclick={() => copiar(it.senha, 'Senha')}
								>
									<Copy size={13} />
								</button>
							{/if}
						</div>

						<!-- Ações: sempre à vista, discretas (mesmo padrão do Pag's Up). Abaixo
						     de 1024px ficam na 2ª linha, à direita dos detalhes. -->
						<div class="col-start-2 row-start-2 flex shrink-0 items-center gap-0.5 justify-self-end lg:col-start-auto lg:row-start-auto">
							{#if podeMexer}
								<button
									class="grid size-6 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
									aria-label="Editar acesso"
									title="Editar"
									onclick={() => (editando = it)}
								>
									<Pencil size={13} />
								</button>
							{/if}
							{#if podeApagar}
								<button
									class="grid size-6 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-brand-danger/10 hover:text-brand-danger pointer-coarse:size-11"
									aria-label="Excluir acesso"
									title="Excluir"
									onclick={() => (excluindo = it)}
								>
									<Trash2 size={13} />
								</button>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		</div>
	{/if}
</Card>

<Modal
	open={!!vendoNota}
	title="Observações"
	subtitle={vendoNota?.titulo}
	size="lg"
	onClose={() => (vendoNota = null)}
>
	{#if vendoNota}
		{#if ehHtml(vendoNota.observacoes)}
			<!-- Conteúdo do editor. Passa pelo sanitizador na saída também: o que
			     está no banco pode ser anterior à higienização na gravação. -->
			<div class="vault-nota text-sm text-navy-900">
				{@html sanitizarHtml(vendoNota.observacoes)}
			</div>
		{:else}
			<p class="whitespace-pre-wrap text-sm text-navy-900 wrap-break-word">{vendoNota.observacoes}</p>
		{/if}
	{/if}
	<!-- No rodapé do Modal: com uma nota longa os botões continuam à vista. -->
	{#snippet rodape()}
		{#if podeMexer}
			<Button
				variant="secondary"
				onclick={() => {
					editando = vendoNota;
					vendoNota = null;
				}}
			>
				Editar
			</Button>
		{/if}
		<Button onclick={() => (vendoNota = null)}>Fechar</Button>
	{/snippet}
</Modal>

<Modal open={criando} title="Novo acesso" size="lg" onClose={() => (criando = false)}>
	<VaultForm
		action="?/vault_criar"
		submitLabel="Adicionar"
		{colaboradores}
		item={(form?.values as Record<string, unknown>) ?? null}
		error={(form?.vaultError as string | null) ?? null}
		onCancel={() => (criando = false)}
		onDone={aposSalvar}
	/>
</Modal>

<Modal
	open={!!editando}
	title="Editar acesso"
	size="lg"
	onClose={() => (editando = null)}
>
	{#if editando}
		<VaultForm
			action="?/vault_atualizar"
			submitLabel="Salvar alterações"
			{colaboradores}
			item={editando}
			error={(form?.vaultError as string | null) ?? null}
			onCancel={() => (editando = null)}
			onDone={aposSalvar}
		/>
	{/if}
</Modal>

<Modal open={!!excluindo} title="Excluir acesso" onClose={() => (excluindo = null)}>
	{#if excluindo}
		<p class="text-sm text-slate wrap-break-word">
			Excluir <strong class="text-navy">{excluindo.titulo}</strong> do cofre deste cliente? A senha
			guardada some junto e não dá para desfazer.
		</p>
		<!-- Os botões ficam no rodapé do Modal; o "Sim, excluir" envia este form
		     pelo atributo `form`. -->
		<form
			id="vault-excluir-form"
			method="POST"
			action="?/vault_excluir"
			use:enhance={() => {
				apagando = true;
				return async ({ result, update }) => {
					apagando = false;
					if (result.type === 'success') {
						aposExcluir();
						return;
					}
					await update();
				};
			}}
		>
			<input type="hidden" name="id" value={excluindo.id} />
		</form>
	{/if}
	{#snippet rodape()}
		<Button type="button" variant="secondary" onclick={() => (excluindo = null)}>Cancelar</Button>
		<Button type="submit" form="vault-excluir-form" variant="danger" loading={apagando}>Sim, excluir</Button>
	{/snippet}
</Modal>

<style>
	/* Espelha o que o RichText mostra enquanto se escreve. */
	.vault-nota :global(ul) {
		list-style: disc;
		padding-left: 1.25rem;
		margin: 0.25rem 0;
	}
	.vault-nota :global(a) {
		color: var(--color-brand);
		text-decoration: underline;
		word-break: break-all;
	}
</style>
