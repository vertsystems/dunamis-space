<script lang="ts">
	import ConteudoForm from '$lib/components/ConteudoForm.svelte';
	import { Card, Breadcrumb } from '$lib/components/ui';
	let { data, form } = $props();
</script>

<Breadcrumb items={[{ label: 'Calendário Editorial', href: '/calendario' }, { label: 'Novo' }]} />

<!-- max-w-5xl: no computador largo o formulário não estica a 1200px+. -->
<Card class="max-w-5xl">
	<h1 class="text-sm font-semibold text-navy mb-4">Novo conteúdo</h1>
	<ConteudoForm
		conteudo={form?.values ?? null}
		clientes={data.clientes}
		colaboradores={data.colaboradores}
		campanhas={data.campanhas ?? []}
		error={form?.error ?? null}
		submitLabel="Criar conteúdo"
	/>
</Card>
