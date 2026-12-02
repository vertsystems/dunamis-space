<script lang="ts">
	import { pagsup } from '$lib/pagsup/store.svelte';
	import { Dropdown, Button, Modal } from '$lib/components/ui';
	import type { DropdownItem } from '$lib/components/ui';
	import { Building2, ChevronDown } from '@lucide/svelte';

	let showNew = $state(false);
	let novoNome = $state('');
	let saving = $state(false);

	function openNew() {
		novoNome = '';
		showNew = true;
	}

	async function salvar() {
		if (!novoNome.trim() || saving) return;
		saving = true;
		const c = await pagsup.addClient(novoNome);
		saving = false;
		if (c) showNew = false;
	}

	// Lista de clientes + ação de adicionar um novo no fim do menu.
	const items: DropdownItem[] = $derived([
		...pagsup.clients.map((c) => ({
			label: c.name,
			icon: c.id === pagsup.selectedClientId ? 'check' : undefined,
			onSelect: () => pagsup.selectClient(c.id)
		})),
		{ label: 'Novo cliente…', icon: 'plus', onSelect: openNew }
	]);
</script>

<!-- O nome fica no botão, não só dentro do menu: o ícone sozinho não dizia de
     quem eram os números da tela, e a única pista era o "check" escondido na
     lista. Com quatro clientes na base, ler errado é fácil demais.

     Altura 9 e cantos redondos para ficar na mesma régua das abas ao lado (as
     pílulas dão 32px + 2px do padding da nav = 36px); o fundo azul claro separa
     "qual cliente" de "qual tela", que são decisões diferentes. -->
<!-- No celular a lista tem a largura do gatilho (que ocupa a linha): estreita e encostada à
     direita, ela ficava desalinhada e por cima do "Novo Prestador". -->
<Dropdown
	{items}
	align="end"
	contentClass="max-md:w-[var(--bits-dropdown-menu-anchor-width)]"
	triggerClass="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-brand/10 pl-3 pr-2.5 text-brand transition-colors hover:bg-brand/[0.18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 pointer-coarse:h-11 max-md:w-full"
>
	{#snippet trigger()}
		<!-- No celular o botão ocupa a linha (abaixo das abas) e o nome cabe inteiro. -->
		<Building2 size={18} class="shrink-0" />
		<span class="max-w-[10rem] truncate text-left text-sm font-semibold max-md:max-w-none max-md:flex-1">
			{pagsup.selectedClientName || 'Escolher cliente'}
		</span>
		<ChevronDown size={15} class="shrink-0 text-brand/60" />
		<span class="sr-only">— trocar cliente</span>
	{/snippet}
</Dropdown>

<!-- Era um overlay feito à mão (sem folha no celular, sem trava do fundo, sem
     Esc): agora é o Modal do sistema, com os botões no rodapé. -->
<Modal open={showNew} title="Novo cliente" size="sm" onClose={() => (showNew = false)}>
	<p class="mb-4 text-sm text-grey">Adicione um cliente para organizar os pagamentos dele.</p>
	<!-- svelte-ignore a11y_autofocus -->
	<input
		autofocus
		bind:value={novoNome}
		onkeydown={(e) => e.key === 'Enter' && salvar()}
		placeholder="Nome do cliente"
		aria-label="Nome do cliente"
		autocomplete="organization"
		class="h-10 w-full rounded-[var(--radius)] border border-grey-200 bg-surface px-3.5 text-sm text-navy-900 shadow-xs placeholder:text-grey/80 transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25 pointer-coarse:h-11"
	/>
	{#snippet rodape()}
		<Button variant="ghost" onclick={() => (showNew = false)}>Cancelar</Button>
		<Button onclick={salvar} loading={saving} disabled={!novoNome.trim()}>Adicionar</Button>
	{/snippet}
</Modal>
