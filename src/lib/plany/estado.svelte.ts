// O estado do Plany no navegador. Na prévia (30/11/2026) ele nasce dos dados de exemplo e
// tudo o que se faz mexe só aqui: nada é gravado, e recarregar a página volta ao começo.
// Quando o banco entrar (Fase 1), estas ações viram chamadas ao servidor com os mesmos nomes.

import { gerarExemplo } from './exemplo';
import { PublicadorSimulado } from './publicadorSimulado';
import { diaEmBrasilia, deBrasilia, horaEmBrasilia } from './regras';
import type { ClientePlany, ContaSocial, Post, PostEvento, PostMidia, StatusPost, TipoEvento, TipoPost } from './tipos';

export type DadosDoPost = {
	cliente_id: string;
	conta_id: string;
	tipo: TipoPost;
	legenda: string;
	colaboradores: string[];
	texto_alternativo: string | null;
	capa_momento_ms: number | null;
	mostrar_no_feed: boolean;
	agendado_para: string | null;
	midias: PostMidia[];
};

export type AcaoDoPost = 'rascunho' | 'agendar' | 'publicar';

let seq = 0;
const novoId = (prefixo: string) => `${prefixo}-${Date.now().toString(36)}-${++seq}`;

class EstadoPlany {
	iniciado = $state(false);
	clientes = $state<ClientePlany[]>([]);
	contas = $state<ContaSocial[]>([]);
	posts = $state<Post[]>([]);
	eventos = $state<PostEvento[]>([]);
	usuario = $state<{ id: string; nome: string }>({ id: '', nome: 'Você' });
	/** O post com o histórico aberto no painel lateral. */
	historicoDe = $state<string | null>(null);

	comErro = $derived(this.posts.filter((p) => p.status === 'erro').length);

	iniciar(clientes: ClientePlany[], usuario: { id: string; nome: string }) {
		if (this.iniciado) return;
		const ex = gerarExemplo(clientes, new Date(), usuario);
		this.clientes = clientes;
		this.usuario = usuario;
		this.contas = ex.contas;
		this.posts = ex.posts;
		this.eventos = ex.eventos;
		this.iniciado = true;
	}

	cliente = (id: string) => this.clientes.find((c) => c.id === id);
	conta = (id: string) => this.contas.find((c) => c.id === id);
	post = (id: string) => this.posts.find((p) => p.id === id);
	eventosDo = (postId: string) =>
		this.eventos.filter((e) => e.post_id === postId).sort((a, b) => a.criado_em.localeCompare(b.criado_em));

	private registrar(post_id: string, evento: TipoEvento, detalhes: Record<string, unknown> = {}, robo = false) {
		this.eventos.push({
			id: novoId('ev'),
			post_id,
			evento,
			detalhes,
			usuario_id: robo ? null : this.usuario.id,
			usuario_nome: robo ? null : this.usuario.nome,
			criado_em: new Date().toISOString()
		});
	}

	/** Cria (sem id) ou edita um post. "publicar" agenda para agora e chama o robô. */
	salvar(dados: DadosDoPost, acao: AcaoDoPost, id?: string): Post {
		const agora = new Date().toISOString();
		const status: StatusPost = acao === 'rascunho' ? 'rascunho' : 'agendado';
		const agendado_para = acao === 'publicar' ? agora : dados.agendado_para;
		const existente = id ? this.post(id) : undefined;
		if (existente) {
			const horarioMudou = existente.agendado_para !== agendado_para;
			Object.assign(existente, { ...dados, agendado_para, status, erro_mensagem: null, erro_tecnico: null, atualizado_em: agora });
			if (status === 'agendado') existente.tentativas = 0;
			this.registrar(existente.id, status === 'agendado' && horarioMudou ? 'agendado' : 'editado', horarioMudou ? { para: agendado_para } : {});
			if (acao === 'publicar') this.rodarRobo(existente.id);
			return existente;
		}
		const post: Post = {
			id: novoId('post'),
			...dados,
			agendado_para,
			capa_url: null,
			status,
			tentativas: 0,
			proxima_tentativa_em: null,
			ig_media_id: null,
			link_publicado: null,
			erro_mensagem: null,
			erro_tecnico: null,
			criado_por: this.usuario.id,
			publicado_em: null,
			criado_em: agora,
			atualizado_em: agora
		};
		this.posts.push(post);
		this.registrar(post.id, 'criado');
		if (status === 'agendado') this.registrar(post.id, 'agendado', { para: agendado_para });
		if (acao === 'publicar') this.rodarRobo(post.id);
		return this.post(post.id)!;
	}

	duplicar(id: string): Post | null {
		const o = this.post(id);
		if (!o) return null;
		const { cliente_id, conta_id, tipo, legenda, colaboradores, texto_alternativo, capa_momento_ms, mostrar_no_feed, midias } = o;
		return this.salvar(
			{ cliente_id, conta_id, tipo, legenda, colaboradores: [...colaboradores], texto_alternativo, capa_momento_ms, mostrar_no_feed, agendado_para: null, midias: midias.map((m) => ({ ...m })) },
			'rascunho'
		);
	}

	cancelar(id: string) {
		const p = this.post(id);
		if (!p || p.status === 'publicando' || p.status === 'publicado') return;
		p.status = 'cancelado';
		this.registrar(id, 'cancelado');
	}

	publicarAgora(id: string) {
		const p = this.post(id);
		if (!p || p.status === 'publicando' || p.status === 'publicado') return;
		p.status = 'agendado';
		p.agendado_para = new Date().toISOString();
		p.erro_mensagem = null;
		this.registrar(id, 'agendado', { para: p.agendado_para, publicarAgora: true });
		this.rodarRobo(id);
	}

	/** Arrastar no calendário: muda o dia, mantém a hora. */
	remarcar(id: string, dia: string) {
		const p = this.post(id);
		if (!p?.agendado_para || p.status !== 'agendado') return;
		const novo = deBrasilia(dia, horaEmBrasilia(p.agendado_para));
		if (!novo || diaEmBrasilia(p.agendado_para) === dia) return;
		const antes = p.agendado_para;
		p.agendado_para = novo.toISOString();
		this.registrar(id, 'agendado', { de: antes, para: p.agendado_para });
	}

	adicionarConta(cliente_id: string, usuario: string): ContaSocial {
		const cliente = this.cliente(cliente_id);
		const conta: ContaSocial = {
			id: novoId('conta'),
			cliente_id,
			rede: 'instagram',
			modo: 'simulada',
			usuario: usuario.replace(/^@/, ''),
			nome_exibicao: cliente?.nome ?? null,
			foto_url: cliente?.logo_url ?? null,
			ig_user_id: null,
			token_expira_em: null,
			status: 'simulada',
			ultimo_erro: null,
			criado_em: new Date().toISOString()
		};
		this.contas.push(conta);
		return conta;
	}

	/** Na prévia o robô roda na hora, com o Publicador Simulado (2 s). */
	private async rodarRobo(id: string) {
		const p = this.post(id);
		const conta = p && this.conta(p.conta_id);
		if (!p || !conta) return;
		p.status = 'publicando';
		p.tentativas += 1;
		this.registrar(id, 'tentativa', { numero: p.tentativas }, true);
		const r = await new PublicadorSimulado().publicar($state.snapshot(p) as Post, [], $state.snapshot(conta) as ContaSocial);
		const atual = this.post(id);
		if (!atual) return;
		if (r.ok) {
			Object.assign(atual, { status: 'publicado', ig_media_id: r.mediaId, link_publicado: r.link, publicado_em: new Date().toISOString() });
			this.registrar(id, 'publicado', { link: r.link }, true);
		} else if (r.tipo === 'temporario' && atual.tentativas < 3) {
			const espera = [5, 15, 30][atual.tentativas - 1];
			Object.assign(atual, { status: 'agendado', proxima_tentativa_em: new Date(Date.now() + espera * 60_000).toISOString() });
			this.registrar(id, 'erro', { mensagem: `${r.mensagem} Nova tentativa em ${espera} min.` }, true);
		} else {
			Object.assign(atual, { status: 'erro', erro_mensagem: r.mensagem, erro_tecnico: r.tecnico ?? null });
			this.registrar(id, 'erro', { mensagem: r.mensagem }, true);
		}
	}
}

export const plany = new EstadoPlany();
