<script lang="ts">
	// Navegação entre as telas do Organyze no mesmo estilo do Pag's Up: pílulas no
	// topo da própria tela, no lugar do submenu que abria na sidebar. São rotas de
	// verdade (não estado local como lá), então os itens são links.
	import { page } from '$app/state';
	import { ListChecks, Target, Trash2 } from '@lucide/svelte';

	const NAV = [
		{ href: '/dtools/organyze', label: 'Tarefas', icon: ListChecks },
		{ href: '/dtools/organyze/metas', label: 'Metas do Mês', icon: Target },
		{ href: '/dtools/organyze/lixeira', label: 'Lixeira', icon: Trash2 }
	];
</script>

<!-- No celular a faixa ocupa a linha inteira e as três abas dividem a largura,
     com o nome à vista (só os ícones não diziam onde se estava). Se um dia não
     couber, a faixa rola de lado dentro de si, sem empurrar a página. -->
<nav
	class="flex max-w-full overflow-x-auto rounded-full bg-bg p-0.5 [scrollbar-width:none] md:inline-flex [&::-webkit-scrollbar]:hidden"
	aria-label="Telas do Organyze"
>
	{#each NAV as item (item.href)}
		{@const Ico = item.icon}
		{@const ativo = page.url.pathname === item.href}
		<a
			href={item.href}
			aria-current={ativo ? 'page' : undefined}
			class="inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium no-underline transition-colors max-md:flex-1 max-md:px-2.5 pointer-coarse:min-h-10 {ativo
				? 'bg-surface text-navy shadow-sm'
				: 'text-grey hover:text-navy'}"
		>
			<Ico size={15} class="shrink-0" />
			<span>{item.label}</span>
		</a>
	{/each}
</nav>
