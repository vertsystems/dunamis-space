<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { CONTRATO_STATUS } from '$lib/contratos';
	import { VALOR_MASCARA } from '$lib/valores';
	import { Input, Select, Checkbox, FormShell } from '$lib/components/ui';

	let {
		contrato = null,
		clientes = [],
		planos = [],
		error = null,
		submitLabel = 'Salvar',
		action = '',
		onCancel,
		onDone
	}: {
		contrato?: Record<string, any> | null;
		clientes?: { id: string; nome: string }[];
		planos?: { id: string; nome: string; valor_mensal: number }[];
		error?: string | null;
		submitLabel?: string;
		action?: string;
		/** Modo modal: chamado ao cancelar (em vez de navegar). */
		onCancel?: () => void;
		/** Modo modal: chamado ao salvar com sucesso (em vez de navegar/recarregar). */
		onDone?: () => void;
	} = $props();

	let planoId = $state(untrack(() => contrato?.plano_id ?? ''));
	let valor = $state(untrack(() => contrato?.valor_mensal ?? ''));
	// Vem do +layout.server.ts (módulo de permissão 'valores').
	const podeValores = $derived(page.data.podeValores !== false);

	function onPlanoChange() {
		// Sem permissão o valor do plano nem chega ao navegador (vem null), então
		// não há o que sugerir — o campo fica mascarado e o banco decide.
		if (!podeValores) return;
		const p = planos.find((x) => x.id === planoId);
		if (p && (valor === '' || Number(valor) === 0)) valor = String(p.valor_mensal);
	}
</script>

<FormShell {action} {error} {submitLabel} {onCancel} {onDone} cancelHref="/contratos">
	<div class="grid grid-cols-1 md:grid-cols-12 gap-4">
		<Select label="Cliente *" name="cliente_id" required value={contrato?.cliente_id ?? ''} wrapperClass="md:col-span-6">
			<option value="" disabled>Selecione um cliente</option>
			{#each clientes as c (c.id)}
				<option value={c.id}>{c.nome}</option>
			{/each}
		</Select>
		<Select label="Plano" name="plano_id" bind:value={planoId} onchange={onPlanoChange} wrapperClass="md:col-span-6">
			<option value="">— sem plano —</option>
			{#each planos as p (p.id)}
				<option value={p.id}>{p.nome}</option>
			{/each}
		</Select>

		{#if podeValores}
			<!-- inputmode: no celular abre o teclado numérico com a vírgula decimal. -->
			<Input
				label="Valor mensal (R$)"
				type="number"
				step="0.01"
				inputmode="decimal"
				name="valor_mensal"
				bind:value={valor}
				wrapperClass="md:col-span-4"
			/>
		{:else}
			<!-- Sem `name`: não entra no FormData; a action também ignora o campo. -->
			<Input
				label="Valor mensal (R$)"
				value={VALOR_MASCARA}
				disabled
				readonly
				title="Só CEO e Administrador veem os valores"
				wrapperClass="md:col-span-4"
			/>
		{/if}
		<Input label="Início" type="date" name="data_inicio" value={contrato?.data_inicio ?? ''} wrapperClass="md:col-span-4" />
		<Input label="Fim" type="date" name="data_fim" value={contrato?.data_fim ?? ''} wrapperClass="md:col-span-4" />

		<Select label="Status" name="status" value={contrato?.status ?? 'ativo'} wrapperClass="md:col-span-4">
			{#each CONTRATO_STATUS as s (s.value)}
				<option value={s.value}>{s.label}</option>
			{/each}
		</Select>
		<!-- md:h-10, a altura do Select (no toque o min-h-11 do Checkbox leva aos
		     mesmos 44px dele): a caixinha fica na linha do meio do Status ao lado, e
		     não colada no pé dele. -->
		<div class="md:col-span-8 flex items-end">
			<Checkbox
				label="Renovação automática"
				name="renovacao_automatica"
				checked={!!contrato?.renovacao_automatica}
				wrapperClass="md:h-10"
			/>
		</div>
	</div>
</FormShell>
