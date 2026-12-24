<script lang="ts">
	// Porta do Vault: pede a chave de 4 números, ou deixa a direção criar/trocar.
	// Usada na ferramenta (/dtools/vault) e no cartão da área do cliente; as ações
	// moram sempre em /dtools/vault.
	import { enhance } from '$app/forms';
	import { invalidateAll } from '$app/navigation';
	import { LockKeyhole } from '@lucide/svelte';
	import { Button } from '$lib/components/ui';
	import CampoChave from './CampoChave.svelte';
	import { quando, type EstadoChave } from '$lib/vaultChave';

	let {
		estado,
		trocar = false,
		compacto = false,
		onPronto
	}: { estado: EstadoChave; trocar?: boolean; compacto?: boolean; onPronto?: () => void } = $props();

	const modo = $derived(trocar ? 'trocar' : estado.criada ? 'abrir' : 'criar');
	const travado = $derived(modo !== 'criar' && !!estado.travado_ate);

	let atual = $state('');
	let chave = $state('');
	let repetir = $state('');
	let enviando = $state(false);
	let erro = $state<string | null>(null);
	let formulario = $state<HTMLFormElement | null>(null);

	function limpar() {
		atual = '';
		chave = '';
		repetir = '';
	}
</script>

<div class={trocar ? '' : `mx-auto w-full max-w-sm text-center ${compacto ? 'py-4' : 'py-10 sm:py-16'}`}>
	{#if !trocar}
		<span class="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-brand/10 text-brand" aria-hidden="true">
			<LockKeyhole size={22} />
		</span>
		<h2 class="text-base font-semibold text-navy">
			{modo === 'criar' ? 'Crie a chave do Vault' : 'Vault trancado'}
		</h2>
		<p class="mt-1 text-sm text-slate">
			{#if modo === 'criar' && estado.direcao}
				4 números, os mesmos para toda a direção. Depois ela é pedida a cada 7 dias em cada aparelho.
			{:else if modo === 'criar'}
				A direção ainda não criou a chave.
			{:else}
				Digite a chave de 4 números. Este aparelho fica liberado por 7 dias.
			{/if}
		</p>
	{/if}

	{#if estado.falha}
		<p role="alert" class="mt-4 text-sm text-brand-danger">{estado.falha}</p>
	{:else if modo === 'abrir' || estado.direcao}
		<form
			bind:this={formulario}
			method="POST"
			action="/dtools/vault?/chave_{modo}"
			class="space-y-4 text-left {trocar ? '' : 'mt-5'}"
			use:enhance={() => {
				enviando = true;
				erro = null;
				return async ({ result }) => {
					limpar();
					if (result.type === 'success') {
						await invalidateAll();
						enviando = false;
						onPronto?.();
						return;
					}
					enviando = false;
					erro =
						result.type === 'failure'
							? ((result.data?.chaveErro as string | undefined) ?? 'Não foi possível conferir a chave.')
							: 'Sem conexão para conferir a chave. Tente de novo.';
					// Traz o horário em que a trava acaba, para desligar o campo.
					if (result.type === 'failure') await invalidateAll();
				};
			}}
		>
			{#if modo === 'trocar'}
				<CampoChave label="Chave atual" name="atual" bind:value={atual} foco erro={!!erro} />
			{/if}
			<CampoChave
				label={modo === 'abrir' ? 'Chave' : 'Nova chave'}
				name="chave"
				bind:value={chave}
				foco={modo !== 'trocar' && !compacto}
				disabled={travado}
				erro={!!erro}
				onCompleta={modo === 'abrir' ? () => !enviando && formulario?.requestSubmit() : undefined}
			/>
			{#if modo !== 'abrir'}
				<CampoChave label="Repita a nova chave" name="repetir" bind:value={repetir} erro={!!erro} />
				<p class="text-xs text-grey">Não valem sequência, número repetido nem ano.</p>
			{/if}

			{#if erro}
				<p id="chave-erro" role="alert" class="text-sm text-brand-danger">{erro}</p>
			{:else if travado && estado.travado_ate}
				<p role="alert" class="text-sm text-brand-danger">
					Muitas tentativas erradas. Tente de novo {quando(estado.travado_ate)}.
				</p>
			{/if}

			<Button type="submit" block loading={enviando} disabled={travado}>
				{modo === 'abrir' ? 'Abrir o Vault' : modo === 'criar' ? 'Criar e abrir' : 'Trocar a chave'}
			</Button>
			{#if modo === 'trocar'}
				<p class="text-xs text-grey">Os outros aparelhos vão pedir a chave nova.</p>
			{/if}
		</form>
	{/if}
</div>
