<script lang="ts">
	import { enhance } from '$app/forms';
	import ContratoForm from '$lib/components/ContratoForm.svelte';
	import { Card, Button, Breadcrumb } from '$lib/components/ui';
	import { page } from '$app/state';
	import { podeExcluir } from '$lib/permissoes';

	let { data, form } = $props();
	let contrato = $derived(form?.values ?? data.contrato);
	let confirmDelete = $state(false);
	const perms = $derived(page.data.permissoes);
</script>

<Breadcrumb
	items={[
		{ label: 'Contratos', href: '/contratos' },
		{ label: data.contrato.cliente?.nome ?? 'Contrato' }
	]}
/>

{#if form?.saved}
	<div class="mb-4 rounded-[var(--radius)] bg-brand-green/10 px-4 py-3 text-sm text-brand-green">Contrato salvo com sucesso.</div>
{/if}

<!-- max-w-5xl: no computador largo o formulário não estica a 1200px+. -->
<Card class="max-w-5xl">
	<h1 class="text-sm font-semibold text-navy mb-4 break-words">Contrato — {data.contrato.cliente?.nome ?? ''}</h1>
	<ContratoForm
		{contrato}
		clientes={data.clientes}
		planos={data.planos}
		error={form?.error ?? null}
		submitLabel="Salvar alterações"
		action="?/update"
	/>
</Card>

{#if podeExcluir(perms, 'contratos')}
	<Card class="mt-6 max-w-5xl">
		<h2 class="text-sm font-semibold text-brand-danger mb-3">Zona de perigo</h2>
		{#if confirmDelete}
			<form method="POST" action="?/delete" use:enhance>
				<p class="mb-3 text-sm text-slate">Excluir este contrato?</p>
				<div class="flex flex-wrap gap-2">
					<Button variant="danger" type="submit">Sim, excluir</Button>
					<Button variant="secondary" onclick={() => (confirmDelete = false)}>Cancelar</Button>
				</div>
			</form>
		{:else}
			<Button variant="danger" onclick={() => (confirmDelete = true)}>Excluir contrato</Button>
		{/if}
	</Card>
{/if}
