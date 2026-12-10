<script lang="ts">
	// Fonte Inter auto-hospedada (sem depender do Google Fonts) — só os pesos usados.
	import '@fontsource/inter/400.css';
	import '@fontsource/inter/500.css';
	import '@fontsource/inter/600.css';
	import '@fontsource/inter/700.css';
	import '$lib/styles/app.scss';
	import '$lib/styles/design-system.css';
	import favicon from '$lib/assets/favicon.svg';
	import logo from '$lib/assets/dspace-logo.svg';
	import { afterNavigate, beforeNavigate, goto, invalidate } from '$app/navigation';
	import { page, updated } from '$app/state';
	import { onMount, tick } from 'svelte';
	import { fade, fly } from 'svelte/transition';
	import { cubicOut } from 'svelte/easing';
	import { travarRolagem } from '$lib/travaRolagem';
	import { DTOOLS_FERRAMENTAS } from '$lib/dtools';
	import { podeAcessarRota, podeEditar, type Permissoes } from '$lib/permissoes';
	import { temaCss } from '$lib/tema';
	import Icon from '$lib/components/Icon.svelte';
	import CargoBadge from '$lib/components/CargoBadge.svelte';
	import SosWidget from '$lib/components/SosWidget.svelte';
	import { Toaster } from '$lib/components/ui';

	let { children, data } = $props();
	let { supabase, session } = $derived(data);

	// Perfil do usuário (nome/avatar no topo + cor de tema pessoal).
	const perfil = $derived(
		data.perfil as {
			nome?: string;
			avatar_url?: string;
			cor_tema?: string;
			funcao?: string;
			funcoes?: string[];
		} | null
	);
	// Cargo principal do usuário → bandeirinha no avatar.
	const cargoUsuario = $derived(
		perfil?.funcoes?.length ? perfil.funcoes[0] : (perfil?.funcao ?? null)
	);
	// CSS que sobrescreve a primária do sistema só para este login (SSR — sem flash).
	const temaStyle = $derived(temaCss(perfil?.cor_tema));

	// Chamados SOS em aberto → badge no item "Central SOS" da sidebar.
	const sosAbertos = $derived((data.sosAbertos as number) ?? 0);
	// Posts do Plany com erro → badge no item "Plany".
	const planyComErro = $derived((data.planyComErro as number) ?? 0);

	// Versão nova publicada (version.pollInterval no vite.config.ts): a próxima
	// troca de tela vira um carregamento completo e já abre o código novo. Nada
	// some no meio do que a pessoa está fazendo; só na hora em que ela navega.
	beforeNavigate(({ willUnload, to }) => {
		if (updated.current && !willUnload && to?.url) location.href = to.url.href;
	});

	onMount(() => {
		const { data: sub } = supabase.auth.onAuthStateChange((_event, newSession) => {
			if (newSession?.expires_at !== session?.expires_at) {
				invalidate('supabase:auth');
			}
		});
		return () => sub.subscription.unsubscribe();
	});

	type Area = {
		href?: string;
		label: string;
		icon: string;
		soon?: boolean;
		subitens?: { href: string; label: string; letra?: string }[];
	};
	type Departamento = {
		id: string;
		label: string;
		icon: string; // nome do ícone (Icon.svelte)
		href?: string;
		base?: string;
		areas: Area[];
	};

	// Organyze, Pag's Up, DMetric, Plany, ARQx e Vault também moram na sidebar da Home, logo abaixo de Meu Dia:
	// são ferramentas do dia a dia de qualquer pessoa, e não um departamento à
	// parte. A fonte continua sendo DTOOLS_FERRAMENTAS — a ordem aqui é a do menu.
	const FERRAMENTAS_NA_HOME = ['/dtools/organyze', '/dtools/pagsup', '/dtools/dmetric', '/dtools/plany', '/dtools/arqx', '/dtools/vault'];
	const areasFerramentas: Area[] = FERRAMENTAS_NA_HOME.flatMap((href) => {
		const f = DTOOLS_FERRAMENTAS.find((x) => x.href === href);
		return f ? [{ href: f.href, label: f.label, icon: f.icon, subitens: f.subitens }] : [];
	});

	const departamentos: Departamento[] = [
		{
			id: 'home',
			label: 'Home',
			icon: 'home',
			href: '/',
			areas: [
				{ href: '/', label: 'Visão Geral', icon: 'home' },
				{ href: '/meu-dia', label: 'Meu Dia', icon: 'calendar' },
				...areasFerramentas,
				// Biblioteca de referências de design (cópia do filestools.vercel.app).
				{ href: '/base-refs', label: 'Base Refs', icon: 'refs' },
				{ href: '/perfil', label: 'Meu Perfil', icon: 'contact' }
			]
		},
		{
			id: 'administrativo',
			label: 'Administrativo',
			icon: 'admin',
			href: '/administrativo',
			base: '/administrativo',
			areas: [
				{ href: '/administrativo', label: 'Visão Geral', icon: 'admin' },
				{ href: '/cadastro', label: 'Clientes', icon: 'file' },
				{ href: '/projetos', label: 'Projetos', icon: 'folder' },
				{ href: '/fornecedores', label: 'Fornecedores', icon: 'building' },
				{ href: '/equipe', label: 'Equipe', icon: 'users' },
				{ href: '/administrativo/ponto', label: 'Ponto', icon: 'clock' },
				{ href: '/administrativo/permissoes', label: 'Permissões', icon: 'shield' },
				{ href: '/administrativo/saude', label: 'Saúde do sistema', icon: 'chart' },
				{ href: '/ferramentas', label: 'Ferramentas & Contas', icon: 'key' },
				{ href: '/sos', label: 'Central SOS', icon: 'lifebuoy' }
			]
		},
		{
			id: 'comercial',
			label: 'Comercial',
			icon: 'comercial',
			href: '/comercial',
			base: '/comercial',
			areas: [
				{ href: '/comercial', label: 'Dashboard', icon: 'chart' },
				{ href: '/comercial/kanban', label: 'Kanban', icon: 'funnel' },
				{ href: '/comercial/contatos', label: 'Contatos', icon: 'contact' },
				{ href: '/comercial/metas', label: 'Metas', icon: 'target' },
				{ href: '/comercial/relatorios', label: 'Relatórios', icon: 'clipboard' }
			]
		},
		{
			id: 'marketing',
			label: 'Marketing',
			icon: 'marketing',
			// /conteudo/* (abrir um post do calendário) é do Marketing: sem a base, o topo
			// marcava "Home" enquanto a trilha da tela dizia Calendário Editorial.
			base: '/conteudo',
			// Tarefas, Conteúdo e Campanhas saíram do menu: dá para trabalhar tudo
			// pelo Calendário Editorial. As ROTAS continuam existindo e funcionando —
			// só o atalho na sidebar foi removido, então links vindos do dashboard,
			// de notificações e de outras telas seguem abrindo normalmente.
			areas: [{ href: '/calendario', label: 'Calendário Editorial', icon: 'calendar' }]
		}
		// O departamento DTools saiu do topo: as ferramentas moram na Home (ver
		// areasFerramentas acima). As rotas /dtools/* continuam existindo, inclusive
		// a visão geral em /dtools — só não há mais atalho para elas no menu.
	];

	function areaAtiva(href: string | undefined): boolean {
		if (!href) return false;
		const p = page.url.pathname;
		if (href === '/') return p === '/';
		return p === href || p.startsWith(href + '/');
	}

	/**
	 * A área marcada numa lista: entre as que casam com a rota, a de endereço mais
	 * longo. Só o prefixo acendia duas ao mesmo tempo: em /comercial/kanban,
	 * "Dashboard" (/comercial) e "Kanban"; em /administrativo/ponto, "Visão Geral"
	 * e "Ponto".
	 */
	function areaDaRota(lista: Area[]): string | undefined {
		let melhor: string | undefined;
		for (const a of lista) {
			if (a.href && areaAtiva(a.href) && (!melhor || a.href.length > melhor.length)) melhor = a.href;
		}
		return melhor;
	}

	// Menu filtrado por permissão: esconde áreas sem acesso (rotas pessoais sempre
	// visíveis) e departamentos que ficaram sem nenhuma área.
	const perms = $derived((data.permissoes ?? {}) as Permissoes);
	const departamentosVisiveis = $derived(
		departamentos
			.map((d) => ({ ...d, areas: d.areas.filter((a) => !a.href || podeAcessarRota(perms, a.href)) }))
			.filter((d) => d.areas.length > 0)
	);

	// Departamento ativo a partir da rota atual.
	const deptAtivo = $derived.by(() => {
		const p = page.url.pathname;
		const byArea = departamentosVisiveis.find((dep) => dep.areas.some((a) => areaAtiva(a.href)));
		if (byArea) return byArea.id;
		const byBase = departamentosVisiveis.find(
			(dep) => dep.base && (p === dep.base || p.startsWith(dep.base + '/'))
		);
		if (byBase) return byBase.id;
		return departamentosVisiveis[0]?.id ?? 'home';
	});

	const areas = $derived(departamentosVisiveis.find((d) => d.id === deptAtivo)?.areas ?? []);

	const deptHref = (d: Departamento) => d.href ?? d.areas[0]?.href ?? '/';

	// Badge de notificação por departamento (aprovações pendentes → Marketing).
	const badgeDe = (id: string) => (id === 'marketing' ? (data.aprovacoesPendentes ?? 0) : 0);

	// Iniciais do usuário para o avatar.
	const initials = $derived.by(() => {
		const email = session?.user?.email ?? '';
		const local = email.split('@')[0].replace(/[^a-zA-Z]/g, '');
		return (local.slice(0, 2) || '?').toUpperCase();
	});

	let refreshing = $state(false);
	/**
	 * Recarrega a PÁGINA, não só os dados.
	 *
	 * Antes isto era um invalidateAll(): ele refaz os `load` e traz dados novos
	 * do banco, mas o JS e o CSS que já estão na aba continuam sendo os de
	 * antes. Depois de um deploy, o botão dizia "Dados atualizados" e a tela
	 * seguia igual — que é justamente quando alguém aperta atualizar.
	 *
	 * location.reload() revalida o documento no servidor, e os arquivos do build
	 * têm hash no nome (_app/immutable/…): o HTML novo já aponta para o JS e o
	 * CSS novos, então não sobra versão velha para trás. É o Cmd+Shift+R sem
	 * precisar lembrar do atalho.
	 *
	 * Sem toast no fim de propósito: a página vai embora antes de alguém ler.
	 */
	function refresh() {
		if (refreshing) return;
		refreshing = true; // o ícone gira até a aba trocar de página
		location.reload();
	}

	// ---- Gaveta de navegação (celular e tablet, abaixo de 1024 px) ----
	// No computador a navegação é a barra de topo (departamentos) + a sidebar
	// (áreas). Abaixo de 1024 px a sidebar some para o conteúdo usar a largura
	// toda, e as duas listas passam a morar nesta gaveta, aberta pelo botão de menu.
	let menuAberto = $state(false);
	// Departamento mostrado na gaveta. Começa no da rota atual, mas trocar aqui só
	// muda a lista de áreas (não navega): a "Visão Geral" de cada departamento
	// já está na lista, então nada fica fora de alcance.
	let deptGaveta = $state('home');
	let botaoMenu = $state<HTMLButtonElement | null>(null);
	let gavetaEl = $state<HTMLElement | null>(null);
	const areasGaveta = $derived(departamentosVisiveis.find((d) => d.id === deptGaveta)?.areas ?? []);
	const nomeUsuario = $derived(perfil?.nome ?? session?.user?.email ?? '');

	async function abrirMenu() {
		deptGaveta = deptAtivo;
		menuAberto = true;
		await tick();
		gavetaEl?.querySelector<HTMLElement>('.gaveta-fechar')?.focus();
	}

	function fecharMenu(devolverFoco = true) {
		if (!menuAberto) return;
		menuAberto = false;
		if (devolverFoco) botaoMenu?.focus();
	}

	// Trocou de página (inclusive pelo voltar do navegador): a gaveta fecha.
	afterNavigate(() => fecharMenu(false));

	// Fundo parado enquanto a gaveta está aberta (mesma trava dos modais).
	$effect(() => {
		if (!menuAberto) return;
		return travarRolagem();
	});

	// Janela alargada para o tamanho de computador com a gaveta aberta: ela some
	// pelo CSS, então fecha também, senão a trava de rolagem ficaria de pé.
	$effect(() => {
		if (!menuAberto) return;
		const mq = matchMedia('(min-width: 1024px)');
		const aoMudar = () => mq.matches && fecharMenu(false);
		mq.addEventListener('change', aoMudar);
		return () => mq.removeEventListener('change', aoMudar);
	});

	function teclaGaveta(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			fecharMenu();
			return;
		}
		if (e.key !== 'Tab' || !gavetaEl) return;
		// Tab circula dentro da gaveta, como no Modal.
		const f = [...gavetaEl.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')].filter(
			(el) => el.offsetParent !== null
		);
		if (!f.length) return;
		const primeiro = f[0];
		const ultimo = f[f.length - 1];
		if (e.shiftKey && document.activeElement === primeiro) {
			e.preventDefault();
			ultimo.focus();
		} else if (!e.shiftKey && document.activeElement === ultimo) {
			e.preventDefault();
			primeiro.focus();
		}
	}

	// Rotas "nuas" (sem o app shell): login e as páginas públicas (aprovação de
	// conteúdo e o painel do financeiro do cliente).
	const isBare = $derived(
		page.url.pathname === '/login' ||
			page.url.pathname.startsWith('/redefinir-senha') ||
			page.url.pathname.startsWith('/aprovar') ||
			page.url.pathname.startsWith('/pagamentos/') ||
			// Modo TV do DMetric: a tela inteira é o painel.
			page.url.pathname === '/dtools/dmetric/tv' ||
			// Portal do cliente do DMetric: a página é do cliente, sem o app.
			page.url.pathname.startsWith('/relatorio/')
	);

	async function signOut() {
		menuAberto = false;
		await supabase.auth.signOut();
		// Navega para /login e re-roda todos os loads (limpa conteúdo protegido da tela).
		await goto('/login', { invalidateAll: true });
	}
</script>

{#snippet listaAreas(lista: Area[])}
	<nav class="nav-areas" aria-label="Áreas">
		{#each lista as a (a.label)}
			{#if a.soon || !a.href}
				<span class="area-soon" title="Em breve">
					<Icon name={a.icon} size={17} />
					<span class="area-label">{a.label}</span>
					<span class="soon-pill">em breve</span>
				</span>
			{:else}
				<a
					href={a.href}
					class:is-active={a.href === areaDaRota(lista)}
					aria-current={a.href === areaDaRota(lista) ? 'page' : undefined}
					title={a.label}
				>
					<Icon name={a.icon} size={17} />
					<span class="area-label">{a.label}</span>
					{#if a.href === '/sos' && sosAbertos > 0}
						<span class="area-badge">{sosAbertos}</span>
					{/if}
					{#if a.href === '/dtools/plany' && planyComErro > 0}
						<span class="area-badge" title="{planyComErro} {planyComErro === 1 ? 'post' : 'posts'} com erro">{planyComErro}</span>
					{/if}
				</a>
			{/if}
			{#if a.subitens?.length && a.href === areaDaRota(lista)}
				<div class="area-subs">
					{#each a.subitens as sub (sub.href)}
						<a
							href={sub.href}
							class="area-sub"
							class:is-active={page.url.pathname === sub.href}
							aria-current={page.url.pathname === sub.href ? 'page' : undefined}
							title={sub.label}
						>
							{#if sub.letra}<span class="area-sub-ico">{sub.letra}</span>{/if}
							<span class="area-label">{sub.label}</span>
						</a>
					{/each}
				</div>
			{/if}
		{/each}
	</nav>
{/snippet}

<svelte:head>
	<link rel="icon" href={favicon} />
	{#if temaStyle}
		<!-- eslint-disable-next-line svelte/no-at-html-tags — temaStyle é hex validado -->
		{@html `<style>${temaStyle}</style>`}
	{/if}
</svelte:head>

<Toaster />

{#if isBare}
	{@render children()}
{:else}
	<div class="app">
		<!-- Sem isto são ~15 tabulações até o conteúdo a cada troca de página. -->
		<a
			href="#conteudo"
			class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-[var(--radius)] focus:bg-surface focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-navy focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-brand/50"
		>
			Pular para o conteúdo
		</a>
		<header class="app-topbar">
			<div class="topbar-inner">
				<div class="topbar-inicio">
					<!-- Só aparece abaixo de 1024 px (app.scss): lá a sidebar some e a
					     navegação inteira vive na gaveta. -->
					<button
						bind:this={botaoMenu}
						type="button"
						class="menu-btn"
						onclick={abrirMenu}
						aria-label="Abrir menu"
						aria-expanded={menuAberto}
						aria-controls="menu-gaveta"
					>
						<Icon name="menu" size={22} />
					</button>
					<a class="brand" href="/">
						<img class="brand-logo" src={logo} alt="Dunamis Space" />
					</a>
				</div>

				<nav class="departments" aria-label="Departamentos">
					{#each departamentosVisiveis as d (d.id)}
						{@const badge = badgeDe(d.id)}
						<a
							href={deptHref(d)}
							class:is-active={deptAtivo === d.id}
							aria-current={deptAtivo === d.id ? 'true' : undefined}
							title={d.label}
						>
							<Icon name={d.icon} size={14} />
							<span class="dept-label">{d.label}</span>
							{#if badge}<span class="badge">{badge}</span>{/if}
						</a>
					{/each}
				</nav>

				<div class="actions">
					<button
						class="icon-btn"
						class:is-spinning={refreshing}
						onclick={refresh}
						title="Recarregar a página"
						aria-label="Recarregar a página"
					>
						<Icon name="refresh" size={14} />
					</button>
					{#if session}
						<a
							class="avatar"
							href="/perfil"
							title={perfil?.nome ?? session.user.email}
							aria-label="Meu perfil"
						>
							<span class="avatar-img">
								{#if perfil?.avatar_url}
									<img src={perfil.avatar_url} alt="" />
								{:else}
									{initials}
								{/if}
							</span>
							{#if cargoUsuario}
								<span class="avatar-cargo"><CargoBadge funcao={cargoUsuario} /></span>
							{/if}
						</a>
						<!-- No celular o Sair mora no pé da gaveta (sobra espaço no topo). -->
						<button class="icon-btn icon-btn-sair" onclick={signOut} title="Sair" aria-label="Sair">
							<Icon name="logout" size={14} />
						</button>
					{/if}
				</div>
			</div>
		</header>

		<div class="app-body">
			{#if areas.length}
				<aside class="app-sidebar">
					<div class="sidebar-title">
						{departamentosVisiveis.find((d) => d.id === deptAtivo)?.label}
					</div>
					{@render listaAreas(areas)}
				</aside>
			{/if}
			<main id="conteudo" tabindex="-1" class="app-content" class:is-full={!areas.length}>
				{@render children()}
			</main>
		</div>
	</div>

	<!-- Gaveta de navegação (abaixo de 1024 px). Mesmo conteúdo da barra de topo +
	     sidebar do computador: departamentos em cima, áreas no meio, perfil e Sair
	     no pé, com alvos de 44 px e respeitando a área segura do iPhone. -->
	{#if menuAberto}
		<div
			class="gaveta-veu"
			role="presentation"
			onclick={() => fecharMenu()}
			transition:fade={{ duration: 160 }}
		></div>
		<div
			bind:this={gavetaEl}
			id="menu-gaveta"
			class="gaveta"
			role="dialog"
			aria-modal="true"
			aria-label="Menu"
			tabindex="-1"
			onkeydown={teclaGaveta}
			transition:fly={{ x: -320, duration: 220, easing: cubicOut, opacity: 1 }}
		>
			<div class="gaveta-topo">
				<a class="brand" href="/">
					<img class="brand-logo" src={logo} alt="Dunamis Space" />
				</a>
				<button type="button" class="gaveta-fechar" onclick={() => fecharMenu()} aria-label="Fechar menu">
					<Icon name="x" size={20} />
				</button>
			</div>

			{#if departamentosVisiveis.length > 1}
				<div class="gaveta-depts" role="group" aria-label="Departamentos">
					{#each departamentosVisiveis as d (d.id)}
						{@const badge = badgeDe(d.id)}
						<button
							type="button"
							class:is-active={deptGaveta === d.id}
							aria-pressed={deptGaveta === d.id}
							onclick={() => (deptGaveta = d.id)}
						>
							<Icon name={d.icon} size={17} />
							<span class="gaveta-dept-label">{d.label}</span>
							{#if badge}<span class="badge">{badge}</span>{/if}
						</button>
					{/each}
				</div>
			{/if}

			<!-- Um toque num link fecha a gaveta mesmo quando o destino é a própria
			     página (aí o afterNavigate não dispara). -->
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div
				class="gaveta-corpo"
				onclick={(e) => (e.target as HTMLElement).closest('a') && fecharMenu(false)}
			>
				{@render listaAreas(areasGaveta)}
			</div>

			{#if session}
				<div class="gaveta-pe">
					<a class="gaveta-perfil" href="/perfil" onclick={() => fecharMenu(false)}>
						<span class="gaveta-avatar">
							{#if perfil?.avatar_url}
								<img src={perfil.avatar_url} alt="" />
							{:else}
								{initials}
							{/if}
						</span>
						<span class="gaveta-perfil-texto">
							<span class="gaveta-perfil-nome" title={nomeUsuario}>{nomeUsuario}</span>
							<span class="gaveta-perfil-sub">Meu perfil</span>
						</span>
					</a>
					<button type="button" class="gaveta-sair" onclick={signOut}>
						<Icon name="logout" size={17} />
						Sair
					</button>
				</div>
			{/if}
		</div>
	{/if}

	<!-- O insert em sos_chamados exige `sos:editar` na RLS. Sem esta guarda, quem
	     não tem o módulo via o botão flutuante e recebia "Não foi possível enviar",
	     que sugere falha temporária. Hoje o seed libera sos a todos, então nada
	     muda na prática — isto é para quando a matriz real for definida. -->
	{#if podeEditar(perms, 'sos')}
		<SosWidget
			{supabase}
			autorNome={perfil?.nome ?? null}
			autorEmail={session?.user?.email ?? null}
		/>
	{/if}
{/if}
