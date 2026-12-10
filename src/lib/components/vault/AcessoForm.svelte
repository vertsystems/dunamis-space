<script lang="ts">
	// Formulário de um acesso na ferramenta Vault (criar e editar, em modal).
	// É o VaultForm da área do cliente com duas coisas a mais: a escolha do dono
	// (cliente, projeto ou pessoa) e os campos da migration 0116 (entra por,
	// verificação em 2 etapas, recuperação, situação e "só a direção").
	import { untrack } from 'svelte';
	import { Input, Select, Checkbox, FormShell, RichText } from '$lib/components/ui';
	import { Eye, EyeOff } from '@lucide/svelte';
	import {
		VAULT_CATEGORIAS,
		VAULT_ESCOPOS,
		VAULT_SITUACOES,
		chaveDono,
		donoDoAcesso,
		type VaultAcesso,
		type VaultDono,
		type VaultEscopo
	} from '$lib/vault';

	let {
		item = null,
		donos,
		donoInicial = null,
		podeRestringir = false,
		error = null,
		submitLabel = 'Salvar',
		action = '',
		onCancel,
		onDone
	}: {
		item?: VaultAcesso | null;
		donos: VaultDono[];
		/** Chave do dono (`chaveDono`) já escolhido na tela, para o acesso novo nascer nele. */
		donoInicial?: string | null;
		/** Direção: pode marcar um acesso de cliente como "só a direção". */
		podeRestringir?: boolean;
		error?: string | null;
		submitLabel?: string;
		action?: string;
		onCancel?: () => void;
		onDone?: () => void;
	} = $props();

	const v = (k: keyof VaultAcesso) => (item?.[k] as string | null) ?? '';

	// Dono: o do acesso que está sendo editado, senão o que a tela já tinha escolhido.
	const chaveInicial = untrack(() => (item ? donoDoAcesso(item) : donoInicial));
	const donoDeInicio = untrack(() => donos.find((d) => chaveDono(d.escopo, d.id) === chaveInicial) ?? null);

	// Só aparecem os escopos que têm dono para escolher (quem não é da direção só tem clientes).
	const escopos = $derived(VAULT_ESCOPOS.filter((e) => donos.some((d) => d.escopo === e.id)));
	let escopo = $state<VaultEscopo>(untrack(() => donoDeInicio?.escopo ?? donos[0]?.escopo ?? 'cliente'));
	let donoId = $state(untrack(() => donoDeInicio?.id ?? ''));
	const donosDoEscopo = $derived(donos.filter((d) => d.escopo === escopo));
	const rotuloDono = $derived(VAULT_ESCOPOS.find((e) => e.id === escopo)?.label ?? 'Dono');

	function trocarEscopo() {
		// O dono escolhido era de outro tipo: não vale mais.
		if (!donosDoEscopo.some((d) => d.id === donoId)) donoId = '';
	}

	const categoriaAtual = $derived(v('categoria'));
	const categorias = $derived(
		categoriaAtual && !VAULT_CATEGORIAS.includes(categoriaAtual)
			? [categoriaAtual, ...VAULT_CATEGORIAS]
			: VAULT_CATEGORIAS
	);

	let vendo = $state(false);
	let restrito = $state(untrack(() => item?.restrito ?? false));
	// O editor é contenteditable: o HTML viaja num campo escondido.
	let observacoes = $state(untrack(() => item?.observacoes ?? ''));
</script>

<FormShell {action} {error} {submitLabel} {onCancel} {onDone} footerClass="mt-5">
	{#if item?.id}
		<input type="hidden" name="id" value={item.id} />
	{/if}

	<div class="grid grid-cols-1 gap-4 md:grid-cols-12">
		<!-- De quem é: primeiro o tipo, depois o dono daquele tipo. -->
		<Select
			label="De quem é *"
			name="escopo"
			bind:value={escopo}
			onchange={trocarEscopo}
			wrapperClass="md:col-span-4"
		>
			{#each escopos as e (e.id)}<option value={e.id}>{e.label}</option>{/each}
		</Select>
		<Select label="{rotuloDono} *" name="dono_id" required bind:value={donoId} wrapperClass="md:col-span-8">
			<option value="">— escolha —</option>
			{#each donosDoEscopo as d (d.id)}
				<option value={d.id}>{d.nome}{d.detalhe ? ` (${d.detalhe})` : ''}</option>
			{/each}
		</Select>

		<Input
			label="Nome do acesso *"
			name="titulo"
			required
			placeholder="Instagram, Hostinger, Gmail…"
			value={v('titulo')}
			wrapperClass="md:col-span-7"
		/>
		<Select label="Categoria" name="categoria" value={categoriaAtual} wrapperClass="md:col-span-5">
			<option value="">— sem categoria —</option>
			{#each categorias as c (c)}<option value={c}>{c}</option>{/each}
		</Select>

		<Input
			label="Endereço (URL)"
			name="url"
			inputmode="url"
			autocapitalize="none"
			autocorrect="off"
			placeholder="hpanel.hostinger.com"
			value={v('url')}
			wrapperClass="md:col-span-12"
		/>

		<Input
			label="Login / usuário"
			name="login"
			autocapitalize="none"
			autocorrect="off"
			spellcheck="false"
			value={v('login')}
			wrapperClass="md:col-span-6"
		/>

		<!-- Senha com olho: digitar às cegas é o jeito mais fácil de guardar a senha errada. -->
		<div class="md:col-span-6">
			<label for="acesso-senha" class="mb-1.5 block text-sm font-medium text-navy">Senha</label>
			<div class="relative">
				<input
					id="acesso-senha"
					name="senha"
					type={vendo ? 'text' : 'password'}
					autocomplete="off"
					autocapitalize="none"
					autocorrect="off"
					spellcheck="false"
					value={v('senha')}
					class="h-10 w-full rounded-[var(--radius)] border border-grey-200 bg-surface px-3.5 pr-10 font-mono text-sm text-navy-900 shadow-xs transition-colors placeholder:text-grey/90 hover:border-grey focus-visible:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 pointer-coarse:h-11 pointer-coarse:pr-12"
				/>
				<button
					type="button"
					class="absolute right-1 top-1 grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey transition-colors hover:bg-bg hover:text-navy pointer-coarse:right-0 pointer-coarse:top-0 pointer-coarse:size-11"
					aria-label={vendo ? 'Ocultar senha' : 'Mostrar senha'}
					onclick={() => (vendo = !vendo)}
				>
					{#if vendo}<EyeOff size={16} />{:else}<Eye size={16} />{/if}
				</button>
			</div>
		</div>

		<Input
			label="Entra por outra conta"
			name="entra_por"
			placeholder="Google: fulano@gmail.com (quando não tem senha própria)"
			autocapitalize="none"
			autocorrect="off"
			value={v('entra_por')}
			wrapperClass="md:col-span-12"
		/>

		<Input
			label="Verificação em 2 etapas"
			name="dois_fatores"
			placeholder="SMS no celular do Bruno, app autenticador…"
			value={v('dois_fatores')}
			wrapperClass="md:col-span-6"
		/>
		<Input
			label="Recuperação"
			name="recuperacao"
			placeholder="E-mail ou telefone de recuperação"
			autocapitalize="none"
			autocorrect="off"
			value={v('recuperacao')}
			wrapperClass="md:col-span-6"
		/>

		<Select label="Situação" name="situacao" value={item?.situacao ?? 'ativo'} wrapperClass="md:col-span-5">
			{#each VAULT_SITUACOES as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
		</Select>
		{#if podeRestringir && escopo === 'cliente'}
			<div class="flex items-end md:col-span-7">
				<Checkbox
					name="restrito"
					label="Só a direção vê (banco, certificado, conta sensível)"
					bind:checked={restrito}
				/>
			</div>
		{/if}

		<div class="md:col-span-12">
			<span class="mb-1.5 block text-sm font-medium text-navy">Observações</span>
			<RichText
				value={item?.observacoes ?? ''}
				placeholder="Para que serve, qual perfil usar, links de painel…"
				minHeight={140}
				alturaColapsada={320}
				onSave={(html) => (observacoes = html)}
			/>
			<input type="hidden" name="observacoes" value={observacoes} />
		</div>
	</div>
</FormShell>
