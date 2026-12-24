<script lang="ts">
	// Vault: todos os acessos num lugar só. Escolhe-se de quem é (cliente, projeto ou pessoa),
	// busca-se por qualquer palavra e copia-se login e senha sem abrir cadastro nenhum.
	// O que cada pessoa vê é decidido no banco (RLS da migration 0116); a tela só mostra.
	import { deserialize, enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import { Button, EmptyState, Modal, Select, Tabs } from '$lib/components/ui';
	import Icon from '$lib/components/Icon.svelte';
	import ChaveVault from '$lib/components/vault/ChaveVault.svelte';
	import AcessoForm from '$lib/components/vault/AcessoForm.svelte';
	import FinanceiroForm from '$lib/components/vault/FinanceiroForm.svelte';
	import LinhaAcesso from '$lib/components/vault/LinhaAcesso.svelte';
	import { Copy, ExternalLink, Eye, EyeOff, KeyRound, LockKeyhole, Search, ShieldCheck, X } from '@lucide/svelte';
	import { podeEditar, podeExcluir } from '$lib/permissoes';
	import { ehHtml, sanitizarHtml } from '$lib/richtext';
	import { toast } from '$lib/toast.svelte';
	import {
		VAULT_CAMPOS_SEGREDO,
		VAULT_ESCOPOS,
		VAULT_SITUACOES,
		agruparPorDono,
		chaveDono,
		donoDoAcesso,
		filtrarAcessos,
		senhasRepetidas,
		urlAbsoluta,
		urlCurta,
		type VaultAcesso,
		type VaultDono,
		type VaultEscopo,
		type VaultFiltro,
		type VaultSegredos
	} from '$lib/vault';

	let { data, form } = $props();

	const cofre = $derived(data.cofre);
	const aberto = $derived(data.chave.liberado);
	let trocandoChave = $state(false);

	// Aba esquecida aberta: passados os 7 dias, a próxima olhada já encontra o cofre fechado.
	function conferirPrazo() {
		if (aberto && data.chave.ate && Date.now() > Date.parse(data.chave.ate)) location.reload();
	}

	/** Recarrega a página depois de trancar, para nenhuma senha ficar na memória da aba. */
	async function trancar() {
		try {
			const r = await fetch('?/chave_trancar', { method: 'POST', body: new FormData(), headers: { 'x-sveltekit-action': 'true' } });
			if (deserialize(await r.text()).type === 'success') return location.reload();
		} catch {
			// cai no aviso abaixo
		}
		toast.error('Não foi possível trancar. Tente de novo.');
	}
	const perms = $derived(page.data.permissoes);
	const podeMexer = $derived(podeEditar(perms, 'vault'));
	const podeApagar = $derived(podeExcluir(perms, 'vault'));

	// ---------- filtros ----------
	let termo = $state('');
	let escopo = $state<VaultEscopo | 'tudo'>('tudo');
	/** Chave do dono escolhido ('' = todos do escopo). */
	let dono = $state('');
	let categoria = $state('');
	let recorte = $state<VaultFiltro['recorte']>('todos');
	let campoBusca = $state<HTMLInputElement | null>(null);

	// Trocou de aba e o dono escolhido era de outro tipo: volta para "todos".
	$effect(() => {
		if (dono && escopo !== 'tudo' && !dono.startsWith(`${escopo}:`)) dono = '';
	});

	const escoposVisiveis = $derived(VAULT_ESCOPOS.filter((e) => cofre.donos.some((d) => d.escopo === e.id)));
	const abas = $derived([
		{ value: 'tudo', label: 'Tudo' },
		...escoposVisiveis.map((e) => ({ value: e.id, label: e.plural }))
	]);

	const nomes = $derived(new Map(cofre.donos.map((d) => [chaveDono(d.escopo, d.id), d.nome])));
	const nomeDoDono = (chave: string) => nomes.get(chave) ?? '';
	const repetidas = $derived(senhasRepetidas(cofre.itens));

	/** Quantos acessos em uso (não arquivados) cada dono tem. */
	const porDono = $derived.by(() => {
		const m = new Map<string, number>();
		for (const a of cofre.itens) {
			if (a.situacao === 'arquivado') continue;
			const k = donoDoAcesso(a);
			m.set(k, (m.get(k) ?? 0) + 1);
		}
		return m;
	});

	const donosDaAba = $derived(cofre.donos.filter((d) => escopo === 'tudo' || d.escopo === escopo));
	const donoEscolhido = $derived(cofre.donos.find((d) => chaveDono(d.escopo, d.id) === dono) ?? null);

	/** Acessos do dono ou da aba, antes de busca e recorte: é a base dos números do topo. */
	const daSelecao = $derived(
		cofre.itens.filter((a) => (dono ? donoDoAcesso(a) === dono : escopo === 'tudo' || a.escopo === escopo))
	);
	const numeros = $derived({
		emUso: daSelecao.filter((a) => a.situacao !== 'arquivado').length,
		financeiro: daSelecao.filter((a) => a.tipo === 'financeiro' && a.situacao !== 'arquivado').length,
		repetidas: daSelecao.filter((a) => repetidas.has(a.id) && a.situacao !== 'arquivado').length,
		conferir: daSelecao.filter((a) => a.situacao === 'conferir').length,
		arquivados: daSelecao.filter((a) => a.situacao === 'arquivado').length
	});
	const categorias = $derived(
		[...new Set(daSelecao.map((a) => a.categoria).filter((c): c is string => !!c))].sort((a, b) =>
			a.localeCompare(b, 'pt-BR')
		)
	);

	const visiveis = $derived(
		filtrarAcessos(cofre.itens, { termo, escopo, dono: dono || null, categoria, recorte }, nomeDoDono, repetidas)
	);
	const grupos = $derived(agruparPorDono(visiveis, cofre.donos));
	const filtrando = $derived(termo.trim() !== '' || categoria !== '' || recorte !== 'todos');

	function limparFiltros() {
		termo = '';
		categoria = '';
		recorte = 'todos';
	}

	// "/" leva o cursor para a busca, como nos sistemas de atalho.
	function atalho(e: KeyboardEvent) {
		const alvo = e.target as HTMLElement | null;
		const digitando = alvo?.closest('input, textarea, select, [contenteditable="true"]');
		if (e.key === '/' && !digitando && !e.metaKey && !e.ctrlKey) {
			e.preventDefault();
			campoBusca?.focus();
		}
	}

	// ---------- modais ----------
	let criandoEm = $state<string | null>(null); // chave do dono ('' = sem dono escolhido)
	let tipoNovo = $state('acesso'); // 'acesso' ou 'financeiro', na janela de novo
	let vendo = $state<VaultAcesso | null>(null);
	let senhaVisivel = $state(false);
	let editando = $state<VaultAcesso | null>(null);
	let excluindo = $state<VaultAcesso | null>(null);
	let apagando = $state(false);

	// Sigilo de banco, cartão e carteira: vem do servidor só quando a pessoa abre o registro,
	// e fica na memória só enquanto a janela está aberta.
	let segredos = $state<VaultSegredos | null>(null);
	let abrindoSegredos = $state(false);
	let erroSegredos = $state<string | null>(null);

	async function buscarSegredos(id: string): Promise<VaultSegredos | null> {
		abrindoSegredos = true;
		erroSegredos = null;
		try {
			const corpo = new FormData();
			corpo.set('id', id);
			const resposta = await fetch('?/revelar', { method: 'POST', body: corpo, headers: { 'x-sveltekit-action': 'true' } });
			const resultado = deserialize(await resposta.text());
			if (resultado.type === 'success') return ((resultado.data as { segredos?: VaultSegredos })?.segredos ?? {}) as VaultSegredos;
			erroSegredos =
				resultado.type === 'failure'
					? ((resultado.data as { erro?: string })?.erro ?? 'Não foi possível abrir os dados.')
					: 'Não foi possível abrir os dados.';
			return null;
		} catch {
			erroSegredos = 'Sem conexão para abrir os dados. Tente de novo.';
			return null;
		} finally {
			abrindoSegredos = false;
		}
	}

	async function ver(a: VaultAcesso) {
		segredos = null;
		erroSegredos = null;
		senhaVisivel = false;
		vendo = a;
		if (a.tipo === 'financeiro') segredos = await buscarSegredos(a.id);
	}

	async function editar(a: VaultAcesso) {
		vendo = null;
		if (a.tipo === 'financeiro') {
			// Salvar regrava o sigilo inteiro: sem conseguir abrir, não se edita.
			const abertos = await buscarSegredos(a.id);
			if (!abertos) {
				toast.error(erroSegredos ?? 'Não foi possível abrir os dados para editar.');
				return;
			}
			segredos = abertos;
		}
		editando = a;
	}

	function fecharVer() {
		vendo = null;
		segredos = null;
		senhaVisivel = false;
	}
	function fecharEdicao() {
		editando = null;
		segredos = null;
	}

	async function copiar(texto: string | null | undefined, rotulo: string) {
		if (!texto) return;
		try {
			await navigator.clipboard.writeText(texto);
			toast.success(`${rotulo} copiado`);
		} catch {
			toast.error('Não foi possível copiar. Copie manualmente.');
		}
	}

	const erroDoForm = $derived((form as { erro?: string } | null)?.erro ?? null);

	async function aposSalvar() {
		criandoEm = null;
		fecharEdicao();
		toast.success('Acesso salvo');
		await invalidate('vault:dados');
	}

	function rotuloEscopo(e: VaultEscopo) {
		return VAULT_ESCOPOS.find((x) => x.id === e)?.label ?? e;
	}
	function rotuloSituacao(s: string) {
		return VAULT_SITUACOES.find((x) => x.id === s)?.label ?? s;
	}
	function linkDoCadastro(d: VaultDono): string | null {
		if (d.escopo === 'cliente') return `/cadastro/${d.id}`;
		if (d.escopo === 'projeto') return `/projetos/${d.id}`;
		return null;
	}
	function dataCurta(iso: string | null): string {
		return iso ? new Date(iso).toLocaleDateString('pt-BR') : '';
	}

	const RECORTES: { id: VaultFiltro['recorte']; label: string; n: () => number }[] = [
		{ id: 'todos', label: 'Em uso', n: () => numeros.emUso },
		{ id: 'financeiro', label: 'Bancos e cartões', n: () => numeros.financeiro },
		{ id: 'repetidas', label: 'Senha repetida', n: () => numeros.repetidas },
		{ id: 'conferir', label: 'A conferir', n: () => numeros.conferir },
		{ id: 'arquivados', label: 'Arquivados', n: () => numeros.arquivados }
	];
</script>

<svelte:head>
	<title>Vault | Dunamis Space</title>
</svelte:head>

<svelte:window onkeydown={atalho} onfocus={conferirPrazo} />
<svelte:document onvisibilitychange={conferirPrazo} />

{#snippet avatar(d: VaultDono, tamanho: string)}
	{#if d.imagem}
		<img src={d.imagem} alt="" class="{tamanho} shrink-0 rounded-full border border-grey-200 bg-surface object-cover" />
	{:else}
		<span class="{tamanho} grid shrink-0 place-items-center rounded-full bg-brand/10 text-xs font-semibold uppercase text-brand" aria-hidden="true">
			{d.nome.slice(0, 1)}
		</span>
	{/if}
{/snippet}

{#if !aberto}
	<ChaveVault estado={data.chave} />
{:else}
<div class="space-y-4">
	<!-- Topo: nome, busca e o botão de novo acesso -->
	<div class="flex flex-wrap items-center justify-between gap-3">
		<div>
			<h1 class="text-xl font-bold leading-none text-navy">Vault</h1>
			<p class="mt-1 text-xs text-grey">Logins e senhas de clientes, projetos e pessoas, num lugar só</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
		<Button variant="ghost" onclick={trancar} title="Pede a chave de novo neste aparelho">
			<LockKeyhole size={16} aria-hidden="true" /> Trancar agora
		</Button>
		{#if data.chave.direcao}
			<Button variant="ghost" onclick={() => (trocandoChave = true)}>
				<KeyRound size={16} aria-hidden="true" /> Trocar chave
			</Button>
		{/if}
		{#if podeMexer}
			<Button
				onclick={() => {
					tipoNovo = recorte === 'financeiro' ? 'financeiro' : 'acesso';
					criandoEm = dono;
				}}
			>
				<Icon name="plus" size={16} /> Novo acesso
			</Button>
		{/if}
		</div>
	</div>

	<div class="flex flex-wrap items-center gap-3">
		<div class="relative min-w-0 flex-1 basis-72">
			<Search size={16} class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-grey" aria-hidden="true" />
			<input
				bind:this={campoBusca}
				bind:value={termo}
				type="search"
				autocomplete="off"
				autocapitalize="none"
				spellcheck="false"
				aria-label="Buscar acesso"
				placeholder="Buscar por serviço, login, dono ou categoria ( / )"
				class="h-11 w-full rounded-[var(--radius)] border border-grey-200 bg-surface pl-9 pr-9 text-sm text-navy-900 shadow-xs transition-colors placeholder:text-grey/90 hover:border-grey focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 [&::-webkit-search-cancel-button]:hidden"
			/>
			{#if termo}
				<button
					type="button"
					class="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-[var(--radius-sm)] text-grey transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
					aria-label="Limpar busca"
					onclick={() => {
						termo = '';
						campoBusca?.focus();
					}}
				>
					<X size={15} />
				</button>
			{/if}
		</div>
		{#if abas.length > 2}
			<Tabs items={abas} bind:value={escopo} />
		{/if}
	</div>

	{#if cofre.erro}
		<div role="alert" class="rounded-[var(--radius)] bg-brand-danger/10 px-4 py-3 text-sm text-brand-danger">
			Não foi possível carregar o cofre: {cofre.erro}
		</div>
	{/if}

	<div class="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
		<!-- De quem: lista de donos no computador, caixa de escolha no celular e no tablet -->
		<div class="lg:hidden">
			<Select label="De quem" name="dono" bind:value={dono}>
				<option value="">Todos ({numeros.emUso})</option>
				{#each escoposVisiveis.filter((e) => escopo === 'tudo' || e.id === escopo) as e (e.id)}
					<optgroup label={e.plural}>
						{#each donosDaAba.filter((d) => d.escopo === e.id) as d (d.id)}
							{@const k = chaveDono(d.escopo, d.id)}
							<option value={k}>{d.nome} ({porDono.get(k) ?? 0})</option>
						{/each}
					</optgroup>
				{/each}
			</Select>
		</div>

		<nav class="hidden rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-2 shadow-sm lg:block" aria-label="De quem é o acesso">
			<button
				type="button"
				class="flex w-full items-center gap-2 rounded-[var(--radius)] px-2 py-1.5 text-left text-sm transition-colors {dono === ''
					? 'bg-brand/10 font-semibold text-navy'
					: 'text-slate hover:bg-bg'}"
				aria-current={dono === '' ? 'true' : undefined}
				onclick={() => (dono = '')}
			>
				<span class="min-w-0 flex-1 truncate">Todos</span>
				<span class="text-xs tabular-nums text-grey">{numeros.emUso}</span>
			</button>
			{#each escoposVisiveis.filter((e) => escopo === 'tudo' || e.id === escopo) as e (e.id)}
				<p class="mt-3 px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-grey">{e.plural}</p>
				<ul>
					{#each donosDaAba.filter((d) => d.escopo === e.id) as d (d.id)}
						{@const k = chaveDono(d.escopo, d.id)}
						{@const n = porDono.get(k) ?? 0}
						<li>
							<button
								type="button"
								class="flex w-full items-center gap-2 rounded-[var(--radius)] px-2 py-1.5 text-left text-sm transition-colors {dono === k
									? 'bg-brand/10 font-semibold text-navy'
									: 'text-slate hover:bg-bg'}"
								class:opacity-60={n === 0 && dono !== k}
								aria-current={dono === k ? 'true' : undefined}
								title={d.detalhe ? `${d.nome} (${d.detalhe})` : d.nome}
								onclick={() => (dono = k)}
							>
								{@render avatar(d, 'size-5')}
								<span class="min-w-0 flex-1 truncate">{d.nome}</span>
								<span class="text-xs tabular-nums text-grey">{n}</span>
							</button>
						</li>
					{/each}
				</ul>
			{/each}
		</nav>

		<div class="min-w-0 space-y-3">
			<!-- Recortes e categoria -->
			<div class="flex flex-wrap items-center gap-2">
				{#each RECORTES as r (r.id)}
					{@const n = r.n()}
					{#if r.id === 'todos' || n > 0 || recorte === r.id}
						<button
							type="button"
							class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors pointer-coarse:min-h-11 {recorte === r.id
								? 'border-brand bg-brand/10 font-semibold text-navy'
								: 'border-grey-200 bg-surface text-slate hover:border-grey'}"
							aria-pressed={recorte === r.id}
							onclick={() => (recorte = r.id)}
						>
							{r.label}
							<span class="text-xs tabular-nums text-grey">{n}</span>
						</button>
					{/if}
				{/each}
				{#if categorias.length > 1}
					<select
						bind:value={categoria}
						aria-label="Categoria"
						class="h-8 rounded-full border border-grey-200 bg-surface px-3 text-sm text-slate transition-colors hover:border-grey focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 pointer-coarse:h-11"
					>
						<option value="">Todas as categorias</option>
						{#each categorias as c (c)}<option value={c}>{c}</option>{/each}
					</select>
				{/if}
				{#if filtrando}
					<button type="button" class="text-sm text-grey underline hover:text-navy pointer-coarse:min-h-11" onclick={limparFiltros}>
						Limpar filtros
					</button>
				{/if}
			</div>

			{#if !grupos.length}
				{#if filtrando}
					<EmptyState icon="search" title="Nada encontrado" description="Nenhum acesso casa com a busca e os filtros de agora.">
						<Button variant="secondary" onclick={limparFiltros}>Limpar filtros</Button>
					</EmptyState>
				{:else}
					<EmptyState
						icon="key"
						title={donoEscolhido ? `Nenhum acesso de ${donoEscolhido.nome} ainda` : 'Nenhum acesso guardado ainda'}
						description="Guarde aqui login, senha, por onde se entra e como recuperar a conta."
					>
						{#if podeMexer}
							<Button onclick={() => (criandoEm = dono)}><Icon name="plus" size={16} /> Novo acesso</Button>
						{/if}
					</EmptyState>
				{/if}
			{:else}
				{#each grupos as g (chaveDono(g.dono.escopo, g.dono.id))}
					{@const k = chaveDono(g.dono.escopo, g.dono.id)}
					{@const cadastro = linkDoCadastro(g.dono)}
					<section class="overflow-hidden rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-sm">
						<header class="flex items-center gap-2 border-b border-grey-200 px-3 py-2">
							{@render avatar(g.dono, 'size-6')}
							<button
								type="button"
								class="min-w-0 truncate text-left text-sm font-semibold text-navy hover:text-brand"
								title="Ver só {g.dono.nome}"
								onclick={() => (dono = k)}
							>
								{g.dono.nome}
							</button>
							<span class="shrink-0 rounded-full bg-bg px-1.5 py-0.5 text-xs font-medium text-slate">{rotuloEscopo(g.dono.escopo)}</span>
							{#if g.dono.detalhe}
								<span class="shrink-0 text-xs text-grey">{g.dono.detalhe}</span>
							{/if}
							<span class="shrink-0 text-xs tabular-nums text-grey">{g.itens.length}</span>
							<span class="flex-1"></span>
							{#if cadastro}
								<a
									href={cadastro}
									class="grid size-7 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
									title="Abrir o cadastro de {g.dono.nome}"
									aria-label="Abrir o cadastro de {g.dono.nome}"
								>
									<ExternalLink size={14} />
								</a>
							{/if}
							{#if podeMexer}
								<button
									type="button"
									class="grid size-7 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
									title="Novo acesso de {g.dono.nome}"
									aria-label="Novo acesso de {g.dono.nome}"
									onclick={() => {
										tipoNovo = recorte === 'financeiro' ? 'financeiro' : 'acesso';
										criandoEm = k;
									}}
								>
									<Icon name="plus" size={15} />
								</button>
							{/if}
						</header>
						<div
							class="hidden border-b border-grey-200 bg-bg px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-grey lg:grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1.3fr)_minmax(0,1fr)_3.25rem] lg:gap-x-3"
						>
							<span>Acesso</span>
							<span>Login</span>
							<span>Senha</span>
							<span class="sr-only">Ações</span>
						</div>
						<ul class="divide-y divide-grey-200/70">
							{#each g.itens as a (a.id)}
								<LinhaAcesso
									acesso={a}
									repetida={repetidas.has(a.id)}
									{podeMexer}
									{podeApagar}
									onVer={ver}
									onEditar={editar}
									onExcluir={(x) => (excluindo = x)}
								/>
							{/each}
						</ul>
					</section>
				{/each}
			{/if}
		</div>
	</div>
</div>
{/if}

<Modal open={trocandoChave} title="Trocar a chave do Vault" onClose={() => (trocandoChave = false)}>
	{#if trocandoChave}
		<ChaveVault
			estado={data.chave}
			trocar
			onPronto={() => {
				trocandoChave = false;
				toast.success('Chave trocada');
			}}
		/>
	{/if}
</Modal>

{#snippet campo(rotulo: string, valor: string | null | undefined, opcoes: { mono?: boolean; copiar?: boolean; largo?: boolean } = {})}
	<div class={opcoes.largo ? 'sm:col-span-2' : ''}>
		<dt class="text-xs font-semibold uppercase tracking-wide text-grey">{rotulo}</dt>
		<dd class="flex items-start gap-1 text-navy-900">
			<span class="min-w-0 flex-1 whitespace-pre-wrap wrap-break-word" class:font-mono={opcoes.mono && !!valor}>{valor || '—'}</span>
			{#if opcoes.copiar && valor}
				<button
					type="button"
					class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
					aria-label="Copiar {rotulo}"
					title="Copiar"
					onclick={() => copiar(valor, rotulo)}
				>
					<Copy size={13} />
				</button>
			{/if}
		</dd>
	</div>
{/snippet}

<!-- Detalhes de um acesso -->
<Modal open={!!vendo} title={vendo?.titulo ?? ''} subtitle={vendo ? nomeDoDono(donoDoAcesso(vendo)) : ''} size="lg" onClose={fecharVer}>
	{#if vendo}
		{@const link = urlAbsoluta(vendo.url)}
		{@const situacao = `${rotuloSituacao(vendo.situacao)}${vendo.restrito ? ' · só a direção vê' : ''}${repetidas.has(vendo.id) ? ' · senha repetida' : ''}`}
		<dl class="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
			{@render campo(vendo.tipo === 'financeiro' ? 'Tipo' : 'Categoria', vendo.categoria)}
			{@render campo('Situação', situacao)}
			{#if vendo.tipo === 'financeiro'}
				{@render campo('Titular', vendo.titular, { copiar: true })}
				{@render campo('Login do app ou site', vendo.login, { copiar: true })}
			{:else}
				{@render campo('Login', vendo.login, { copiar: true })}
				<div>
					<dt class="text-xs font-semibold uppercase tracking-wide text-grey">Senha</dt>
					<dd class="flex items-start gap-1 text-navy-900">
						<span class="min-w-0 flex-1 font-mono wrap-break-word">
							{#if !vendo.senha}—{:else if senhaVisivel}{vendo.senha}{:else}••••••••{/if}
						</span>
						{#if vendo.senha}
							<button
								type="button"
								class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
								aria-label={senhaVisivel ? 'Ocultar senha' : 'Mostrar senha'}
								title={senhaVisivel ? 'Ocultar' : 'Mostrar'}
								onclick={() => (senhaVisivel = !senhaVisivel)}
							>
								{#if senhaVisivel}<EyeOff size={13} />{:else}<Eye size={13} />{/if}
							</button>
							<button
								type="button"
								class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey/70 transition-colors hover:bg-bg hover:text-navy pointer-coarse:size-11"
								aria-label="Copiar senha"
								title="Copiar"
								onclick={() => copiar(vendo?.senha, 'Senha')}
							>
								<Copy size={13} />
							</button>
						{/if}
					</dd>
				</div>
				{@render campo('Entra por outra conta', vendo.entra_por)}
				{@render campo('Verificação em 2 etapas', vendo.dois_fatores)}
				{@render campo('Recuperação', vendo.recuperacao, { copiar: true })}
			{/if}
			<div class="sm:col-span-2">
				<dt class="text-xs font-semibold uppercase tracking-wide text-grey">Endereço</dt>
				<dd class="wrap-break-word text-navy-900">
					{#if link}<a href={link} target="_blank" rel="noopener" class="text-brand underline">{urlCurta(vendo.url)}</a>{:else}—{/if}
				</dd>
			</div>
		</dl>

		{#if vendo.tipo === 'financeiro'}
			<div class="mt-4 rounded-[var(--radius)] border border-grey-200 p-3">
				<p class="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#067647]">
					<ShieldCheck size={14} aria-hidden="true" /> Dados guardados criptografados
				</p>
				{#if abrindoSegredos}
					<p class="text-sm text-grey" aria-live="polite">Abrindo os dados…</p>
				{:else if erroSegredos}
					<p role="alert" class="text-sm text-brand-danger">{erroSegredos}</p>
				{:else if segredos}
					{@const preenchidos = VAULT_CAMPOS_SEGREDO.filter((c) => segredos?.[c.id])}
					{#if preenchidos.length}
						<dl class="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
							{#each preenchidos as c (c.id)}
								{@render campo(c.label, segredos[c.id], { mono: true, copiar: true, largo: c.longo })}
							{/each}
						</dl>
					{:else}
						<p class="text-sm text-grey">Nenhum dado sigiloso guardado neste registro.</p>
					{/if}
				{/if}
			</div>
		{/if}

		{#if vendo.observacoes}
			<div class="mt-4 text-sm">
				<p class="text-xs font-semibold uppercase tracking-wide text-grey">Observações</p>
				<div class="mt-1 text-navy-900">
					{#if ehHtml(vendo.observacoes)}
						<!-- Passa pelo sanitizador na saída também: o que está no banco pode ser anterior à higienização na gravação. -->
						<div class="vault-nota">{@html sanitizarHtml(vendo.observacoes)}</div>
					{:else}
						<p class="whitespace-pre-wrap wrap-break-word">{vendo.observacoes}</p>
					{/if}
				</div>
			</div>
		{/if}
		{#if vendo.updated_at}
			<p class="mt-4 text-xs text-grey">Atualizado em {dataCurta(vendo.updated_at)}</p>
		{/if}
	{/if}
	{#snippet rodape()}
		{#if podeMexer && vendo}
			{@const alvo = vendo}
			<Button variant="secondary" loading={abrindoSegredos} onclick={() => editar(alvo)}>Editar</Button>
		{/if}
		<Button onclick={fecharVer}>Fechar</Button>
	{/snippet}
</Modal>

<Modal open={criandoEm !== null} title="Novo acesso" size="lg" onClose={() => (criandoEm = null)}>
	{#if criandoEm !== null}
		<!-- Banco e cartão de cliente são sempre "só a direção": o tipo só aparece para quem é da direção. -->
		{#if cofre.direcao}
			<Tabs
				class="mb-4"
				items={[
					{ value: 'acesso', label: 'Login e senha' },
					{ value: 'financeiro', label: 'Banco, cartão ou carteira' }
				]}
				bind:value={tipoNovo}
			/>
		{/if}
		{#if cofre.direcao && tipoNovo === 'financeiro'}
			<FinanceiroForm
				action="?/criar"
				submitLabel="Adicionar"
				donos={cofre.donos}
				donoInicial={criandoEm || null}
				error={erroDoForm}
				onCancel={() => (criandoEm = null)}
				onDone={aposSalvar}
			/>
		{:else}
			<AcessoForm
				action="?/criar"
				submitLabel="Adicionar"
				donos={cofre.donos}
				donoInicial={criandoEm || null}
				podeRestringir={cofre.direcao}
				error={erroDoForm}
				onCancel={() => (criandoEm = null)}
				onDone={aposSalvar}
			/>
		{/if}
	{/if}
</Modal>

<Modal open={!!editando} title={editando?.tipo === 'financeiro' ? 'Editar banco, cartão ou carteira' : 'Editar acesso'} size="lg" onClose={fecharEdicao}>
	{#if editando}
		{#if editando.tipo === 'financeiro'}
			<FinanceiroForm
				action="?/atualizar"
				submitLabel="Salvar alterações"
				donos={cofre.donos}
				item={editando}
				segredos={segredos ?? {}}
				error={erroDoForm}
				onCancel={fecharEdicao}
				onDone={aposSalvar}
			/>
		{:else}
			<AcessoForm
				action="?/atualizar"
				submitLabel="Salvar alterações"
				donos={cofre.donos}
				item={editando}
				podeRestringir={cofre.direcao}
				error={erroDoForm}
				onCancel={fecharEdicao}
				onDone={aposSalvar}
			/>
		{/if}
	{/if}
</Modal>

<Modal open={!!excluindo} title="Excluir acesso" onClose={() => (excluindo = null)}>
	{#if excluindo}
		<p class="wrap-break-word text-sm text-slate">
			Excluir <strong class="text-navy">{excluindo.titulo}</strong> de
			<strong class="text-navy">{nomeDoDono(donoDoAcesso(excluindo)) || 'este dono'}</strong>? A senha guardada some junto e
			não dá para desfazer. Para tirar da lista sem perder, mude a situação para Arquivado.
		</p>
		{#if erroDoForm}
			<p role="alert" class="mt-3 text-sm text-brand-danger">{erroDoForm}</p>
		{/if}
		<form
			id="vault-excluir"
			method="POST"
			action="?/excluir"
			use:enhance={() => {
				apagando = true;
				return async ({ result, update }) => {
					apagando = false;
					if (result.type === 'success') {
						excluindo = null;
						toast.success('Acesso excluído');
						await invalidate('vault:dados');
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
		<Button type="submit" form="vault-excluir" variant="danger" loading={apagando}>Sim, excluir</Button>
	{/snippet}
</Modal>

<style>
	/* Espelha o que o editor de observações mostra enquanto se escreve. */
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
