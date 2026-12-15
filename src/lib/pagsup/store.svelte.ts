// Pag's Up — store de estado (Svelte 5 runes) com persistência no Supabase.
// Carga assíncrona via db.fetchAll; mutations são otimistas (atualizam a UI na
// hora e persistem em segundo plano, com rollback + toast em caso de erro).
// A seleção de cliente fica em localStorage só por conveniência de UX.

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
	Provider,
	ScheduledService,
	Negotiation,
	ScheduledNegotiation,
	Client,
	Payment,
	PaymentDoc
} from './types';
import { SERVICE_CATEGORIES } from './types';
import { toast } from '$lib/toast.svelte';
import * as db from './db';
import { hojeISO } from '$lib/datas';
import { DOC_GENERO, DOC_ROTULO, novoCaminho, tipoSugerido } from './documentos';
import { naOrdemDaTela } from './ordem';

const K_CLIENT = 'pagsup_selected_client';

function uid(): string {
	return crypto.randomUUID();
}
function hoje(): string {
	return hojeISO();
}

/** Remove pontuação de CPF/CNPJ (mantém só dígitos/letras da chave). */
export function cleanDoc(v: string | undefined | null): string {
	return v ? v.replace(/[.\-/\\ ]/g, '') : '';
}

class PagsupStore {
	supabase: SupabaseClient | null = null;
	#ready = false;

	loading = $state(true);
	error = $state<string | null>(null);

	clients = $state<Client[]>([]);
	selectedClientId = $state<string>('');

	providers = $state<Provider[]>([]);
	scheduledServices = $state<ScheduledService[]>([]);
	negotiations = $state<Negotiation[]>([]);
	scheduledNegotiations = $state<ScheduledNegotiation[]>([]);
	/** Pagamentos já efetuados (histórico) — base da Planilha Mensal. */
	payments = $state<Payment[]>([]);
	/** NF/recibo e link público disponíveis (migration 0069 aplicada). */
	docsAtivos = $state(false);
	/** PDFs sendo compactados/enviados, por pagamento → etapa ("Compactando…"). */
	enviandoDoc = $state<Record<string, string>>({});

	// ---- Derivados filtrados pelo cliente selecionado ----------------------
	filteredProviders = $derived(this.providers.filter((p) => p.clientId === this.selectedClientId));
	filteredScheduledServices = $derived(
		this.scheduledServices.filter((s) => s.clientId === this.selectedClientId)
	);
	filteredNegotiations = $derived(
		this.negotiations.filter((n) => n.clientId === this.selectedClientId)
	);
	filteredScheduledNegotiations = $derived(
		this.scheduledNegotiations.filter((sn) => sn.clientId === this.selectedClientId)
	);
	/**
	 * Pagamentos do cliente selecionado.
	 *
	 * Faltava: a Planilha Mensal lia `payments` cru e mostrava o mês de TODOS os
	 * clientes. Com Lojas Mari sendo quem mais lança, escolher outro cliente
	 * continuava exibindo os pagamentos dela — parecia que o seletor não fazia
	 * efeito nessa tela.
	 */
	filteredPayments = $derived(this.payments.filter((p) => p.clientId === this.selectedClientId));

	/**
	 * Opções do select de serviço: as categorias fixas mais tudo que já está
	 * cadastrado. A lista fixa sozinha não dava conta — quem foi cadastrado como
	 * "Pintura Facial" ou "Rádios & Portais" abria o select sem a própria
	 * categoria e, ao salvar, trocava de serviço sem querer.
	 */
	serviceOptions = $derived.by(() => {
		const set = new Set<string>(SERVICE_CATEGORIES);
		for (const p of this.providers) if (p.service?.trim()) set.add(p.service.trim());
		return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR'));
	});

	get selectedClientName(): string {
		return this.clients.find((c) => c.id === this.selectedClientId)?.name ?? '';
	}

	// ---- Ciclo de vida -----------------------------------------------------
	async init(supabase: SupabaseClient) {
		if (this.#ready) return;
		this.#ready = true;
		this.supabase = supabase;
		await this.load();
	}

	async load() {
		if (!this.supabase) return;
		this.loading = true;
		this.error = null;
		try {
			const snap = await db.fetchAll(this.supabase);
			this.clients = snap.clients;
			this.providers = snap.providers;
			this.scheduledServices = snap.scheduledServices;
			this.negotiations = snap.negotiations;
			this.scheduledNegotiations = snap.scheduledNegotiations;
			this.payments = snap.payments;
			this.docsAtivos = snap.docsAtivos;

			const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(K_CLIENT) : null;
			this.selectedClientId =
				saved && this.clients.some((c) => c.id === saved) ? saved : (this.clients[0]?.id ?? '');
		} catch (e) {
			console.error('[pagsup] load', e);
			this.error = 'Não foi possível carregar os dados. Tente atualizar a página.';
		} finally {
			this.loading = false;
		}
	}

	/**
	 * Criações ainda em voo, por id. Cronograma e negociações agendadas têm FK
	 * obrigatória para o prestador/negociação: cadastrar e escalar no mesmo clique
	 * disparava os dois inserts em paralelo e, quando o filho chegava primeiro, o
	 * banco recusava por FK — o prestador ficava salvo e a escala sumia da tela.
	 */
	#emVoo = new Map<string, Promise<void>>();

	/** Executa a persistência em segundo plano; reverte + avisa se falhar. */
	#persist(action: () => Promise<void>, rollback: () => void, errMsg: string): Promise<void> {
		if (!this.supabase) return Promise.resolve();
		return action().catch((e) => {
			console.error('[pagsup]', errMsg, e);
			rollback();
			toast.error(errMsg);
		});
	}

	/** Marca a criação de `id` como em voo enquanto ela não termina. */
	#registrar(id: string, p: Promise<void>) {
		this.#emVoo.set(id, p);
		p.finally(() => {
			if (this.#emVoo.get(id) === p) this.#emVoo.delete(id);
		});
	}

	/** Espera o pai existir no banco antes de inserir quem depende dele. */
	async #esperarPai(id: string | undefined) {
		const pendente = id ? this.#emVoo.get(id) : undefined;
		if (pendente) await pendente;
	}

	// ---- Cliente -----------------------------------------------------------
	selectClient(id: string) {
		this.selectedClientId = id;
		if (typeof localStorage !== 'undefined') localStorage.setItem(K_CLIENT, id);
	}

	async addClient(nome: string): Promise<Client | null> {
		if (!this.supabase) return null;
		const trimmed = nome.trim();
		if (!trimmed) return null;
		try {
			const c = await db.insertClient(this.supabase, trimmed);
			this.clients = [...this.clients, c].sort((a, b) => a.name.localeCompare(b.name));
			this.selectClient(c.id);
			toast.success('Cliente adicionado');
			return c;
		} catch (e) {
			console.error('[pagsup] addClient', e);
			toast.error('Falha ao adicionar cliente.');
			return null;
		}
	}

	// ---- Prestadores -------------------------------------------------------
	addProvider(data: Omit<Provider, 'id' | 'clientId'>): Provider {
		const provider: Provider = {
			...data,
			cpf: cleanDoc(data.cpf),
			id: uid(),
			clientId: this.selectedClientId
		};
		this.providers = [...this.providers, provider];
		this.#registrar(
			provider.id,
			this.#persist(
				() => db.insertProvider(this.supabase!, provider),
				() => (this.providers = this.providers.filter((p) => p.id !== provider.id)),
				'Falha ao salvar prestador.'
			)
		);
		return provider;
	}

	/**
	 * Cadastra vários prestadores de uma vez (importação de planilha).
	 *
	 * Não é um laço de addProvider: aquele dispara um insert por prestador, e uma
	 * planilha de 80 linhas viraria 80 requisições — com a metade gravada se uma
	 * falhasse no meio. Aqui vai tudo num insert, e o rollback tira todos.
	 */
	addProviders(lista: Omit<Provider, 'id' | 'clientId'>[]): Provider[] {
		if (!lista.length) return [];
		const novos: Provider[] = lista.map((data) => ({
			...data,
			cpf: cleanDoc(data.cpf),
			id: uid(),
			clientId: this.selectedClientId
		}));
		const snapshot = this.providers;
		this.providers = [...this.providers, ...novos];
		// Registrados um a um pelo mesmo motivo do addProvider: importar e escalar
		// no mesmo minuto não pode esbarrar na FK do cronograma.
		const p = this.#persist(
			() => db.insertProviders(this.supabase!, novos),
			() => (this.providers = snapshot),
			'Falha ao importar os prestadores.'
		);
		for (const n of novos) this.#registrar(n.id, p);
		return novos;
	}

	updateProvider(id: string, patch: Partial<Provider>) {
		const snapshot = this.providers;
		const clean = patch.cpf !== undefined ? { ...patch, cpf: cleanDoc(patch.cpf) } : patch;
		this.providers = this.providers.map((p) => (p.id === id ? { ...p, ...clean } : p));
		this.#persist(
			() => db.updateProvider(this.supabase!, id, clean),
			() => (this.providers = snapshot),
			'Falha ao atualizar prestador.'
		);
	}

	deleteProvider(id: string) {
		const snapProviders = this.providers;
		const snapSchedule = this.scheduledServices;
		this.providers = this.providers.filter((p) => p.id !== id);
		this.scheduledServices = this.scheduledServices.filter((s) => s.providerId !== id);
		this.#persist(
			() => db.deleteProvider(this.supabase!, id),
			() => {
				this.providers = snapProviders;
				this.scheduledServices = snapSchedule;
			},
			'Falha ao excluir prestador.'
		);
	}

	// ---- Cronograma --------------------------------------------------------
	scheduleProvider(providerId: string, price: number | '' = '', notes = '') {
		const item: ScheduledService = {
			id: uid(),
			clientId: this.selectedClientId,
			providerId,
			date: hoje(),
			price,
			notes
		};
		this.scheduledServices = [...this.scheduledServices, item];
		this.#persist(
			async () => {
				await this.#esperarPai(providerId);
				await db.insertScheduled(this.supabase!, item);
			},
			() => (this.scheduledServices = this.scheduledServices.filter((s) => s.id !== item.id)),
			'Falha ao escalar prestador.'
		);
	}

	updateScheduled(id: string, patch: Partial<Pick<ScheduledService, 'price' | 'notes'>>) {
		const snapshot = this.scheduledServices;
		this.scheduledServices = this.scheduledServices.map((s) => (s.id === id ? { ...s, ...patch } : s));
		this.#persist(
			() => db.updateScheduled(this.supabase!, id, patch),
			() => (this.scheduledServices = snapshot),
			'Falha ao atualizar item.'
		);
	}

	deleteScheduled(id: string) {
		const snapshot = this.scheduledServices;
		this.scheduledServices = this.scheduledServices.filter((s) => s.id !== id);
		this.#persist(
			() => db.deleteScheduled(this.supabase!, id),
			() => (this.scheduledServices = snapshot),
			'Falha ao remover item.'
		);
	}

	/**
	 * Finaliza o cronograma do cliente: cada item vira um pagamento no histórico
	 * (é isso que a Planilha Mensal soma no fim do mês) e o cronograma é limpo.
	 * Antes os itens eram simplesmente apagados e o mês ficava sem rastro.
	 */
	clearScheduleForCurrentClient(dataPagamento?: string) {
		const cid = this.selectedClientId;
		const data = dataPagamento || hoje();
		// Na ordem em que o Cronograma mostra: é nela que o banco numera o lote.
		const doCliente = naOrdemDaTela(
			this.scheduledServices.filter((s) => s.clientId === cid),
			(s) => this.providers.find((p) => p.id === s.providerId)?.service ?? ''
		);

		const novos: Payment[] = doCliente.map((s) => {
			const prov = this.providers.find((p) => p.id === s.providerId);
			return {
				id: uid(),
				clientId: cid,
				providerId: s.providerId,
				// Congelado no ato: editar o cadastro depois não reescreve o passado.
				providerName: prov?.name ?? '(prestador removido)',
				service: prov?.service ?? '',
				region: prov?.region ?? '',
				value: Number(s.price) || 0,
				date: data,
				notes: s.notes ?? '',
				lj: prov?.lj ?? ''
			};
		});

		const snapSchedule = this.scheduledServices;
		const snapPayments = this.payments;
		this.payments = [...novos, ...this.payments];
		this.scheduledServices = this.scheduledServices.filter((s) => s.clientId !== cid);

		this.#persist(
			async () => {
				// pagsup_pagamentos.prestador_id também referencia o prestador: quem foi
				// cadastrado agora pode não ter chegado ao banco ainda.
				await Promise.all(
					[...new Set(doCliente.map((s) => s.providerId))].map((id) => this.#esperarPai(id))
				);
				await db.insertPayments(this.supabase!, novos);
				await db.clearScheduledForClient(this.supabase!, cid);
			},
			() => {
				this.scheduledServices = snapSchedule;
				this.payments = snapPayments;
			},
			'Falha ao finalizar cronograma.'
		);
		return novos.length;
	}

	// ---- Pagamentos (Planilha Mensal) --------------------------------------

	/** Lança um pagamento avulso — o que foi pago antes ou esquecido de registrar. */
	addPayment(data: Omit<Payment, 'id'>): Payment {
		const item: Payment = { ...data, id: uid() };
		const snapshot = this.payments;
		this.payments = [item, ...this.payments];
		// Registrado como em voo: anexar a NF logo depois de lançar faria o
		// update do documento chegar antes do insert do pagamento.
		this.#registrar(
			item.id,
			this.#persist(
				async () => {
					await this.#esperarPai(item.providerId ?? undefined);
					await db.insertPayments(this.supabase!, [item]);
				},
				() => (this.payments = snapshot),
				'Falha ao registrar o pagamento.'
			)
		);
		return item;
	}

	updatePayment(id: string, patch: Partial<Payment>) {
		const snapshot = this.payments;
		this.payments = this.payments.map((p) => (p.id === id ? { ...p, ...patch } : p));
		this.#persist(
			() => db.updatePayment(this.supabase!, id, patch),
			() => (this.payments = snapshot),
			'Falha ao salvar o pagamento.'
		);
	}

	deletePayment(id: string) {
		const snapshot = this.payments;
		const arquivo = this.payments.find((p) => p.id === id)?.doc?.arquivo;
		this.payments = this.payments.filter((p) => p.id !== id);
		this.#persist(
			async () => {
				await db.deletePayment(this.supabase!, id);
				// O PDF vai junto. Se a remoção falhar, a faxina pega o órfão depois.
				if (arquivo) await db.removerArquivos(this.supabase!, [arquivo]).catch(console.error);
			},
			() => (this.payments = snapshot),
			'Falha ao excluir o pagamento.'
		);
	}

	// ---- NF / recibo do pagamento ------------------------------------------

	#trocarDoc(id: string, doc: PaymentDoc | null) {
		this.payments = this.payments.map((p) => (p.id === id ? { ...p, doc } : p));
	}

	#etapaDoc(id: string, etapa: string | null) {
		const { [id]: _, ...resto } = this.enviandoDoc;
		this.enviandoDoc = etapa ? { ...resto, [id]: etapa } : resto;
	}

	/**
	 * Compacta o PDF (até 250 KB, ver compactarPdf.ts), sobe e liga ao pagamento.
	 * Não é otimista como o resto do store: até o arquivo chegar ao Storage não há
	 * o que mostrar. Se o pagamento já tinha PDF, o novo substitui o antigo.
	 */
	async anexarDocumento(id: string, arquivo: File): Promise<void> {
		const sb = this.supabase;
		const p = this.payments.find((x) => x.id === id);
		if (!sb || !p || this.enviandoDoc[id]) return;

		this.#etapaDoc(id, 'Compactando…');
		let caminho = '';
		try {
			// Import sob demanda: pdf.js e pdf-lib só descem quando alguém anexa.
			const { compactarPdf, formatarBytes } = await import('./compactarPdf');
			const r = await compactarPdf(new Uint8Array(await arquivo.arrayBuffer()), {
				onEtapa: (e) => this.#etapaDoc(id, e)
			});

			this.#etapaDoc(id, 'Enviando…');
			caminho = novoCaminho();
			await db.uploadDocumento(sb, caminho, r.bytes);

			const atual = this.payments.find((x) => x.id === id);
			const prestador = this.providers.find((pr) => pr.id === p.providerId);
			const doc: PaymentDoc = {
				// Substituir o PDF mantém o tipo que alguém já corrigiu à mão.
				tipo: atual?.doc?.tipo ?? tipoSugerido(prestador?.cpf),
				arquivo: caminho,
				nome: arquivo.name,
				bytes: r.bytes.length,
				enviadoEm: new Date().toISOString(),
				apagadoEm: null
			};
			await this.#esperarPai(id);
			await db.salvarDocumento(sb, id, doc);
			caminho = ''; // a partir daqui o arquivo tem dono

			const antigo = atual?.doc?.arquivo;
			this.#trocarDoc(id, doc);
			if (antigo) db.removerArquivos(sb, [antigo]).catch(console.error);

			const reduziu = r.original > r.bytes.length ? ` (era ${formatarBytes(r.original)})` : '';
			toast.success(
				`${DOC_ROTULO[doc.tipo]} de ${p.providerName} anexad${DOC_GENERO[doc.tipo]} · ${formatarBytes(r.bytes.length)}${reduziu}`
			);
		} catch (e) {
			console.error('[pagsup] anexarDocumento', e);
			// Subiu mas não ficou ligado ao pagamento: não deixa o arquivo solto.
			if (caminho) db.removerArquivos(sb, [caminho]).catch(console.error);
			toast.error(
				e instanceof Error && e.name === 'ErroDocumento' ? e.message : 'Não foi possível anexar o PDF.'
			);
		} finally {
			this.#etapaDoc(id, null);
		}
	}

	/** NF ⇄ Recibo — o palpite do envio vem do CPF/CNPJ e pode errar. */
	trocarTipoDocumento(id: string) {
		const doc = this.payments.find((p) => p.id === id)?.doc;
		if (!doc) return;
		const novo: PaymentDoc = { ...doc, tipo: doc.tipo === 'nf' ? 'recibo' : 'nf' };
		this.#trocarDoc(id, novo);
		this.#persist(
			() => db.salvarDocumento(this.supabase!, id, novo),
			() => this.#trocarDoc(id, doc),
			'Falha ao trocar o tipo do documento.'
		);
	}

	/** Tira o PDF do pagamento, que volta a ficar pendente. */
	removerDocumento(id: string) {
		const doc = this.payments.find((p) => p.id === id)?.doc;
		if (!doc) return;
		this.#trocarDoc(id, null);
		this.#persist(
			async () => {
				await db.salvarDocumento(this.supabase!, id, null);
				if (doc.arquivo) await db.removerArquivos(this.supabase!, [doc.arquivo]).catch(console.error);
			},
			() => this.#trocarDoc(id, doc),
			'Falha ao remover o documento.'
		);
	}

	// ---- Link público do financeiro ----------------------------------------

	#trocarToken(clientId: string, token: string | null) {
		this.clients = this.clients.map((c) => (c.id === clientId ? { ...c, publicToken: token } : c));
	}

	/** Gera um link novo — o anterior, se havia, para de funcionar. */
	ligarLinkPublico(clientId: string): string {
		const antes = this.clients.find((c) => c.id === clientId)?.publicToken ?? null;
		const token = uid();
		this.#trocarToken(clientId, token);
		this.#persist(
			() => db.setTokenPublico(this.supabase!, clientId, token),
			() => this.#trocarToken(clientId, antes),
			'Falha ao gerar o link.'
		);
		return token;
	}

	desligarLinkPublico(clientId: string) {
		const antes = this.clients.find((c) => c.id === clientId)?.publicToken ?? null;
		this.#trocarToken(clientId, null);
		this.#persist(
			() => db.setTokenPublico(this.supabase!, clientId, null),
			() => this.#trocarToken(clientId, antes),
			'Falha ao desligar o link.'
		);
	}

	// ---- Negociações -------------------------------------------------------
	addNegotiation(data: Omit<Negotiation, 'id' | 'clientId'>): Negotiation {
		const negotiation: Negotiation = { ...data, id: uid(), clientId: this.selectedClientId };
		this.negotiations = [...this.negotiations, negotiation];
		this.#registrar(
			negotiation.id,
			this.#persist(
				() => db.insertNegotiation(this.supabase!, negotiation),
				() => (this.negotiations = this.negotiations.filter((n) => n.id !== negotiation.id)),
				'Falha ao salvar negociação.'
			)
		);
		return negotiation;
	}

	/**
	 * Tira um serviço mensal do cadastro. Sem isto a lista de fixos só crescia:
	 * o que entrava uma vez ficava "padrão" para sempre.
	 */
	deleteNegotiation(id: string) {
		const snapNeg = this.negotiations;
		const snapSched = this.scheduledNegotiations;
		this.negotiations = this.negotiations.filter((n) => n.id !== id);
		this.scheduledNegotiations = this.scheduledNegotiations.filter((s) => s.negotiationId !== id);
		this.#persist(
			() => db.deleteNegotiation(this.supabase!, id),
			() => {
				this.negotiations = snapNeg;
				this.scheduledNegotiations = snapSched;
			},
			'Falha ao remover a negociação.'
		);
	}

	scheduleNegotiation(negotiationId: string, price: number | '', notes = '') {
		const item: ScheduledNegotiation = {
			id: uid(),
			clientId: this.selectedClientId,
			negotiationId,
			date: hoje(),
			price,
			notes
		};
		this.scheduledNegotiations = [...this.scheduledNegotiations, item];
		this.#persist(
			async () => {
				await this.#esperarPai(negotiationId);
				await db.insertScheduledNeg(this.supabase!, item);
			},
			() =>
				(this.scheduledNegotiations = this.scheduledNegotiations.filter((s) => s.id !== item.id)),
			'Falha ao escalar negociação.'
		);
	}

	updateScheduledNeg(id: string, patch: Partial<Pick<ScheduledNegotiation, 'price' | 'notes'>>) {
		const snapshot = this.scheduledNegotiations;
		this.scheduledNegotiations = this.scheduledNegotiations.map((s) =>
			s.id === id ? { ...s, ...patch } : s
		);
		this.#persist(
			() => db.updateScheduledNeg(this.supabase!, id, patch),
			() => (this.scheduledNegotiations = snapshot),
			'Falha ao atualizar negociação.'
		);
	}

	removeScheduledNeg(id: string) {
		const snapshot = this.scheduledNegotiations;
		this.scheduledNegotiations = this.scheduledNegotiations.filter((s) => s.id !== id);
		this.#persist(
			() => db.deleteScheduledNeg(this.supabase!, id),
			() => (this.scheduledNegotiations = snapshot),
			'Falha ao remover negociação.'
		);
	}

	/**
	 * Fecha o mês das negociações: cada linha escalada vira um pagamento no
	 * histórico (Planilha Mensal) e a lista CONTINUA — são serviços fixos, que se
	 * repetem todo mês. Antes daqui a lista era apagada e o dia 01 começava com
	 * o trabalho de re-adicionar tudo à mão.
	 *
	 * O mês fechado fica carimbado em cada linha: sem isso, nada impediria lançar
	 * o mesmo mês duas vezes (antes, a lista vazia é que era a proteção). Só entra
	 * quem ainda não foi fechado neste mês — assim, fechar de novo depois de
	 * incluir um serviço novo lança apenas o que faltava.
	 */
	closeNegotiationsMonth(): number {
		const cid = this.selectedClientId;
		const data = hoje();
		const mes = data.slice(0, 7);
		const escaladas = this.scheduledNegotiations.filter(
			(s) => s.clientId === cid && s.closedMonth !== mes
		);
		if (!escaladas.length) return 0;

		const novos: Payment[] = escaladas.map((s) => {
			const neg = this.negotiations.find((n) => n.id === s.negotiationId);
			return {
				id: uid(),
				clientId: cid,
				providerId: null,
				// Congelado no ato, igual ao cronograma: mexer no cadastro depois não
				// pode reescrever um mês já prestado.
				providerName: neg?.company ?? '(negociação removida)',
				service: neg?.service ?? '',
				region: neg?.region ?? '',
				value: Number(s.price) || 0,
				date: data,
				notes: s.notes ?? '',
				lj: ''
			};
		});

		const ids = new Set(escaladas.map((s) => s.id));
		const snapPayments = this.payments;
		const snapSched = this.scheduledNegotiations;
		this.payments = [...novos, ...this.payments];
		this.scheduledNegotiations = this.scheduledNegotiations.map((s) =>
			ids.has(s.id) ? { ...s, closedMonth: mes } : s
		);

		this.#persist(
			async () => {
				await db.insertPayments(this.supabase!, novos);
				await db.markScheduledNegClosed(this.supabase!, [...ids], mes);
			},
			() => {
				this.payments = snapPayments;
				this.scheduledNegotiations = snapSched;
			},
			'Falha ao fechar o mês das negociações.'
		);
		return novos.length;
	}
}

export const pagsup = new PagsupStore();
