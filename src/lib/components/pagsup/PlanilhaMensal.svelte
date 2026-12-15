<script lang="ts">
	// Fechamento do mês: junta tudo que foi pago (as semanas finalizadas no
	// cronograma + lançamentos avulsos) e gera a planilha de prestação de contas.
	import { pagsup } from '$lib/pagsup/store.svelte';
	import { carregarExcel, erroExport } from '$lib/pagsup/exportacao';
	import { LOJAS, lojaNome, type Payment, type Provider } from '$lib/pagsup/types';
	import { formatBRL } from '$lib/clientes';
	import { Button, Card } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';
	import { hojeISO } from '$lib/datas';
	import { contarDocs, statusDoc } from '$lib/pagsup/documentos';
	import DocumentoCelula from './DocumentoCelula.svelte';
	import BotaoWhatsApp from './BotaoWhatsApp.svelte';
	import LinkFinanceiro from './LinkFinanceiro.svelte';
	import TabelaRolar from './TabelaRolar.svelte';
	import { Search, Trash2, FileSpreadsheet, Plus, X, DollarSign, Pencil, Check, Link2, FileText } from '@lucide/svelte';

	// As abas do Pag's Up vêm do +page.svelte para ficarem nesta mesma barra.
	let { abas }: { abas?: import('svelte').Snippet } = $props();

	/** AAAA-MM do mês corrente — o fechamento é sempre "o mês que passou ou este". */
	let mes = $state(hojeISO().slice(0, 7));

	// Do cliente selecionado, não de todos: esta tela lia `payments` cru e o mês
	// de Lojas Mari aparecia mesmo com Rede Bazzar escolhido no topo.
	const doMes = $derived(
		pagsup.filteredPayments.filter((p) => (p.date ?? '').startsWith(mes))
	);
	const total = $derived(doMes.reduce((s, p) => s + (Number(p.value) || 0), 0));

	// O prestador de cada pagamento, para o atalho do WhatsApp ao lado do nome.
	// Pelo id; lançamento antigo sem id, pelo nome (dentro do cliente escolhido).
	const prestadorPorId = $derived(new Map(pagsup.providers.map((pr) => [pr.id, pr])));
	const prestadorPorNome = $derived(new Map(pagsup.filteredProviders.map((pr) => [pr.name.trim().toLowerCase(), pr])));
	const prestadorDe = (p: Payment) =>
		(p.providerId ? prestadorPorId.get(p.providerId) : undefined) ?? prestadorPorNome.get((p.providerName ?? '').trim().toLowerCase());

	// ---- NF / recibo ----
	// Só controle interno: nada disto entra na planilha .xlsx (gerarPlanilha
	// continua lendo doMes inteiro, sem as colunas de documento).
	const docs = $derived(contarDocs(doMes));
	/** Esconde quem já tem documento — a lista de cobrança do mês. */
	let soPendentes = $state(false);
	const visiveis = $derived(
		soPendentes ? doMes.filter((p) => statusDoc(p) === 'pendente') : doMes
	);
	let compartilhando = $state(false);

	// Soltar um PDF em cima da linha anexa a ele — mais rápido que abrir o
	// seletor de arquivo vinte vezes no fechamento do mês.
	let alvoDrop = $state<string | null>(null);
	function temArquivo(e: DragEvent) {
		return !!e.dataTransfer?.types.includes('Files');
	}
	function soltar(e: DragEvent, id: string) {
		e.preventDefault();
		alvoDrop = null;
		const arquivo = e.dataTransfer?.files?.[0];
		if (arquivo) pagsup.anexarDocumento(id, arquivo);
	}

	/** Agrupado por loja — é assim que a prestação de contas é lida. */
	const porLoja = $derived.by(() => {
		const g: Record<string, Payment[]> = {};
		for (const p of visiveis) (g[nomeLoja(p.clientId)] ??= []).push(p);
		return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
	});

	function nomeLoja(clientId: string): string {
		return pagsup.clients.find((c) => c.id === clientId)?.name ?? '(loja removida)';
	}

	function rotuloMes(m: string): string {
		const [a, mm] = m.split('-').map(Number);
		if (!a || !mm) return m;
		return new Date(a, mm - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
	}

	function fmtData(iso: string): string {
		const [a, m, d] = (iso ?? '').split('-');
		return a && m && d ? `${d}/${m}/${a}` : iso;
	}

	// ---- Editar um pagamento já registrado (LJ, data e valor) ----
	// Nome, serviço e loja NÃO entram: são o retrato de quem prestou o serviço no
	// dia. O que se corrige aqui é lançamento — unidade errada, data ou valor.
	let editandoId = $state<string | null>(null);
	let editLj = $state('');
	let editData = $state('');
	let editValor = $state<number | ''>('');

	function abrirEdicao(p: Payment) {
		editandoId = p.id;
		editLj = p.lj ?? '';
		editData = p.date;
		editValor = p.value;
	}

	function salvarEdicao(id: string) {
		if (editValor === '' || Number(editValor) < 0) {
			toast.error('Informe um valor válido.');
			return;
		}
		pagsup.updatePayment(id, { lj: editLj, date: editData, value: Number(editValor) });
		editandoId = null;
		toast.success('Pagamento atualizado');
	}

	/** Em <select> o Enter confirma a opção: interceptar ali perdia a escolha. */
	function escOuNada(e: KeyboardEvent) {
		if (e.key === 'Escape') editandoId = null;
	}

	/** Enter salva, Esc cancela. */
	function teclaEdicao(e: KeyboardEvent, id: string) {
		if (e.key === 'Enter') {
			e.preventDefault();
			salvarEdicao(id);
		} else if (e.key === 'Escape') {
			editandoId = null;
		}
	}

	// ---- Lançar pagamento avulso (feito antes ou esquecido) ----
	let lancando = $state(false);
	let busca = $state('');
	let escolhido = $state<Provider | null>(null);
	let valor = $state<number | ''>('');
	let data = $state(hojeISO());
	let obs = $state('');
	let lj = $state('');

	const resultados = $derived.by(() => {
		const q = busca.trim().toLowerCase();
		if (!q || escolhido) return [] as Provider[];
		// Só os prestadores do cliente selecionado. Antes a busca varria todos, e
		// escolher um prestador de outro cliente gravava o pagamento NO CLIENTE
		// DELE (o clientId vem do prestador) — o lançamento sumia da tela logo
		// depois de ser feito, porque caía em outra planilha.
		return pagsup.filteredProviders
			.filter(
				(p) =>
					p.name.toLowerCase().includes(q) ||
					p.region.toLowerCase().includes(q) ||
					p.service.toLowerCase().includes(q)
			)
			.slice(0, 8);
	});

	function abrirLancamento() {
		lancando = true;
		escolhido = null;
		busca = '';
		valor = '';
		obs = '';
		lj = '';
		// Cai no dia 1 do mês que está sendo fechado, não no de hoje: quase sempre
		// se lança um pagamento do mês visto, não do atual.
		data = mes === hojeISO().slice(0, 7) ? hojeISO() : `${mes}-01`;
	}

	function registrar() {
		if (!escolhido) {
			toast.error('Escolha o prestador na busca.');
			return;
		}
		if (valor === '' || Number(valor) <= 0) {
			toast.error('Informe o valor pago.');
			return;
		}
		pagsup.addPayment({
			clientId: escolhido.clientId ?? pagsup.selectedClientId,
			providerId: escolhido.id,
			providerName: escolhido.name,
			service: escolhido.service,
			region: escolhido.region,
			value: Number(valor),
			date: data,
			notes: obs,
			lj
		});
		toast.success(`Pagamento de ${escolhido.name} registrado`);
		lancando = false;
	}

	/**
	 * A planilha sai dividida por CATEGORIA de serviço (a tela continua agrupada
	 * por loja, que é como se confere o mês). Sem cliente como bloco, ele vira
	 * coluna — senão não dá para saber de quem é cada pagamento.
	 */
	const porCategoria = $derived.by(() => {
		const g: Record<string, Payment[]> = {};
		for (const p of doMes) (g[p.service || 'Sem categoria'] ??= []).push(p);
		return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
	});

	async function gerarPlanilha() {
		if (!doMes.length) {
			toast.error('Não há pagamentos neste mês para gerar a planilha.');
			return;
		}
		try {
			const { exportMonthlyXlsx } = await carregarExcel();
			await exportMonthlyXlsx(
				porCategoria.map(([categoria, itens]) => ({
					categoria,
					itens: itens.map((p) => ({
						providerName: p.providerName,
						cliente: nomeLoja(p.clientId),
						region: p.region ?? '',
						date: fmtData(p.date),
						notes: p.notes ?? '',
						lj: p.lj ?? '',
						value: Number(p.value) || 0
					}))
				})),
				{
					mesLabel: rotuloMes(mes),
					ano: mes.slice(0, 4),
					emitidoEm: fmtData(hojeISO()),
					cliente: pagsup.selectedClientName
				}
			);
			toast.success('Planilha mensal gerada');
		} catch (e) {
			toast.error(erroExport(e));
		}
	}

	const fieldCls =
		'h-10 w-full rounded-[var(--radius)] border border-grey-200 bg-surface px-3.5 text-sm text-navy-900 shadow-xs placeholder:text-grey/80 transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25';

	/** O mesmo campo, na altura da linha da tabela. Trocar a classe dentro da
	    string é o que garante a altura: h-8 e h-10 juntas dependeriam da ordem em
	    que o Tailwind as emite no CSS. */
	const fieldRowCls = fieldCls.replace('h-10', 'h-7 pointer-coarse:h-10').replace('text-sm', 'text-xs');
</script>

<div>
	<!-- Linha 1: abas à esquerda, total + mês à direita (ml-auto: quando não cabe,
	     o bloco desce inteiro). No celular o bloco ocupa a linha toda. -->
	<div class="mb-4 flex flex-wrap items-center gap-3">
		{@render abas?.()}

		<!-- Total e mês no mesmo bloco: o valor só faz sentido junto do período a
		     que se refere, e o seletor separado ficava do tamanho de um botão. -->
		<!-- No celular o bloco não tem altura fixa: se o mês não couber ao lado do
		     valor (360px), ele desce para uma segunda linha dentro do mesmo quadro. -->
		<div class="ml-auto flex shrink-0 flex-wrap items-center gap-x-2.5 rounded-[var(--radius)] border border-grey-200 bg-surface pl-4 pr-1.5 shadow-xs max-md:w-full max-sm:py-0.5 sm:h-10 sm:flex-nowrap sm:pointer-coarse:h-11">
			<!-- No celular o mês (campo de 16px) toma espaço: sai o ícone e o rótulo
			     encurta para "Total", para o bloco caber numa linha. -->
			<span class="grid size-6 shrink-0 place-items-center rounded-[var(--radius-sm)] bg-brand-green/12 text-brand-green max-sm:hidden"><DollarSign size={15} /></span>
			<p class="text-xs font-bold uppercase leading-none tracking-wider text-grey whitespace-nowrap">
				<span class="sm:hidden">Total</span><span class="max-sm:hidden">Total do mês</span>
			</p>
			<p class="text-sm font-bold leading-none tabular-nums text-navy whitespace-nowrap max-md:mr-auto">{formatBRL(total)}</p>
			<span class="h-5 w-px shrink-0 bg-grey-200 max-sm:hidden"></span>
			<input
				type="month"
				bind:value={mes}
				aria-label="Mês da planilha"
				class="h-7 w-[8.75rem] rounded-[var(--radius-sm)] border-0 bg-transparent px-1 text-xs font-medium text-slate transition-colors hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/25 pointer-coarse:h-10 pointer-coarse:w-[10.5rem] max-sm:min-w-[11rem] max-sm:flex-1"
			/>
		</div>
	</div>

	<!-- Linha 2: à esquerda, como anda a coleta de NFs do mês; à direita, as
	     ações — alinhadas com o bloco de total que fica logo acima. -->
	<div class="mb-6 flex flex-wrap items-center justify-end gap-2.5">
		{#if pagsup.docsAtivos && doMes.length}
			<div class="mr-auto flex flex-wrap items-center gap-2 text-xs max-sm:basis-full">
				<span class="inline-flex h-8 items-center gap-1.5 rounded-full bg-bg px-3 font-medium text-slate">
					<FileText size={14} class="text-grey" />
					NF / Recibo
					<b class="tabular-nums text-navy">{docs.anexado + docs.arquivado} de {doMes.length}</b>
				</span>
				{#if docs.pendente || soPendentes}
					<button
						type="button"
						onclick={() => (soPendentes = !soPendentes)}
						aria-pressed={soPendentes}
						class="inline-flex h-8 items-center gap-1.5 rounded-full border px-3 font-semibold transition-colors pointer-coarse:h-10 {soPendentes
							? 'border-brand-amber bg-brand-amber/15 text-brand-brown'
							: 'border-grey-200 text-slate hover:border-brand-amber hover:text-brand-brown'}"
					>
						{docs.pendente}
						{docs.pendente === 1 ? 'pendente' : 'pendentes'}
						{#if soPendentes}<X size={13} />{/if}
					</button>
				{/if}
			</div>
			<Button class="max-sm:w-full" variant="secondary" onclick={() => (compartilhando = !compartilhando)} aria-expanded={compartilhando}>
				<Link2 size={16} /> Link do financeiro
			</Button>
		{/if}
		<!-- No celular um botão por linha: lado a lado, com a largura dividida, o
		     texto saía de dentro do botão. -->
		<Button class="max-sm:w-full" variant="secondary" onclick={abrirLancamento}><Plus size={16} /> Lançar pagamento</Button>
		<Button class="max-sm:w-full" onclick={gerarPlanilha}><FileSpreadsheet size={16} /> Gerar Planilha</Button>
	</div>

	{#if compartilhando && pagsup.docsAtivos}
		<LinkFinanceiro onfechar={() => (compartilhando = false)} />
	{/if}

	{#if lancando}
		<Card class="mb-6">
			<div class="mb-4 flex items-center justify-between">
				<h3 class="text-sm font-semibold text-navy">Lançar pagamento avulso</h3>
				<button onclick={() => (lancando = false)} aria-label="Fechar" class="grid size-8 place-items-center rounded-[var(--radius-sm)] text-grey transition-colors hover:text-navy pointer-coarse:-mr-2 pointer-coarse:size-11"><X size={20} /></button>
			</div>

			{#if escolhido}
				<div class="mb-4 flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-grey-200 bg-bg/50 px-4 py-2.5">
					<span class="text-sm font-medium text-navy">{escolhido.name}</span>
					<span class="text-xs text-grey">{escolhido.service} · {escolhido.region}</span>
					<span class="text-xs text-slate">Loja: {nomeLoja(escolhido.clientId ?? '')}</span>
					<button onclick={() => (escolhido = null)} class="ml-auto text-xs font-medium text-brand hover:underline pointer-coarse:min-h-10 pointer-coarse:px-2 pointer-coarse:text-sm">Trocar</button>
				</div>
			{:else}
				<div class="relative mb-4">
					<span class="pointer-events-none absolute inset-y-0 left-0 grid w-10 place-items-center text-grey"><Search size={17} /></span>
					<input
						bind:value={busca}
						type="search"
						autocomplete="off"
						placeholder="Buscar prestador por nome, região ou categoria…"
						class="{fieldCls} pl-10"
					/>
					{#if busca.trim()}
						<div class="absolute z-20 mt-1.5 max-h-72 w-full overflow-y-auto rounded-[var(--radius)] border border-grey-200 bg-surface shadow-lg">
							{#if resultados.length === 0}
								<p class="px-4 py-3 text-sm text-grey">Nenhum prestador encontrado.</p>
							{:else}
								{#each resultados as p (p.id)}
									<button
										type="button"
										onclick={() => { escolhido = p; valor = p.defaultPrice || ''; lj = p.lj ?? ''; }}
										class="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-brand/[0.06]"
									>
										<span class="min-w-0 flex-1">
											<span class="block truncate text-sm font-medium text-navy">{p.name}</span>
											<span class="block truncate text-xs text-grey">{p.service} · {p.region} · {nomeLoja(p.clientId ?? '')}</span>
										</span>
									</button>
								{/each}
							{/if}
						</div>
					{/if}
				</div>
			{/if}

			<!-- Campos em até quatro colunas e o botão numa linha própria, à direita:
			     em cinco colunas, "Registrar pagamento" vazava do botão em 1024px. -->
			<div class="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
				<div>
					<label for="pg-valor" class="mb-1 block text-xs font-medium text-slate">Valor pago</label>
					<input id="pg-valor" type="number" min="0" step="0.01" inputmode="decimal" placeholder="R$ 0,00" value={valor}
						oninput={(e) => (valor = e.currentTarget.value === '' ? '' : parseFloat(e.currentTarget.value))}
						class={fieldCls} />
				</div>
				<div>
					<label for="pg-data" class="mb-1 block text-xs font-medium text-slate">Data do pagamento</label>
					<input id="pg-data" type="date" bind:value={data} class={fieldCls} />
				</div>
				<div>
					<label for="pg-lj" class="mb-1 block text-xs font-medium text-slate">LJ (loja)</label>
					<select id="pg-lj" bind:value={lj} class={fieldCls}>
						<option value="">—</option>
						{#each LOJAS as l (l.sigla)}<option value={l.sigla} title={l.nome}>{l.sigla} · {l.nome}</option>{/each}
					</select>
				</div>
				<div>
					<label for="pg-obs" class="mb-1 block text-xs font-medium text-slate">Observações</label>
					<input id="pg-obs" bind:value={obs} placeholder="Opcional…" class={fieldCls} />
				</div>
				<div class="flex items-end md:col-span-2 md:justify-end lg:col-span-4">
					<Button class="max-md:w-full" onclick={registrar}>Registrar pagamento</Button>
				</div>
			</div>
		</Card>
	{/if}

	{#if doMes.length === 0}
		<Card class="border-dashed py-12 text-center">
			<span class="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-bg text-grey"><FileSpreadsheet size={30} /></span>
			<!-- Com o nome do cliente: a planilha agora é de um só, e "nenhum
			     pagamento" sem dizer de quem parece tela quebrada. -->
			<h3 class="mb-1 text-base font-medium text-navy">
				Nenhum pagamento de {pagsup.selectedClientName || 'nenhum cliente'} em {rotuloMes(mes)}
			</h3>
			<p class="mx-auto max-w-md text-sm text-grey">
				Os pagamentos entram aqui quando você finaliza o cronograma da semana. Use
				<b class="font-medium text-navy">Lançar pagamento</b> para registrar o que foi pago fora dele.
			</p>
		</Card>
	{:else if visiveis.length === 0}
		<!-- Só acontece com o filtro de pendentes ligado. -->
		<Card class="border-dashed py-12 text-center">
			<span class="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-brand-green/12 text-brand-green"><Check size={30} /></span>
			<h3 class="mb-1 text-base font-medium text-navy">Todos os pagamentos de {rotuloMes(mes)} têm NF ou recibo</h3>
			<button type="button" onclick={() => (soPendentes = false)} class="text-sm font-medium text-brand hover:underline pointer-coarse:min-h-11 pointer-coarse:px-3">Ver todos</button>
		</Card>
	{:else}
		<div class="space-y-5">
			{#each porLoja as [loja, itens] (loja)}
				{@const subtotal = itens.reduce((s, p) => s + (Number(p.value) || 0), 0)}
				<Card padding="none" class="overflow-hidden">
					<div class="flex items-center justify-between gap-3 border-b border-grey-200 bg-bg/50 px-5 py-3.5 max-md:px-4">
						<div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
							<span class="h-7 w-1.5 shrink-0 rounded-full bg-brand"></span>
							<h3 class="min-w-0 text-base font-bold text-navy">{loja}</h3>
							<span class="whitespace-nowrap rounded-full bg-grey-200 px-2.5 py-0.5 text-xs font-bold text-slate">
								{itens.length} {itens.length === 1 ? 'pagamento' : 'pagamentos'}
							</span>
						</div>
						<div class="shrink-0 text-right">
							<p class="text-xs font-semibold uppercase tracking-wider text-grey">Subtotal</p>
							<p class="text-base font-bold tabular-nums text-navy">{formatBRL(subtotal)}</p>
						</div>
					</div>
					<!-- No celular a planilha rola de lado dentro do quadro, com o nome do
					     prestador preso à esquerda (TabelaRolar). -->
					<TabelaRolar>
							<thead>
								<tr class="border-b border-grey-200 text-xs uppercase tracking-wider text-grey">
									<th scope="col" class="px-3 xl:px-5 py-2 font-semibold">Prestador</th>
									<th scope="col" class="px-3 xl:px-5 py-2 font-semibold">Serviço</th>
									<th scope="col" class="px-3 xl:px-5 py-2 font-semibold">Região</th>
									<th scope="col" class="w-32 px-3 xl:px-5 py-2 font-semibold">LJ</th>
									<th scope="col" class="px-3 xl:px-5 py-2 font-semibold">Data</th>
									<th scope="col" class="px-3 xl:px-5 py-2 text-right font-semibold">Valor</th>
									{#if pagsup.docsAtivos}
										<th scope="col" class="w-36 px-3 py-2 font-semibold">NF / Recibo</th>
									{/if}
									<th scope="col" class="w-24 px-3 xl:px-5 py-2"><span class="sr-only">Ações</span></th>
								</tr>
							</thead>
							<tbody class="divide-y divide-grey-200/70">
								{#each itens as p (p.id)}
									{#if editandoId === p.id}
										<tr class="bg-brand/[0.04]">
											<td class="px-3 xl:px-5 py-1.5 text-xs font-medium text-navy">{p.providerName}</td>
											<td class="px-3 xl:px-5 py-1.5 text-xs text-slate">{p.service}</td>
											<td class="px-3 xl:px-5 py-1.5 text-xs text-slate">{p.region || '-'}</td>
											<td class="px-3 xl:px-5 py-1.5">
												<select bind:value={editLj} onkeydown={escOuNada} aria-label="LJ (loja)" class="h-7 pointer-coarse:h-10 w-full min-w-20 rounded-[var(--radius)] border border-grey-200 bg-surface px-2 text-xs text-navy-900 shadow-xs transition-colors hover:border-grey focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25">
													<option value="">—</option>
													{#each LOJAS as l (l.sigla)}<option value={l.sigla} title={l.nome}>{l.sigla}</option>{/each}
												</select>
											</td>
											<td class="px-3 xl:px-5 py-1.5">
												<input type="date" bind:value={editData} onkeydown={(e) => teclaEdicao(e, p.id)} aria-label="Data do pagamento" class={fieldRowCls} />
											</td>
											<td class="px-3 xl:px-5 py-1.5">
												<input
													type="number" min="0" step="0.01" inputmode="decimal" value={editValor}
													oninput={(e) => (editValor = e.currentTarget.value === '' ? '' : parseFloat(e.currentTarget.value))}
													onkeydown={(e) => teclaEdicao(e, p.id)}
													aria-label="Valor pago"
													class="{fieldRowCls} ml-auto min-w-24 max-w-[130px] text-right font-mono"
												/>
											</td>
											{#if pagsup.docsAtivos}
												<td class="px-3 py-1.5"><DocumentoCelula {p} /></td>
											{/if}
											<td class="px-3 xl:px-5 py-1.5">
												<div class="flex justify-end gap-1">
													<button onclick={() => salvarEdicao(p.id)} title="Salvar" aria-label="Salvar" class="grid place-items-center rounded-[var(--radius-sm)] p-1 text-brand-green transition-colors hover:bg-brand-green/10 pointer-coarse:size-10"><Check size={14} /></button>
													<button onclick={() => (editandoId = null)} title="Cancelar" aria-label="Cancelar" class="grid place-items-center rounded-[var(--radius-sm)] p-1 text-grey transition-colors hover:bg-bg pointer-coarse:size-10"><X size={14} /></button>
												</div>
											</td>
										</tr>
									{:else}
										<!-- A linha toda abre a edição, como no cronograma. -->
										<tr
											class="group cursor-pointer transition-colors hover:bg-bg/50 pointer-coarse:h-11 {alvoDrop === p.id
												? 'bg-brand/[0.06] outline-2 -outline-offset-2 outline-dashed outline-brand'
												: ''}"
											onclick={() => abrirEdicao(p)}
											ondragover={(e) => {
												if (!pagsup.docsAtivos || !temArquivo(e)) return;
												e.preventDefault();
												alvoDrop = p.id;
											}}
											ondragleave={() => {
												if (alvoDrop === p.id) alvoDrop = null;
											}}
											ondrop={(e) => soltar(e, p.id)}
											onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); abrirEdicao(p); } }}
											tabindex="0"
											role="button"
											aria-label="Editar pagamento de {p.providerName}"
										>
											<td class="px-3 xl:px-5 py-1.5 text-xs font-medium text-navy">
												<span class="inline-flex items-center gap-1">
													{p.providerName}
													{#if prestadorDe(p)}<BotaoWhatsApp prestador={prestadorDe(p)!} nome={p.providerName} size={13} tom="discreto" />{/if}
												</span>
											</td>
											<td class="px-3 xl:px-5 py-1.5 text-xs text-slate">{p.service}</td>
											<td class="px-3 xl:px-5 py-1.5 text-xs text-slate">{p.region || '-'}</td>
											<td class="px-3 xl:px-5 py-1.5">
												{#if p.lj}
													<span class="inline-flex items-center rounded-[var(--radius-sm)] bg-bg px-1.5 py-0.5 text-xs font-bold text-slate" title={lojaNome(p.lj)}>{p.lj}</span>
												{:else}<span class="text-xs text-grey">-</span>{/if}
											</td>
											<td class="px-3 xl:px-5 py-1.5 text-xs tabular-nums text-slate">{fmtData(p.date)}</td>
											<td class="px-3 xl:px-5 py-1.5 text-right font-mono text-xs font-medium text-navy">{formatBRL(p.value)}</td>
											{#if pagsup.docsAtivos}
												<td class="px-3 py-1.5"><DocumentoCelula {p} /></td>
											{/if}
											<td class="px-3 xl:px-5 py-1.5">
												<div class="flex justify-end gap-1">
													<button
														onclick={(e) => { e.stopPropagation(); abrirEdicao(p); }}
														title="Editar"
														aria-label="Editar pagamento de {p.providerName}"
														class="grid place-items-center rounded-[var(--radius-sm)] p-1 text-grey opacity-0 transition-all hover:bg-brand/10 hover:text-brand group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:size-10 pointer-coarse:opacity-100"
													><Pencil size={14} /></button>
													<button
														onclick={(e) => { e.stopPropagation(); pagsup.deletePayment(p.id); }}
														title="Excluir pagamento"
														aria-label="Excluir pagamento de {p.providerName}"
														class="grid place-items-center rounded-[var(--radius-sm)] p-1 text-grey opacity-0 transition-all hover:bg-brand-danger/10 hover:text-brand-danger group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:size-10 pointer-coarse:opacity-100"
													><Trash2 size={14} /></button>
												</div>
											</td>
										</tr>
									{/if}
								{/each}
							</tbody>
					</TabelaRolar>
				</Card>
			{/each}
		</div>
	{/if}
</div>
