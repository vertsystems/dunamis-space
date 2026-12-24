<script lang="ts">
	// "De quem é": primeiro o tipo de dono, depois o dono daquele tipo. Usado pelos dois
	// formulários do Vault (acesso e financeiro). Envia `escopo` e `dono_id`.
	import { untrack } from 'svelte';
	import { Input, Select } from '$lib/components/ui';
	import { DONO_NOVO, VAULT_ESCOPOS, chaveDono, type VaultDono, type VaultEscopo } from '$lib/vault';

	let {
		donos,
		chaveInicial = null,
		escopo = $bindable('cliente')
	}: {
		donos: VaultDono[];
		/** Chave (`chaveDono`) do dono que já vem escolhido. */
		chaveInicial?: string | null;
		/** Quem usa o componente pode ler o tipo escolhido (ex.: mostrar "só a direção"). */
		escopo?: VaultEscopo;
	} = $props();

	const donoDeInicio = untrack(() => donos.find((d) => chaveDono(d.escopo, d.id) === chaveInicial) ?? null);
	escopo = untrack(() => donoDeInicio?.escopo ?? donos[0]?.escopo ?? 'cliente');
	let donoId = $state(untrack(() => donoDeInicio?.id ?? ''));

	// Só aparecem os tipos que têm dono para escolher (quem não é da direção só tem clientes).
	const escopos = $derived(VAULT_ESCOPOS.filter((e) => donos.some((d) => d.escopo === e.id)));
	const donosDoEscopo = $derived(donos.filter((d) => d.escopo === escopo));
	const rotuloDono = $derived(VAULT_ESCOPOS.find((e) => e.id === escopo)?.label ?? 'Dono');

	function trocarEscopo() {
		// O dono escolhido era de outro tipo: não vale mais.
		if (donoId === DONO_NOVO || !donosDoEscopo.some((d) => d.id === donoId)) donoId = '';
	}
</script>

<Select label="De quem é *" name="escopo" bind:value={escopo} onchange={trocarEscopo} wrapperClass="md:col-span-4">
	{#each escopos as e (e.id)}<option value={e.id}>{e.label}</option>{/each}
</Select>
<Select label="{rotuloDono} *" name="dono_id" required bind:value={donoId} wrapperClass="md:col-span-8">
	<option value="">— escolha —</option>
	{#each donosDoEscopo as d (d.id)}
		<option value={d.id}>{d.nome}{d.detalhe ? ` (${d.detalhe})` : ''}</option>
	{/each}
	{#if escopo === 'projeto'}<option value={DONO_NOVO}>+ Projeto novo…</option>{/if}
</Select>
{#if escopo === 'projeto' && donoId === DONO_NOVO}
	<Input label="Nome do projeto novo *" name="projeto_novo" required maxlength={80} wrapperClass="md:col-span-12" />
{/if}
