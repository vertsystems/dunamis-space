<script lang="ts">
	// Tabela do Pag's Up (cronograma, planilha mensal, prestadores) que rola de
	// lado dentro do próprio quadro. São tabelas de conferir coluna com coluna e
	// com edição na linha, por isso continuam tabela no celular em vez de virar
	// cartão: a 1ª coluna (o nome) fica presa à esquerda e as outras não quebram.
	// Mesmo comportamento do modo `celular="rolar"` da DataTable, que estas
	// tabelas não usam por causa da edição na própria linha.
	import type { Snippet } from 'svelte';

	let { children, class: extra = '' }: { children: Snippet; class?: string } = $props();
</script>

<!-- relative: o quadro vira o bloco de contenção dos filhos absolutos. Sem ele,
     o sr-only "Ações" da última coluna (position: absolute) escapava do corte da
     rolagem, alargava o documento para ~1180px e a página inteira rolava de lado
     no celular. -->
<div class="tabela-rolar relative overflow-x-auto">
	<table class="w-full border-collapse text-left {extra}">
		{@render children()}
	</table>
</div>

<style>
	/* Sombra na borda direita enquanto há mais tabela para a direita (o degradê
	   "local" anda com o conteúdo e cobre a sombra no fim da rolagem). */
	.tabela-rolar {
		background:
			linear-gradient(to left, var(--color-surface) 35%, transparent) right center / 2.5rem 100% no-repeat local,
			radial-gradient(farthest-side at 100% 50%, rgba(16, 24, 40, 0.16), transparent) right center / 0.9rem 100%
				no-repeat scroll;
		overscroll-behavior-x: contain;
	}

	/* 1ª coluna presa em qualquer largura: no computador estreito (1024) a tabela
	   também pode rolar, e o nome não pode sumir. Quando cabe, nada muda. */
	.tabela-rolar :global(th:first-child),
	.tabela-rolar :global(td:first-child) {
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--color-surface);
	}

	/* O hover da linha (bg-bg/50) também na célula presa, que tem fundo próprio. */
	.tabela-rolar :global(tr:hover > td:first-child) {
		background: color-mix(in srgb, var(--color-bg) 50%, var(--color-surface));
	}

	@media (max-width: 767.98px) {
		.tabela-rolar :global(th),
		.tabela-rolar :global(td) {
			white-space: nowrap;
		}

		/* No celular: largura mínima legível, só o nome quebra, e uma linha
		   separa a coluna presa do que rola por baixo dela. */
		.tabela-rolar :global(th:first-child),
		.tabela-rolar :global(td:first-child) {
			min-width: 9.5rem;
			max-width: 12rem;
			white-space: normal;
			box-shadow: 1px 0 0 var(--color-grey-200);
		}
	}
</style>
