<script lang="ts" module>
	export type Crumb = { label: string; href?: string };
</script>

<script lang="ts">
	let { items }: { items: Crumb[] } = $props();
</script>

<nav aria-label="breadcrumb" class="mb-4">
	<ol class="flex flex-wrap items-center gap-1.5 text-sm text-grey">
		{#each items as item, i (i)}
			<li class="flex items-center gap-1.5">
				{#if item.href && i < items.length - 1}
					<!-- No toque o link é o caminho de volta: 44px de alvo, com margem negativa
					     para a trilha não mudar de altura. -->
					<a
						class="text-brand hover:underline pointer-coarse:-my-3 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"
						href={item.href}>{item.label}</a
					>
				{:else}
					<span aria-current="page" class="text-navy font-medium">{item.label}</span>
				{/if}
				{#if i < items.length - 1}<span class="text-grey-200">›</span>{/if}
			</li>
		{/each}
	</ol>
</nav>
