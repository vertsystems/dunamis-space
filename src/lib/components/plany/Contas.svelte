<script lang="ts">
	// Contas do Plany (roteiro, tela 4): por cliente, a foto, o @, o status e a validade da
	// chave. Fase 1: "Adicionar conta (simulação)" pede só o cliente e o @. O "Conectar
	// Instagram" (login oficial) fica no lugar, desligado, até a Fase 2. Nunca se pede senha.
	import { Plug, Plus, TriangleAlert, ShieldCheck } from '@lucide/svelte';
	import { plany } from '$lib/plany/estado.svelte';
	import { STATUS_CONTA, diasParaVencer } from '$lib/plany/regras';
	import type { ContaSocial } from '$lib/plany/tipos';
	import { Badge, Button, EmptyState, Input, Modal, Select } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';

	let aberto = $state(false);
	let novoCliente = $state('');
	let novoUsuario = $state('');
	let erro = $state<string | null>(null);
	let gravando = $state(false);

	const grupos = $derived(
		plany.clientes
			.map((c) => ({ cliente: c, contas: plany.contas.filter((x) => x.cliente_id === c.id) }))
			.filter((g) => g.contas.length)
	);
	const semConta = $derived(plany.clientes.filter((c) => c.ativo && !plany.contas.some((x) => x.cliente_id === c.id)));

	const alertas = $derived(
		plany.contas.flatMap((c) => {
			const dias = diasParaVencer(c.token_expira_em);
			if (c.status === 'desconectada' || c.status === 'erro')
				return [{ conta: c, texto: `@${c.usuario} perdeu a conexão. ${c.ultimo_erro ?? ''} Os posts dela não saem até reconectar.` }];
			if (c.modo === 'real' && dias !== null && dias < 10)
				return [{ conta: c, texto: `A chave de @${c.usuario} vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}. Na Fase 2 o robô renova sozinho; se falhar, reconecte.` }];
			return [];
		})
	);

	function validade(c: ContaSocial) {
		if (c.modo === 'simulada') return 'Sem chave (simulação)';
		const dias = diasParaVencer(c.token_expira_em);
		if (dias === null) return '—';
		if (dias < 0) return `Venceu há ${-dias} ${dias === -1 ? 'dia' : 'dias'}`;
		return `Vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}`;
	}

	async function adicionar() {
		const usuario = novoUsuario.trim().replace(/^@/, '');
		if (!novoCliente) return (erro = 'Escolha o cliente.');
		if (!/^[A-Za-z0-9._]{1,30}$/.test(usuario)) return (erro = 'Digite o @ da conta: letras, números, ponto e sublinhado, até 30.');
		if (plany.contas.some((c) => c.usuario.toLowerCase() === usuario.toLowerCase())) return (erro = `@${usuario} já está cadastrada.`);
		if (gravando) return;
		gravando = true;
		try {
			await plany.adicionarConta(novoCliente, usuario);
			toast.success(`@${usuario} adicionada como conta simulada.`);
			aberto = false;
			novoUsuario = '';
			erro = null;
		} catch (e) {
			erro = e instanceof Error ? e.message : 'Não deu para gravar. Tente de novo.';
		} finally {
			gravando = false;
		}
	}
</script>

<div class="space-y-4">
	<div class="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
		<div class="flex items-start gap-3">
			<span class="grid size-9 shrink-0 place-items-center rounded-full bg-brand-green/12 text-[#067647]"><ShieldCheck size={18} /></span>
			<p class="max-w-xl text-sm text-slate">
				O Plany <strong class="text-navy">nunca guarda senha de Instagram</strong>. Na Fase 2, cada conta entra pelo login oficial do
				Instagram, e o que fica guardado é a chave que ele gera, criptografada e válida por 60 dias.
			</p>
		</div>
		<!-- No celular os dois botões ocupam a linha toda, um embaixo do outro. -->
		<div class="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:flex-col max-sm:items-stretch">
			<span class="inline-flex flex-col items-end max-sm:items-stretch max-sm:text-center">
				<Button variant="secondary" disabled title="Disponível na Fase 2" class="max-sm:w-full"><Plug size={16} /> Conectar Instagram</Button>
				<span class="mt-1 text-xs font-semibold uppercase tracking-wide text-grey">Disponível na Fase 2</span>
			</span>
			{#if plany.podeEditar}
				<Button onclick={() => (aberto = true)} class="max-sm:w-full"><Plus size={16} /> Adicionar conta (simulação)</Button>
			{/if}
		</div>
	</div>

	{#if alertas.length}
		<div class="space-y-2">
			{#each alertas as a (a.conta.id)}
				<p
					class="flex items-start gap-2 rounded-[var(--radius)] px-3 py-2 text-sm {a.conta.status === 'expirando'
						? 'bg-brand-amber/12 text-[#7a5310]'
						: 'bg-brand-danger/10 text-[#b42318]'}"
				>
					<TriangleAlert size={16} class="mt-0.5 shrink-0" />{a.texto}
				</p>
			{/each}
		</div>
	{/if}

	<div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
		{#each grupos as g (g.cliente.id)}
			<div class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<p class="mb-3 text-xs font-semibold uppercase tracking-wide text-grey">{g.cliente.nome}</p>
				<ul class="space-y-3">
					{#each g.contas as c (c.id)}
						<li class="flex items-center gap-3">
							{#if c.foto_url}
								<img src={c.foto_url} alt="" class="size-10 shrink-0 rounded-full border border-grey-200 bg-white object-contain p-0.5" />
							{:else}
								<span class="grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#f9a8d4] to-[#a78bfa] text-sm font-bold text-white uppercase">{c.usuario[0]}</span>
							{/if}
							<div class="min-w-0 flex-1">
								<p class="truncate text-sm font-semibold text-navy" title="@{c.usuario}">@{c.usuario}</p>
								<p class="text-xs text-grey">{validade(c)}</p>
							</div>
							<Badge tone={STATUS_CONTA[c.status].tom}>{STATUS_CONTA[c.status].rotulo}</Badge>
						</li>
					{/each}
				</ul>
			</div>
		{/each}
	</div>

	{#if !grupos.length}
		<EmptyState
			icon="users"
			title="Nenhuma conta ainda"
			description={plany.podeEditar
				? 'Adicione a conta do Instagram de um cliente como simulada para testar o agendamento. Na Fase 2 ela passa a entrar pelo login oficial.'
				: 'Quem pode editar o Plany adiciona as contas dos clientes.'}
		/>
	{/if}

	{#if semConta.length}
		<p class="text-xs text-grey">
			{semConta.length} {semConta.length === 1 ? 'cliente ativo ainda sem conta' : 'clientes ativos ainda sem conta'}:
			{semConta.map((c) => c.nome).join(', ')}.
		</p>
	{/if}
</div>

<Modal open={aberto} title="Adicionar conta (simulação)" subtitle="Na Fase 1 a conta publica em simulação: o robô roda de verdade, mas nada sai no Instagram." onClose={() => (aberto = false)}>
	<form
		id="plany-nova-conta"
		class="space-y-4"
		onsubmit={(e) => {
			e.preventDefault();
			adicionar();
		}}
	>
		<Select label="Cliente" name="cliente" bind:value={novoCliente}>
			<option value="">Escolha…</option>
			{#each plany.clientes.filter((c) => c.ativo) as c (c.id)}
				<option value={c.id}>{c.nome}</option>
			{/each}
		</Select>
		<Input label="@ da conta" name="usuario" placeholder="@nomedaconta" bind:value={novoUsuario} erro={erro} autocomplete="off" />
		<p class="text-xs text-grey">Nada de senha: a conta só vai ser ligada de verdade pelo login oficial do Instagram, na Fase 2.</p>
	</form>
	{#snippet rodape()}
		<Button variant="ghost" onclick={() => (aberto = false)}>Cancelar</Button>
		<Button type="submit" form="plany-nova-conta" loading={gravando}>Adicionar</Button>
	{/snippet}
</Modal>
