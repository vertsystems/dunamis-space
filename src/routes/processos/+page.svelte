<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { Card, Button, Badge, Modal, EmptyState } from '$lib/components/ui';
	import {
		PROCESSO_ETAPAS,
		ETAPA_STATUS,
		etapaCelula,
		situacaoTone,
		situacaoLabel,
		type EtapaStatus,
		type ProcessoRow
	} from '$lib/processos';
	import ProcessoForm from '$lib/components/ProcessoForm.svelte';
	import { toast } from '$lib/toast.svelte';
	import { podeEditar } from '$lib/permissoes';

	let { data, form } = $props();

	const perms = $derived(page.data.permissoes);
	// O form vem de actions de outras rotas (/processos/novo, /[id]?/update) → tipagem solta.
	const res = $derived(form as { values?: Record<string, any>; error?: string } | null);

	const processos = $derived((data.processos ?? []) as ProcessoRow[]);

	function fmtPrazo(d: string | null) {
		return d ? new Date(d + 'T00:00:00').toLocaleDateString('pt-BR') : '—';
	}

	// Nome da situação da etapa, para o leitor de tela (a cor e o glifo só se veem).
	function etapaTexto(status: string | undefined): string {
		return ETAPA_STATUS.find((s) => s.value === (status ?? 'pendente'))?.label ?? 'Pendente';
	}

	// No toque, Editar e Abrir viram alvos de 44px; com mouse, links de texto.
	const alvoToque =
		'pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2';

	let novoAberto = $state(false);
	let editando = $state<ProcessoRow | null>(null);

	function aposCriar() {
		novoAberto = false;
		toast.success('Processo criado');
		invalidateAll();
	}
	function aposEditar() {
		editando = null;
		toast.success('Processo salvo');
		invalidateAll();
	}
</script>

<header class="mb-4 flex flex-wrap items-start justify-between gap-3">
	<div class="min-w-0">
		<h1 class="text-base font-semibold text-navy">Cronograma de Processos</h1>
		<p class="text-sm text-grey">Visão tabular dos processos e etapas</p>
	</div>
	{#if podeEditar(perms, 'processos')}
		<!-- No celular a ação principal ocupa a largura toda, logo abaixo do título. -->
		<div class="flex flex-wrap gap-2 max-sm:w-full max-sm:*:flex-1">
			<Button onclick={() => (novoAberto = true)}>+ Novo processo</Button>
		</div>
	{/if}
</header>

{#if data.processosPendente}
	<div class="rounded-[var(--radius)] bg-brand-amber/15 px-4 py-3 text-sm text-brand-brown">
		Aplique a migration <code class="font-mono">supabase/migrations/0004_processos.sql</code> no SQL Editor do Supabase para ativar o módulo.
	</div>
{:else if !processos.length}
	<!-- Vazio fora da tabela: dentro dela o aviso ficava centrado nas 14 colunas
	     e, no celular, caía fora da área visível do quadro. -->
	<Card>
		<EmptyState
			icon="clipboard"
			title="Nenhum processo cadastrado ainda"
			description="Cada processo aparece aqui com as etapas, do DFD à licitação, o prazo e a situação."
		/>
	</Card>
{:else}
	<Card>
		<div class="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate mb-3">
			<span class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-brand-green"></span>Concluído</span>
			<span class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-blue-600"></span>Em andamento</span>
			<span class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-grey-200"></span>Pendente</span>
			<span class="flex items-center gap-1.5"><span class="size-2.5 rounded-full bg-brand-danger"></span>Atrasado/Devolvido</span>
		</div>

		<!-- Celular: um cartão por processo. As 14 colunas da tabela não cabem em
		     360px, e as etapas viram selos com o nome escrito em vez de colunas. -->
		<ul class="divide-y divide-grey-200/60 md:hidden">
			{#each processos as p (p.id)}
				<li class="py-3.5 first:pt-1 last:pb-0">
					<div class="flex items-start justify-between gap-3">
						<div class="min-w-0">
							<p class="font-medium text-navy break-words">{p.nome}</p>
							{#if p.numero || p.secretaria}
								<p class="text-xs text-grey">{[p.numero, p.secretaria].filter(Boolean).join(' · ')}</p>
							{/if}
						</div>
						<Badge tone={situacaoTone(p.situacao)} class="shrink-0">{situacaoLabel(p.situacao)}</Badge>
					</div>
					<dl class="mt-2 grid grid-cols-2 gap-x-3 text-sm">
						<div class="min-w-0">
							<dt class="text-xs text-grey">Responsável</dt>
							<dd class="truncate text-slate" title={p.responsavel ?? undefined}>{p.responsavel ?? '—'}</dd>
						</div>
						<div>
							<dt class="text-xs text-grey">Prazo</dt>
							<dd class="tabular-nums text-slate">{fmtPrazo(p.prazo)}</dd>
						</div>
					</dl>
					<ul class="mt-2.5 flex flex-wrap gap-1.5" aria-label="Etapas">
						{#each PROCESSO_ETAPAS as e (e.key)}
							{@const st = p.etapas?.[e.key] as EtapaStatus | undefined}
							{@const cel = etapaCelula(st)}
							<li class="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-grey-200 py-0.5 pl-0.5 pr-2 text-xs text-slate">
								<span class="inline-flex size-5 items-center justify-center rounded text-xs font-bold {cel.cls}" aria-hidden="true">{cel.glyph}</span>
								{e.label}<span class="sr-only">: {etapaTexto(st)}</span>
							</li>
						{/each}
					</ul>
					<div class="mt-1.5 flex justify-end gap-3 pointer-coarse:-mr-2 pointer-coarse:gap-1">
						{#if podeEditar(perms, 'processos')}
							<button type="button" class="text-sm text-slate hover:text-navy {alvoToque}" onclick={() => (editando = p)}>Editar</button>
						{/if}
						<a class="text-sm font-medium text-brand hover:underline {alvoToque}" href={`/processos/${p.id}`}>Abrir</a>
					</div>
				</li>
			{/each}
		</ul>

		<!-- Tablet e computador: a tabela rola dentro do quadro, com o nome do
		     processo preso à esquerda. O `relative` segura o .sr-only do cabeçalho
		     (position: absolute): sem ele, o texto escondido escapava do quadro e
		     alargava a página inteira. -->
		<div class="rolo relative overflow-x-auto max-md:hidden">
			<table class="w-full text-sm border-collapse">
				<thead>
					<tr class="border-b border-grey-200 text-left text-xs uppercase tracking-wide text-grey">
						<th scope="col" class="px-3 py-3 font-semibold">#</th>
						<th scope="col" class="sticky left-0 z-[1] bg-surface px-3 py-3 font-semibold shadow-[1px_0_0_var(--color-grey-200)]">Processo</th>
						<th scope="col" class="px-3 py-3 font-semibold">Secretaria</th>
						<th scope="col" class="px-3 py-3 font-semibold">Responsável</th>
						{#each PROCESSO_ETAPAS as e (e.key)}
							<!-- Sem nowrap: "Termo de Referência" quebra em duas linhas quando
							     falta espaço, em vez de empurrar a tabela para o lado. -->
							<th scope="col" class="px-2 py-3 font-semibold text-center leading-tight">{e.label}</th>
						{/each}
						<th scope="col" class="px-3 py-3 font-semibold">Prazo</th>
						<th scope="col" class="px-3 py-3 font-semibold">Situação</th>
						<th scope="col" class="px-3 py-3 font-semibold"><span class="sr-only">Ações</span></th>
					</tr>
				</thead>
				<tbody>
					{#each processos as p, i (p.id)}
						<tr
							class="group cursor-pointer border-b border-grey-200/60 last:border-0 hover:bg-bg"
							onclick={() => podeEditar(perms, 'processos') && (editando = p)}
						>
							<td class="px-3 py-3 text-grey">{i + 1}</td>
							<td class="sticky left-0 z-[1] min-w-44 bg-surface px-3 py-3 shadow-[1px_0_0_var(--color-grey-200)] group-hover:bg-bg">
								<div class="font-medium text-navy">{p.nome}</div>
								{#if p.numero}<div class="text-xs text-grey">{p.numero}</div>{/if}
							</td>
							<td class="px-3 py-3 whitespace-nowrap">{p.secretaria ?? '—'}</td>
							<td class="min-w-28 px-3 py-3">{p.responsavel ?? '—'}</td>
							{#each PROCESSO_ETAPAS as e (e.key)}
								{@const st = p.etapas?.[e.key] as EtapaStatus | undefined}
								{@const cel = etapaCelula(st)}
								<td class="px-2 py-3 text-center">
									<span
										class="inline-flex size-7 items-center justify-center rounded-md text-sm font-bold {cel.cls}"
										title={`${e.label}: ${etapaTexto(st)}`}
									><span aria-hidden="true">{cel.glyph}</span><span class="sr-only">{etapaTexto(st)}</span></span>
								</td>
							{/each}
							<td class="px-3 py-3 whitespace-nowrap tabular-nums">{fmtPrazo(p.prazo)}</td>
							<td class="px-3 py-3"><Badge tone={situacaoTone(p.situacao)}>{situacaoLabel(p.situacao)}</Badge></td>
							<td class="px-3 py-3 text-right">
								<a class="text-sm text-brand hover:underline {alvoToque}" href={`/processos/${p.id}`} onclick={(e) => e.stopPropagation()}>Abrir</a>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</Card>
{/if}

<Modal open={novoAberto} title="Novo processo" size="lg" onClose={() => (novoAberto = false)}>
	<ProcessoForm
		action="/processos/novo"
		submitLabel="Criar processo"
		processo={res?.values ?? null}
		error={res?.error ?? null}
		onCancel={() => (novoAberto = false)}
		onDone={aposCriar}
	/>
</Modal>

<Modal open={!!editando} title="Editar processo" size="lg" onClose={() => (editando = null)}>
	{#if editando}
		<ProcessoForm
			action={`/processos/${editando.id}?/update`}
			submitLabel="Salvar alterações"
			processo={res?.values ?? editando}
			error={res?.error ?? null}
			onCancel={() => (editando = null)}
			onDone={aposEditar}
		/>
	{/if}
</Modal>

<style>
	/* Sombra na borda direita enquanto há mais tabela para a direita (o mesmo
	   recurso da DataTable): o degradê "local" anda com o conteúdo e cobre a
	   sombra quando se chega ao fim. */
	.rolo {
		background:
			linear-gradient(to left, var(--color-surface) 35%, transparent) right center / 2.5rem 100% no-repeat local,
			radial-gradient(farthest-side at 100% 50%, rgba(16, 24, 40, 0.16), transparent) right center / 0.9rem 100%
				no-repeat scroll;
		overscroll-behavior-x: contain;
	}
</style>
