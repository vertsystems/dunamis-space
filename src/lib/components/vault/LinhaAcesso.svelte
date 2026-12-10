<script lang="ts">
	// Uma linha do Vault: acesso, login e senha, com copiar e mostrar. É o mesmo
	// desenho da linha do cofre do cliente (VaultCard), com os avisos da ferramenta:
	// senha repetida, a conferir, arquivado e "só a direção".
	import { Copy, Eye, EyeOff, Info, Landmark, Pencil, Trash2, ExternalLink, Lock, ShieldCheck } from '@lucide/svelte';
	import { urlAbsoluta, urlCurta, type VaultAcesso } from '$lib/vault';
	import { toast } from '$lib/toast.svelte';

	let {
		acesso,
		repetida = false,
		podeMexer = false,
		podeApagar = false,
		onVer,
		onEditar,
		onExcluir
	}: {
		acesso: VaultAcesso;
		repetida?: boolean;
		podeMexer?: boolean;
		podeApagar?: boolean;
		onVer: (a: VaultAcesso) => void;
		onEditar: (a: VaultAcesso) => void;
		onExcluir: (a: VaultAcesso) => void;
	} = $props();

	// A senha revelada vale só enquanto a linha está na tela.
	let revelada = $state(false);

	const link = $derived(urlAbsoluta(acesso.url));
	const arquivado = $derived(acesso.situacao === 'arquivado');
	// Banco, cartão ou carteira: o sigilo não vem na lista, abre na janela de detalhes.
	const financeiro = $derived(acesso.tipo === 'financeiro');
	// O "i" abre os detalhes quando há algo além do que a linha mostra.
	const temDetalhe = $derived(
		!financeiro &&
			!!(acesso.observacoes || acesso.dois_fatores || acesso.recuperacao || (acesso.entra_por && acesso.login))
	);

	async function copiar(texto: string | null, rotulo: string) {
		if (!texto) return;
		try {
			await navigator.clipboard.writeText(texto);
			toast.success(`${rotulo} copiado`);
		} catch {
			toast.error('Não foi possível copiar. Copie manualmente.');
		}
	}

	const botao =
		'grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11';
</script>

<li
	class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-3 py-2 transition-colors hover:bg-bg/60 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1.3fr)_minmax(0,1fr)_3.25rem] lg:py-1.5"
	class:opacity-60={arquivado}
>
	<!-- Acesso: nome, categoria, avisos, link e detalhes. -->
	<div class="contents lg:flex lg:min-w-0 lg:items-center lg:gap-1.5">
		<button
			type="button"
			class="col-span-2 min-w-0 truncate text-left text-sm font-semibold text-navy hover:text-brand lg:col-span-1 lg:shrink"
			title="Ver detalhes de {acesso.titulo}"
			onclick={() => onVer(acesso)}
		>
			{#if financeiro}<Landmark size={13} class="mr-1 inline-block align-[-2px] text-grey" aria-hidden="true" />{/if}{acesso.titulo}
		</button>
		<div class="flex min-w-0 flex-wrap items-center gap-1.5 lg:shrink-0 lg:flex-nowrap">
			{#if acesso.categoria}
				<span class="min-w-0 truncate rounded-full bg-bg px-1.5 py-0.5 text-xs font-medium text-slate" title={acesso.categoria}>
					{acesso.categoria}
				</span>
			{/if}
			{#if acesso.restrito}
				<span class="grid shrink-0 place-items-center text-brand" title="Só a direção vê">
					<Lock size={13} aria-hidden="true" /><span class="sr-only">Só a direção vê</span>
				</span>
			{/if}
			{#if repetida}
				<span class="shrink-0 rounded-full bg-brand-amber/15 px-1.5 py-0.5 text-xs font-medium text-[#7a5310]" title="A mesma senha está em outro acesso">
					repetida
				</span>
			{/if}
			{#if acesso.situacao === 'conferir'}
				<span class="shrink-0 rounded-full bg-brand-amber/15 px-1.5 py-0.5 text-xs font-medium text-[#7a5310]" title="Login ou senha a conferir">
					a conferir
				</span>
			{/if}
			{#if arquivado}
				<span class="shrink-0 rounded-full bg-bg px-1.5 py-0.5 text-xs font-medium text-slate">arquivado</span>
			{/if}
			{#if link}
				<a
					href={link}
					target="_blank"
					rel="noopener"
					class="grid shrink-0 place-items-center text-grey transition-colors hover:text-brand pointer-coarse:size-11"
					title={urlCurta(acesso.url)}
					aria-label="Abrir {urlCurta(acesso.url)}"
				>
					<ExternalLink size={13} />
				</a>
			{/if}
			{#if temDetalhe}
				<button
					type="button"
					class="grid shrink-0 place-items-center text-grey transition-colors hover:text-brand pointer-coarse:size-11"
					title="Ver detalhes"
					aria-label="Ver detalhes de {acesso.titulo}"
					onclick={() => onVer(acesso)}
				>
					<Info size={13} />
				</button>
			{/if}
		</div>
	</div>

	{#if financeiro}
		<!-- Titular (ou o login do app) no lugar do login -->
		<div class="col-span-2 flex min-w-0 items-center gap-1 lg:col-span-1">
			<span class="w-12 shrink-0 text-xs text-grey lg:hidden">Titular</span>
			<span class="min-w-0 flex-1 truncate text-sm text-slate" title={acesso.titular ?? acesso.login ?? ''}>
				{acesso.titular || acesso.login || '—'}
			</span>
		</div>
		<!-- O sigilo fica guardado criptografado: abre só a pedido -->
		<div class="col-span-2 flex min-w-0 items-center gap-1 lg:col-span-1">
			<span class="w-12 shrink-0 text-xs text-grey lg:hidden">Dados</span>
			<button
				type="button"
				class="inline-flex min-w-0 items-center gap-1.5 rounded-full bg-brand-green/12 px-2 py-0.5 text-xs font-medium text-[#067647] transition-colors hover:bg-brand-green/20 pointer-coarse:min-h-11"
				title="Abrir agência, conta, cartão e senhas"
				onclick={() => onVer(acesso)}
			>
				<ShieldCheck size={13} aria-hidden="true" />
				<span class="truncate">Ver dados</span>
			</button>
		</div>
	{:else}
	<!-- Login (ou por qual conta se entra, quando não há login próprio) -->
	<div class="col-span-2 flex min-w-0 items-center gap-1 lg:col-span-1">
		<span class="w-12 shrink-0 text-xs text-grey lg:hidden">Login</span>
		{#if acesso.login}
			<span class="min-w-0 flex-1 truncate text-sm text-slate" title={acesso.login}>{acesso.login}</span>
			<button type="button" class={botao} aria-label="Copiar login" title="Copiar login" onclick={() => copiar(acesso.login, 'Login')}>
				<Copy size={13} />
			</button>
		{:else if acesso.entra_por}
			<span class="min-w-0 flex-1 truncate text-sm italic text-grey" title="Entra por {acesso.entra_por}">
				via {acesso.entra_por}
			</span>
		{:else}
			<span class="min-w-0 flex-1 text-sm text-slate">—</span>
		{/if}
	</div>

	<!-- Senha -->
	<div class="col-span-2 flex min-w-0 items-center gap-1 lg:col-span-1">
		<span class="w-12 shrink-0 text-xs text-grey lg:hidden">Senha</span>
		<span class="min-w-0 flex-1 truncate font-mono text-sm text-slate">
			{#if !acesso.senha}—{:else if revelada}{acesso.senha}{:else}••••••••{/if}
		</span>
		{#if acesso.senha}
			<button
				type="button"
				class={botao}
				aria-label={revelada ? 'Ocultar senha' : 'Mostrar senha'}
				title={revelada ? 'Ocultar' : 'Mostrar'}
				onclick={() => (revelada = !revelada)}
			>
				{#if revelada}<EyeOff size={13} />{:else}<Eye size={13} />{/if}
			</button>
			<button type="button" class={botao} aria-label="Copiar senha" title="Copiar senha" onclick={() => copiar(acesso.senha, 'Senha')}>
				<Copy size={13} />
			</button>
		{/if}
	</div>
	{/if}

	<!-- Ações -->
	<div class="col-start-2 row-start-2 flex shrink-0 items-center gap-0.5 justify-self-end lg:col-start-auto lg:row-start-auto">
		{#if podeMexer}
			<button type="button" class={botao} aria-label="Editar acesso" title="Editar" onclick={() => onEditar(acesso)}>
				<Pencil size={13} />
			</button>
		{/if}
		{#if podeApagar}
			<button
				type="button"
				class="grid size-6 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-brand-danger/10 hover:text-brand-danger pointer-coarse:size-11"
				aria-label="Excluir acesso"
				title="Excluir"
				onclick={() => onExcluir(acesso)}
			>
				<Trash2 size={13} />
			</button>
		{/if}
	</div>
</li>
