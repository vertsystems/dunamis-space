<script lang="ts">
	import { CONTEUDO_TIPO, CONTEUDO_STATUS_GRUPOS, CONTEUDO_STATUS_PADRAO, CONTEUDO_REDE } from '$lib/conteudo';
	import { Button, Input, Select, Textarea, Checkbox, FormShell } from '$lib/components/ui';
	import ResponsavelPicker from '$lib/components/ResponsavelPicker.svelte';
	import Icon from '$lib/components/Icon.svelte';

	let {
		conteudo = null,
		clientes = [],
		colaboradores = [],
		campanhas = [],
		error = null,
		submitLabel = 'Salvar',
		action = '',
		onCancel,
		onDone,
		onDelete
	}: {
		conteudo?: Record<string, any> | null;
		clientes?: { id: string; nome: string }[];
		colaboradores?: { id: string; nome: string }[];
		/** Nomes de campanha já usados, para o autocomplete. */
		campanhas?: string[];
		error?: string | null;
		submitLabel?: string;
		action?: string;
		/** Modo modal: chamado ao cancelar (em vez de navegar). */
		onCancel?: () => void;
		/** Modo modal: chamado ao salvar com sucesso (em vez de navegar/recarregar). */
		onDone?: () => void;
		/** Se fornecido, mostra o botão "Excluir conteúdo" (edição). */
		onDelete?: () => void;
	} = $props();

	const v = (k: string) => conteudo?.[k] ?? '';

	// Grade de horários selecionáveis (30 em 30 min) — publicar é "só selecionar".
	const HORAS = Array.from({ length: 48 }, (_, i) => {
		const h = Math.floor(i / 2);
		const m = i % 2 === 0 ? '00' : '30';
		return `${String(h).padStart(2, '0')}:${m}`;
	});

	// Renderiza o instante armazenado (UTC) como data/hora LOCAL, reativo a `conteudo`
	// (ex.: revalidação após erro). A recombinação p/ UTC acontece no cliente, dentro
	// do use:enhance (o fuso do servidor Vercel é UTC).
	const dataPubLocal = $derived.by(() => {
		if (!conteudo?.data_publicacao) return '';
		const d = new Date(conteudo.data_publicacao);
		if (isNaN(d.getTime())) return '';
		return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
	});
	const dataParte = $derived(dataPubLocal ? dataPubLocal.slice(0, 10) : '');
	const horaParte = $derived(dataPubLocal ? dataPubLocal.slice(11, 16) : '');
	// Garante que um horário fora da grade (ex.: 09:17 de um post antigo) apareça na lista.
	const horasOpcoes = $derived(
		horaParte && !HORAS.includes(horaParte) ? [...HORAS, horaParte].sort() : HORAS
	);

	/** Combina data + hora (local) em um instante UTC antes de enviar. */
	function combinarDataHora(formData: FormData) {
		const d = formData.get('_data');
		const h = formData.get('_hora');
		formData.delete('_data');
		formData.delete('_hora');
		if (typeof d === 'string' && d) {
			const hora = typeof h === 'string' && h ? h : '09:00';
			const dt = new Date(`${d}T${hora}`);
			formData.set('data_publicacao', isNaN(dt.getTime()) ? '' : dt.toISOString());
		} else {
			formData.set('data_publicacao', '');
		}
	}
</script>

<!-- Só entra no rodapé na edição (quem abriu o form passou o onDelete).
     No celular vira só a lixeira: com o texto inteiro, os três botões não cabiam
     na folha de 390px e o "Salvar alterações" saía cortado. -->
{#snippet botaoExcluir()}
	<Button
		variant="danger"
		type="button"
		onclick={() => onDelete?.()}
		aria-label="Excluir conteúdo"
		title="Excluir conteúdo"
		class="max-sm:px-3"
	>
		<Icon name="trash" size={16} class="sm:hidden" /><span class="max-sm:hidden">Excluir conteúdo</span>
	</Button>
{/snippet}

<!-- Opções em pílula (Tipo, Redes): o rótulo inteiro é o alvo; no toque ele
     tem 44px de altura. -->
{#snippet pilulas(legenda: string, nome: string, opcoes: readonly { value: string; label: string }[], marcados: string[])}
	<fieldset class="md:col-span-12">
		<legend class="mb-1.5 block text-sm font-medium text-navy">{legenda}</legend>
		<div class="flex flex-wrap gap-1.5">
			{#each opcoes as o (o.value)}
				<label class="cursor-pointer">
					<input
						type="checkbox"
						name={nome}
						value={o.value}
						checked={marcados.includes(o.value)}
						class="peer sr-only"
					/>
					<span
						class="inline-flex items-center rounded-full bg-bg px-3.5 py-1.5 text-sm font-medium text-slate transition-colors hover:bg-grey-200/70 peer-checked:bg-brand peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand/30 pointer-coarse:min-h-11 pointer-coarse:px-4"
						>{o.label}</span
					>
				</label>
			{/each}
		</div>
	</fieldset>
{/snippet}

<FormShell
	{action}
	{error}
	{submitLabel}
	{onCancel}
	{onDone}
	cancelHref="/calendario"
	prepararEnvio={combinarDataHora}
	acoes={onDelete ? botaoExcluir : undefined}
>
	<div class="grid grid-cols-1 md:grid-cols-12 gap-4">
		<Select label="Cliente *" name="cliente_id" required value={conteudo?.cliente_id ?? ''} wrapperClass="md:col-span-4">
			<option value="" disabled>Selecione um cliente</option>
			{#each clientes as c (c.id)}<option value={c.id}>{c.nome}</option>{/each}
		</Select>
		<Input
			label="Campanha"
			name="campanha"
			value={v('campanha')}
			list="lista-campanhas"
			autocomplete="off"
			placeholder="Nome da campanha"
			wrapperClass="md:col-span-4"
		/>
		<datalist id="lista-campanhas">
			{#each campanhas as nome (nome)}<option value={nome}></option>{/each}
		</datalist>
		<Select label="Status" name="status" value={conteudo?.status ?? CONTEUDO_STATUS_PADRAO} wrapperClass="md:col-span-4">
			{#each CONTEUDO_STATUS_GRUPOS as g (g.grupo)}
				<optgroup label={g.grupo}>
					{#each g.itens as s (s.value)}<option value={s.value}>{s.label}</option>{/each}
				</optgroup>
			{/each}
		</Select>

		<Input label="Título" name="titulo" value={v('titulo')} wrapperClass="md:col-span-6" />
		<Input label="Data de publicação" type="date" name="_data" value={dataParte} wrapperClass="md:col-span-4" />
		<Select label="Horário" name="_hora" value={horaParte} wrapperClass="md:col-span-2">
			<option value="">--:--</option>
			{#each horasOpcoes as hora (hora)}<option value={hora}>{hora}</option>{/each}
		</Select>

		{@render pilulas(
			'Tipo',
			'tipos',
			CONTEUDO_TIPO,
			conteudo?.tipos ?? (conteudo?.tipo ? [conteudo.tipo] : ['feed'])
		)}

		{@render pilulas('Redes sociais', 'redes', CONTEUDO_REDE, conteudo?.redes ?? [])}

		<ResponsavelPicker {colaboradores} value={conteudo?.responsavel_id ?? null} wrapperClass="md:col-span-12" />
		<!-- inputmode e não type="url": teclado de endereço no celular sem passar a
		     recusar o que já se cola hoje (link sem https://). -->
		<Input
			label="URL da arte"
			name="arte_url"
			value={v('arte_url')}
			placeholder="link do Drive/imagem"
			inputmode="url"
			autocomplete="off"
			wrapperClass="md:col-span-4"
		/>

		<Textarea label="Legenda" name="legenda" rows={4} value={v('legenda')} wrapperClass="md:col-span-12" />

		<div class="md:col-span-12">
			<Checkbox label="Postado manualmente" name="publicado_manual" checked={!!conteudo?.publicado_manual} />
		</div>
	</div>
</FormShell>
