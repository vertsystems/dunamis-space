<script lang="ts">
	// Formulário de banco, cartão, app de pagamento ou carteira de cripto no Vault.
	// Os campos `segredo_*` são criptografados no servidor antes de ir ao banco
	// (migration 0117). Na edição, eles chegam já abertos pela ação `revelar`:
	// salvar regrava o conjunto inteiro, então o formulário precisa de todos.
	import { untrack } from 'svelte';
	import { Input, Select, Textarea, FormShell, RichText } from '$lib/components/ui';
	import { ShieldCheck } from '@lucide/svelte';
	import EscolhaDono from './EscolhaDono.svelte';
	import {
		VAULT_TIPOS_FINANCEIRO,
		VAULT_SITUACOES,
		donoDoAcesso,
		type VaultAcesso,
		type VaultDono,
		type VaultSegredos
	} from '$lib/vault';

	let {
		item = null,
		segredos = {},
		donos,
		donoInicial = null,
		error = null,
		submitLabel = 'Salvar',
		action = '',
		onCancel,
		onDone
	}: {
		item?: VaultAcesso | null;
		/** Sigilo já aberto do registro em edição. */
		segredos?: VaultSegredos;
		donos: VaultDono[];
		donoInicial?: string | null;
		error?: string | null;
		submitLabel?: string;
		action?: string;
		onCancel?: () => void;
		onDone?: () => void;
	} = $props();

	const v = (k: keyof VaultAcesso) => (item?.[k] as string | null) ?? '';
	const s = (k: keyof VaultSegredos) => untrack(() => segredos[k] ?? '');
	const chaveInicial = untrack(() => (item ? donoDoAcesso(item) : donoInicial));

	const tipoAtual = $derived(v('categoria'));
	const tipos = $derived(
		tipoAtual && !VAULT_TIPOS_FINANCEIRO.includes(tipoAtual) ? [tipoAtual, ...VAULT_TIPOS_FINANCEIRO] : VAULT_TIPOS_FINANCEIRO
	);

	let observacoes = $state(untrack(() => item?.observacoes ?? ''));

	// Sigilo em letra de máquina e sem corretor: 0 e O, 1 e l não podem se confundir.
	// `style` e não `class`: nos campos do sistema, uma classe passada por fora troca a do campo inteiro.
	const MONO = 'font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
	const sigilo = { autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: false } as const;
</script>

<FormShell {action} {error} {submitLabel} {onCancel} {onDone} footerClass="mt-5">
	{#if item?.id}
		<input type="hidden" name="id" value={item.id} />
	{/if}
	<input type="hidden" name="tipo" value="financeiro" />

	<p class="mb-4 inline-flex items-center gap-1.5 rounded-full bg-brand-green/12 px-2.5 py-1 text-xs font-medium text-[#067647]">
		<ShieldCheck size={14} aria-hidden="true" />
		Agência, conta, cartão, senhas, Pix e carteira são guardados criptografados
	</p>

	<div class="grid grid-cols-1 gap-4 md:grid-cols-12">
		<EscolhaDono {donos} {chaveInicial} />

		<Input
			label="Instituição *"
			name="titulo"
			required
			placeholder="Itaú, Nubank, Mercado Pago, Trust Wallet…"
			value={v('titulo')}
			wrapperClass="md:col-span-7"
		/>
		<Select label="Tipo" name="categoria" value={tipoAtual} wrapperClass="md:col-span-5">
			<option value="">— escolha —</option>
			{#each tipos as t (t)}<option value={t}>{t}</option>{/each}
		</Select>

		<Input label="Titular" name="titular" placeholder="Em nome de quem está" value={v('titular')} wrapperClass="md:col-span-7" />
		<Select label="Situação" name="situacao" value={item?.situacao ?? 'ativo'} wrapperClass="md:col-span-5">
			{#each VAULT_SITUACOES as st (st.id)}<option value={st.id}>{st.label}</option>{/each}
		</Select>

		<Input label="Agência" name="segredo_agencia" value={s('agencia')} style={MONO} {...sigilo} wrapperClass="md:col-span-3" />
		<Input label="Conta" name="segredo_conta" value={s('conta')} style={MONO} {...sigilo} wrapperClass="md:col-span-5" />
		<Input label="Pix" name="segredo_pix" value={s('pix')} {...sigilo} wrapperClass="md:col-span-4" />

		<Input label="Número do cartão" name="segredo_cartao" inputmode="numeric" value={s('cartao')} style={MONO} {...sigilo} wrapperClass="md:col-span-6" />
		<Input label="Validade" name="segredo_validade" placeholder="MM/AA" value={s('validade')} style={MONO} {...sigilo} wrapperClass="md:col-span-3" />
		<Input label="Código" name="segredo_codigo" inputmode="numeric" value={s('codigo')} style={MONO} {...sigilo} wrapperClass="md:col-span-3" />

		<Input label="Login do app ou site" name="login" value={v('login')} {...sigilo} wrapperClass="md:col-span-4" />
		<Input label="Senha do app" name="segredo_senha_app" value={s('senha_app')} style={MONO} {...sigilo} wrapperClass="md:col-span-4" />
		<Input label="Senha da conta" name="segredo_senha_conta" value={s('senha_conta')} style={MONO} {...sigilo} wrapperClass="md:col-span-4" />

		<Textarea
			label="Outras senhas"
			name="segredo_outras_senhas"
			rows={2}
			placeholder="Senha do cartão, senha de 4 dígitos, token…"
			value={s('outras_senhas')}
			{...sigilo}
			wrapperClass="md:col-span-12"
		/>
		<Textarea
			label="Carteira (endereço ou frase de recuperação)"
			name="segredo_carteira"
			rows={2}
			value={s('carteira')}
			style={MONO}
			{...sigilo}
			wrapperClass="md:col-span-12"
		/>

		<Input
			label="Endereço (URL)"
			name="url"
			inputmode="url"
			autocapitalize="none"
			autocorrect="off"
			value={v('url')}
			wrapperClass="md:col-span-12"
		/>

		<div class="md:col-span-12">
			<span class="mb-1.5 block text-sm font-medium text-navy">Observações</span>
			<RichText
				value={item?.observacoes ?? ''}
				placeholder="Gerente, limite, para que a conta serve… (isto não é criptografado)"
				minHeight={110}
				alturaColapsada={280}
				onSave={(html) => (observacoes = html)}
			/>
			<input type="hidden" name="observacoes" value={observacoes} />
		</div>
	</div>
</FormShell>
