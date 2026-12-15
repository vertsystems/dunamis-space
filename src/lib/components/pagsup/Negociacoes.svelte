<script lang="ts">
	import { pagsup } from '$lib/pagsup/store.svelte';
	import { carregarExcel, erroExport } from '$lib/pagsup/exportacao';
	import type { Negotiation, ScheduledNegotiation } from '$lib/pagsup/types';
	import { formatBRL } from '$lib/clientes';
	import { Button, Card, Modal } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';
	import { hojeISO } from '$lib/datas';
	import { Plus, Trash2, Calendar, DollarSign, Pencil, Check, X, FileSpreadsheet, Search, Pin } from '@lucide/svelte';

	type SchedNegRow = ScheduledNegotiation & { negotiation: Negotiation };

	// As abas do Pag's Up vêm do +page.svelte para ficarem nesta mesma barra.
	let { abas }: { abas?: import('svelte').Snippet } = $props();

	let isAdding = $state(false);
	let isAddingExtra = $state(false);
	let showResetModal = $state(false);
	let paymentDate = $state('');
	let editingId = $state<string | null>(null);
	let editPrice = $state<number | ''>('');
	let editNotes = $state('');

	const emptyExtra = () => ({ company: '', service: '', supplier: '', contractValue: '' as number | '', region: '', pix: '', dueDate: '' });
	let extra = $state(emptyExtra());

	const CATEGORY = 'Serviços Mensais';
	const byCategory = $derived.by(() => {
		const g: Record<string, Negotiation[]> = {};
		for (const n of pagsup.filteredNegotiations) (g[CATEGORY] ??= []).push(n);
		return g;
	});

	const scheduledList = $derived.by(() => {
		const rows: SchedNegRow[] = [];
		for (const item of pagsup.filteredScheduledNegotiations) {
			const negotiation = pagsup.filteredNegotiations.find((n) => n.id === item.negotiationId);
			if (negotiation) rows.push({ ...item, negotiation });
		}
		return rows;
	});

	const grandTotal = $derived(scheduledList.reduce((sum, i) => sum + (Number(i.price) || 0), 0));

	// A lista é fixa: fica de um mês para o outro. Por isso a tela precisa dizer
	// de que mês ela está falando e o que já foi lançado na Planilha Mensal.
	const mesVigente = hojeISO().slice(0, 7);
	const mesLabel = new Date(
		Number(mesVigente.slice(0, 4)),
		Number(mesVigente.slice(5, 7)) - 1,
		1
	).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
	const pendentes = $derived(scheduledList.filter((i) => i.closedMonth !== mesVigente));
	const mesFechado = $derived(scheduledList.length > 0 && pendentes.length === 0);

	// ---- Busca de serviço mensal (mesmo padrão do Cronograma) ----
	let busca = $state('');
	let campoBusca = $state<HTMLInputElement | null>(null);
	let destaque = $state(0);

	const resultados = $derived.by(() => {
		const q = busca.trim().toLowerCase();
		if (!q) return [] as Negotiation[];
		return pagsup.filteredNegotiations
			.filter(
				(n) =>
					n.company.toLowerCase().includes(q) ||
					n.service.toLowerCase().includes(q) ||
					(n.supplier ?? '').toLowerCase().includes(q) ||
					(n.region ?? '').toLowerCase().includes(q)
			)
			.slice(0, 8);
	});

	function escalar(n: Negotiation) {
		if (isScheduled(n.id)) {
			toast.error(`${n.company} já está na lista.`);
			return;
		}
		pagsup.scheduleNegotiation(n.id, n.contractValue);
		toast.success(`${n.company} entrou na lista fixa`);
		busca = '';
		destaque = 0;
		campoBusca?.focus();
	}

	function teclaBusca(e: KeyboardEvent) {
		if (!resultados.length) return;
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			destaque = (destaque + 1) % resultados.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			destaque = (destaque - 1 + resultados.length) % resultados.length;
		} else if (e.key === 'Enter') {
			e.preventDefault();
			escalar(resultados[destaque] ?? resultados[0]);
		} else if (e.key === 'Escape') {
			busca = '';
		}
	}

	// ---- Tirar do cadastro (deixa de ser fixo dos próximos meses) ----
	let excluindo = $state<Negotiation | null>(null);
	function confirmarExclusao() {
		if (!excluindo) return;
		const nome = excluindo.company;
		pagsup.deleteNegotiation(excluindo.id);
		excluindo = null;
		toast.success(`${nome} saiu dos serviços mensais`);
	}

	function isScheduled(id: string): boolean {
		return pagsup.filteredScheduledNegotiations.some((s) => s.negotiationId === id);
	}

	function quickAdd(n: Negotiation) {
		if (isScheduled(n.id)) return;
		pagsup.scheduleNegotiation(n.id, n.contractValue);
	}

	function addExtra(e: Event) {
		e.preventDefault();
		if (!extra.company || !extra.service) return;
		const value = typeof extra.contractValue === 'number' ? extra.contractValue : 0;
		const negotiation = pagsup.addNegotiation({
			company: extra.company,
			service: extra.service,
			supplier: extra.supplier,
			region: extra.region,
			contractValue: value,
			pix: extra.pix,
			dueDate: extra.dueDate
		});
		pagsup.scheduleNegotiation(negotiation.id, extra.contractValue, '');
		isAddingExtra = false;
		extra = emptyExtra();
		toast.success('Negociação adicionada');
	}

	function startEdit(item: ScheduledNegotiation) {
		editingId = item.id;
		editPrice = item.price;
		editNotes = item.notes ?? '';
	}
	function saveEdit(id: string) {
		pagsup.updateScheduledNeg(id, { price: editPrice, notes: editNotes });
		editingId = null;
	}

	/**
	 * Fecha o mês: lança cada negociação como pagamento na Planilha Mensal e
	 * MANTÉM a lista — ela é fixa, e o mês seguinte começa com tudo no lugar.
	 */
	function fecharMes() {
		const n = pagsup.closeNegotiationsMonth();
		showResetModal = false;
		if (n === 0) {
			toast.error('Nada novo para lançar: este mês já foi fechado.');
			return;
		}
		toast.success(`${n} ${n === 1 ? 'negociação lançada' : 'negociações lançadas'} na Planilha Mensal`);
	}

	async function gerarPlanilha() {
		if (scheduledList.length === 0) {
			toast.error('Adicione negociações ao cronograma para gerar a planilha.');
			return;
		}
		const items = scheduledList.map((it) => ({
			company: it.negotiation.company,
			service: it.negotiation.service,
			supplier: it.negotiation.supplier,
			pix: it.negotiation.pix ?? '',
			region: it.negotiation.region ?? '',
			dueDate: it.negotiation.dueDate ?? '',
			price: it.price
		}));
		try {
			const { exportNegociacoesXlsx } = await carregarExcel();
			await exportNegociacoesXlsx(items, { paymentDate, cliente: pagsup.selectedClientName });
			toast.success('Planilha gerada');
		} catch (e) {
			toast.error(erroExport(e));
		}
	}

	const fieldCls =
		'h-10 w-full rounded-[var(--radius)] border border-grey-200 bg-surface px-3.5 text-sm text-navy-900 shadow-xs placeholder:text-grey/80 transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25';
</script>

<div>
	<!-- Abas e cliente à esquerda, total e ações à direita (ml-auto): quando não
	     cabe, o bloco desce inteiro. No celular o total tem a linha dele e os dois
	     botões dividem a de baixo. -->
	<div class="mb-6 flex flex-wrap items-center gap-3">
		{@render abas?.()}
		<div class="ml-auto flex flex-wrap items-center gap-2.5 max-md:w-full">
			<div class="flex h-10 items-center gap-2.5 rounded-[var(--radius)] border border-grey-200 bg-surface px-4 shadow-xs max-md:basis-full pointer-coarse:h-11">
				<span class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-brand-green/12 text-brand-green"><DollarSign size={15} /></span>
				<p class="text-xs font-bold text-grey uppercase tracking-wider leading-none">Total</p>
				<p class="text-sm font-bold text-navy leading-none tabular-nums whitespace-nowrap">{formatBRL(grandTotal)}</p>
			</div>
			<Button class="shrink-0 max-md:grow" onclick={() => { isAddingExtra = false; isAdding = !isAdding; }} aria-expanded={isAdding}>Adic. Pagamento</Button>
			<Button class="shrink-0 max-md:grow" variant="secondary" onclick={() => { isAdding = false; isAddingExtra = !isAddingExtra; }} aria-expanded={isAddingExtra}>Novo Pagamento</Button>
		</div>
	</div>

	<!-- Busca: acha o serviço mensal sem precisar varrer a grade inteira. -->
	<Card class="mb-6">
		<label for="busca-neg" class="mb-1.5 block text-xs font-medium text-slate">Adicionar serviço mensal</label>
		<div class="relative">
			<span class="pointer-events-none absolute inset-y-0 left-0 grid w-10 place-items-center text-grey"><Search size={17} /></span>
			<input
				bind:this={campoBusca}
				bind:value={busca}
				onkeydown={teclaBusca}
				id="busca-neg"
				type="search"
				autocomplete="off"
				placeholder="Buscar por empresa, serviço, fornecedor ou região…"
				class="{fieldCls} pl-10"
			/>
			{#if busca.trim()}
				<div class="absolute z-20 mt-1.5 max-h-80 w-full overflow-y-auto rounded-[var(--radius)] border border-grey-200 bg-surface shadow-lg">
					{#if resultados.length === 0}
						<p class="px-4 py-3 text-sm text-grey">
							Nenhum serviço encontrado. Use <b class="font-medium text-navy">Novo Pagamento</b> para cadastrar.
						</p>
					{:else}
						{#each resultados as n, i (n.id)}
							{@const sched = isScheduled(n.id)}
							<div
								class="flex items-center gap-2 px-2 transition-colors {i === destaque ? 'bg-brand/[0.06]' : ''}"
								role="presentation"
								onmouseenter={() => (destaque = i)}
							>
								<button
									type="button"
									onclick={() => escalar(n)}
									disabled={sched}
									class="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left {sched ? 'cursor-not-allowed opacity-60' : ''}"
								>
									<span class="min-w-0 flex-1">
										<span class="block truncate text-sm font-medium text-navy">{n.company}</span>
										<span class="block truncate text-xs text-grey">{n.service}{n.region ? ` · ${n.region}` : ''} · DDV {n.dueDate || '-'}</span>
									</span>
									{#if sched}
										<span class="shrink-0 text-xs font-medium text-brand-green">na lista</span>
									{:else}
										<span class="shrink-0 text-xs font-medium text-brand">Adicionar</span>
									{/if}
								</button>
								<button
									type="button"
									onclick={() => (excluindo = n)}
									title="Tirar dos serviços mensais"
									aria-label="Tirar {n.company} dos serviços mensais"
									class="grid shrink-0 place-items-center rounded-[var(--radius-sm)] p-2 text-grey transition-colors hover:bg-brand-danger/10 hover:text-brand-danger pointer-coarse:size-11"
								><Trash2 size={16} /></button>
							</div>
						{/each}
					{/if}
				</div>
			{/if}
		</div>
	</Card>

	{#if isAdding}
		<Card class="mb-6">
			<div class="flex items-center justify-between mb-4">
				<h3 class="text-sm font-semibold text-navy">Escalar Negociação Fixa</h3>
				<button onclick={() => (isAdding = false)} aria-label="Fechar" class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey hover:text-navy transition-colors pointer-coarse:-mr-2 pointer-coarse:size-11"><X size={20} /></button>
			</div>
			{#if pagsup.filteredNegotiations.length === 0}
				<p class="text-center py-8 text-grey">Nenhuma negociação cadastrada no sistema.</p>
			{:else}
				{#each Object.entries(byCategory) as [category, list] (category)}
					<div class="rounded-[var(--radius)] border border-grey-200 bg-bg/40 p-4">
						<div class="flex items-center justify-between mb-3">
							<h4 class="text-sm font-bold text-slate flex items-center gap-2"><span class="w-1.5 h-4 rounded-full bg-brand"></span>{category}</h4>
							<span class="rounded-full bg-surface border border-grey-200 text-grey text-xs font-bold px-2 py-0.5">{list.length}</span>
						</div>
						<!-- Uma coluna no celular: em duas, o nome da rádio virava "Radio Verde Vale ...". -->
						<div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
							{#each list as n (n.id)}
								{@const sched = isScheduled(n.id)}
								<button
									type="button"
									onclick={() => quickAdd(n)}
									disabled={sched}
									class="group min-w-0 text-left p-2.5 rounded-[var(--radius-sm)] border transition-all {sched
										? 'bg-bg border-grey-200 opacity-50 cursor-not-allowed'
										: 'bg-surface border-grey-200 shadow-xs hover:border-brand hover:shadow-sm hover:-translate-y-0.5'}"
								>
									<div class="font-semibold text-navy text-xs truncate mb-0.5" title={n.company}>{n.company}</div>
									<div class="text-xs text-grey truncate leading-tight" title={n.service}>{n.service}</div>
									<div class="text-xs text-grey truncate mt-0.5">DDV: {n.dueDate || '-'}</div>
									{#if sched}
										<div class="mt-1 text-xs font-medium text-slate flex items-center gap-1"><Check size={12} /> Adicionado</div>
									{:else}
										<!-- No toque não há hover: a dica fica sempre à vista. -->
										<div class="mt-1 text-xs font-medium text-brand opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 pointer-coarse:opacity-100"><Plus size={12} /> Adicionar</div>
									{/if}
								</button>
							{/each}
						</div>
					</div>
				{/each}
			{/if}
		</Card>
	{/if}

	{#if isAddingExtra}
		<Card class="mb-6">
			<div class="flex items-start justify-between mb-5">
				<div>
					<h3 class="text-sm font-semibold text-navy">Novo Fornecedor Extra</h3>
					<p class="text-sm text-grey">Adicione uma negociação que não está na lista padrão.</p>
				</div>
				<button onclick={() => (isAddingExtra = false)} aria-label="Fechar" class="grid size-8 shrink-0 place-items-center rounded-[var(--radius-sm)] text-grey hover:text-navy transition-colors pointer-coarse:-mr-2 pointer-coarse:size-11"><X size={20} /></button>
			</div>
			<form onsubmit={addExtra} class="space-y-4">
				<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
					<div>
						<label for="n-comp" class="block text-xs font-bold text-slate uppercase mb-1.5">Empresa/Prestador *</label>
						<input id="n-comp" required bind:value={extra.company} placeholder="Nome do prestador" class={fieldCls} />
					</div>
					<div>
						<label for="n-forn" class="block text-xs font-bold text-slate uppercase mb-1.5">Fornecedor *</label>
						<input id="n-forn" required bind:value={extra.supplier} placeholder="Nome e contato" class={fieldCls} />
					</div>
					<div>
						<label for="n-serv" class="block text-xs font-bold text-slate uppercase mb-1.5">Serviço *</label>
						<input id="n-serv" required bind:value={extra.service} placeholder="Tipo de serviço" class={fieldCls} />
					</div>
					<div>
						<label for="n-reg" class="block text-xs font-bold text-slate uppercase mb-1.5">Região</label>
						<input id="n-reg" bind:value={extra.region} placeholder="Ex: SP" class={fieldCls} />
					</div>
					<div>
						<label for="n-pix" class="block text-xs font-bold text-slate uppercase mb-1.5">Chave Pix</label>
						<input id="n-pix" bind:value={extra.pix} placeholder="Telefone, CPF, Email..." class={fieldCls} />
					</div>
					<div>
						<label for="n-val" class="block text-xs font-bold text-slate uppercase mb-1.5">Valor (R$)</label>
						<input id="n-val" type="number" step="0.01" inputmode="decimal" placeholder="0.00" value={extra.contractValue}
							oninput={(e) => (extra.contractValue = e.currentTarget.value === '' ? '' : Number(e.currentTarget.value))} class={fieldCls} />
					</div>
					<div>
						<label for="n-ddv" class="block text-xs font-bold text-slate uppercase mb-1.5">Data de Venc. (DDV)</label>
						<input id="n-ddv" bind:value={extra.dueDate} placeholder="Ex: 10" inputmode="numeric" class={fieldCls} />
					</div>
				</div>
				<div class="flex justify-end max-sm:*:flex-1">
					<Button type="submit"><Check size={18} /> Adicionar Extra</Button>
				</div>
			</form>
		</Card>
	{/if}

	{#if scheduledList.length === 0}
		<Card class="border-dashed text-center py-12">
			<span class="grid size-16 place-items-center rounded-full bg-bg text-grey mx-auto mb-4"><Calendar size={30} /></span>
			<h3 class="text-base font-medium text-navy mb-1">Nenhum serviço mensal na lista</h3>
			<p class="text-sm text-grey max-w-sm mx-auto mb-4">Adicione uma negociação para montar a lista de pagamentos mensais. O que entrar aqui fica salvo mês a mês, até você remover.</p>
			<button onclick={() => (isAdding = true)} class="text-sm font-medium text-brand hover:underline pointer-coarse:min-h-11 pointer-coarse:px-3">Adic. Pagamento</button>
		</Card>
	{:else}
		<div class="space-y-5">
			<Card>
				<h3 class="text-sm font-bold text-navy mb-3 flex items-center gap-2"><Calendar size={17} class="text-brand" /> Configurações do Relatório</h3>
				<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
					<div>
						<label for="neg-pay" class="block text-xs font-semibold text-grey uppercase tracking-wider mb-1.5">Data para Pagamento</label>
						<input id="neg-pay" bind:value={paymentDate} placeholder="Ex: Sexta-Feira X/X" class={fieldCls} />
					</div>
				</div>
			</Card>

			<Card padding="none" class="overflow-hidden">
				<div class="px-5 py-3.5 border-b border-grey-200 bg-bg/50 flex flex-wrap items-center gap-x-3 gap-y-2 max-md:px-4">
					<span class="w-1.5 h-6 rounded-full bg-brand"></span>
					<h3 class="font-bold text-navy text-base">Serviços Mensais Fixos ({scheduledList.length})</h3>
					<span class="inline-flex items-center gap-1.5 rounded-full bg-brand/10 text-brand text-xs font-bold uppercase tracking-wider px-2.5 py-1">
						<Pin size={11} /> Fica salvo para os próximos meses
					</span>
					{#if mesFechado}
						<span class="inline-flex items-center gap-1.5 rounded-full bg-brand-green/12 text-brand-green text-xs font-bold uppercase tracking-wider px-2.5 py-1">
							<Check size={11} /> {mesLabel} fechado
						</span>
					{/if}
				</div>
				<div class="divide-y divide-grey-200/70">
					{#each scheduledList as item (item.id)}
						<div class="p-4 hover:bg-bg/50 transition-colors group">
							<div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
								<div class="min-w-0 md:col-span-3">
									<div class="break-words font-bold text-navy">{item.negotiation.company}</div>
									<div class="text-xs text-grey mt-1 truncate" title={item.negotiation.service}>{item.negotiation.service}</div>
								</div>
								<div class="min-w-0 md:col-span-3 text-sm">
									<div class="font-medium text-slate truncate" title={item.negotiation.supplier}>{item.negotiation.supplier}</div>
									<div class="text-xs text-grey mt-1 truncate" title={item.negotiation.region}>{item.negotiation.region || '-'}</div>
								</div>
								<div class="min-w-0 md:col-span-2 text-sm">
									<span class="inline-flex items-center rounded-[var(--radius-sm)] bg-bg text-slate px-2.5 py-0.5 text-xs font-bold border border-grey-200">DDV: {item.negotiation.dueDate || '-'}</span>
									<div class="text-xs text-grey mt-1.5 truncate" title={item.negotiation.pix}>Pix: {item.negotiation.pix || '-'}</div>
								</div>
								<div class="min-w-0 md:col-span-3">
									{#if editingId === item.id}
										<div class="flex flex-col gap-2">
											<div class="relative">
												<span class="absolute left-3 top-1/2 -translate-y-1/2 text-grey font-medium">R$</span>
												<input type="number" step="0.01" inputmode="decimal" aria-label="Valor" value={editPrice}
													oninput={(e) => (editPrice = e.currentTarget.value === '' ? '' : Number(e.currentTarget.value))}
													placeholder="0,00" class="{fieldCls} h-9 pl-9 font-semibold pointer-coarse:h-11" />
											</div>
											<input bind:value={editNotes} placeholder="Observações..." aria-label="Observações" class="{fieldCls} h-9 pointer-coarse:h-11" />
											<div class="flex justify-end gap-2">
												<Button size="sm" variant="ghost" onclick={() => (editingId = null)}>Cancelar</Button>
												<Button size="sm" onclick={() => saveEdit(item.id)}>Salvar</Button>
											</div>
										</div>
									{:else}
										<div class="flex flex-col items-start md:items-end">
											<span class="font-bold text-lg {item.price === '' ? 'text-brand-danger' : 'text-navy'}">{item.price === '' ? 'A definir' : formatBRL(item.price)}</span>
											{#if item.notes}
												<span class="text-xs text-brand-brown bg-brand-amber/15 px-2 py-0.5 rounded border border-brand-amber/20 mt-1 truncate max-w-full" title={item.notes}>Obs: {item.notes}</span>
											{/if}
										</div>
									{/if}
								</div>
								<!-- No celular os botões ficam à vista (sem hover) e com alvo de dedo. -->
								<div class="md:col-span-1 flex justify-end max-md:-mt-2">
									{#if editingId !== item.id}
										<div class="flex gap-1 opacity-40 transition-opacity group-hover:opacity-100 pointer-coarse:opacity-100">
											<button onclick={() => startEdit(item)} title="Editar" aria-label="Editar {item.negotiation.company}" class="grid place-items-center p-2 rounded-[var(--radius-sm)] text-grey hover:text-brand hover:bg-brand/10 transition-colors pointer-coarse:size-11"><Pencil size={16} /></button>
											<button onclick={() => pagsup.removeScheduledNeg(item.id)} title="Remover" aria-label="Remover {item.negotiation.company} da lista" class="grid place-items-center p-2 rounded-[var(--radius-sm)] text-grey hover:text-brand-danger hover:bg-brand-danger/10 transition-colors pointer-coarse:size-11"><Trash2 size={16} /></button>
										</div>
									{/if}
								</div>
							</div>
						</div>
					{/each}
					<div class="px-5 py-4 bg-bg/60 border-t border-grey-200 flex justify-between items-center">
						<span class="text-sm font-bold text-grey uppercase tracking-wider">Subtotal</span>
						<span class="text-base font-semibold text-navy tabular-nums">{formatBRL(grandTotal)}</span>
					</div>
				</div>
			</Card>

			<div class="flex flex-wrap items-center justify-end gap-3 pt-2">
				{#if mesFechado}
					<p class="mr-auto text-xs text-grey max-sm:basis-full">
						{mesLabel} já foi lançado na Planilha Mensal. A lista continua aqui para o mês que vem.
					</p>
				{/if}
				<Button class="shrink-0 max-sm:grow" variant="secondary" disabled={mesFechado} onclick={() => (showResetModal = true)}>
					<Check size={18} /> Fechar o Mês
				</Button>
				<Button class="shrink-0 max-sm:grow" onclick={gerarPlanilha}><FileSpreadsheet size={18} /> Gerar Planilha</Button>
			</div>
		</div>
	{/if}
</div>

<!-- Os dois avisos eram overlays feitos à mão (no celular não viravam folha nem
     travavam o fundo): agora são o Modal do sistema, com os botões no rodapé. -->
<Modal open={showResetModal} title="Fechar o mês de {mesLabel}" size="sm" onClose={() => (showResetModal = false)}>
	<p class="text-slate">
		{pendentes.length}
		{pendentes.length === 1 ? 'negociação vai ser lançada' : 'negociações vão ser lançadas'} na
		Planilha Mensal, somando <b class="font-medium text-navy">{formatBRL(pendentes.reduce((s, i) => s + (Number(i.price) || 0), 0))}</b>.
		A lista continua aqui do jeito que está — no mês que vem é só conferir os valores.
	</p>
	{#snippet rodape()}
		<Button variant="ghost" onclick={() => (showResetModal = false)}>Cancelar</Button>
		<Button onclick={fecharMes}>Sim, fechar o mês</Button>
	{/snippet}
</Modal>

<!-- Tirar do cadastro é diferente de tirar do mês: some da lista de fixos e de
     todos os meses em que estava escalado. Por isso confirma. -->
<Modal open={excluindo !== null} title="Tirar dos serviços mensais" size="sm" onClose={() => (excluindo = null)}>
	{#if excluindo}
		<p class="text-slate">
			<b class="font-medium text-navy">{excluindo.company}</b> deixa de aparecer na lista de fixos —
			neste mês e nos próximos — e sai das escalações onde estava. O que já foi
			pago e registrado na Planilha Mensal não muda.
		</p>
	{/if}
	{#snippet rodape()}
		<Button variant="ghost" onclick={() => (excluindo = null)}>Cancelar</Button>
		<Button variant="danger" onclick={confirmarExclusao}>Sim, remover</Button>
	{/snippet}
</Modal>
