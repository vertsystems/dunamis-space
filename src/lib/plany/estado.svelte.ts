// O estado do Plany no navegador. Os dados vêm do banco pelo +layout.server.ts (contas e
// posts com as mídias, depends 'plany:dados'); cada ação grava pelo servidor
// (/dtools/plany/acoes) e recarrega. O histórico de um post é lido sob demanda, direto do
// banco, quando o painel abre.

import { invalidate } from '$app/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { deBrasilia, horaEmBrasilia, type Formato } from './regras';
import type { AcaoDoPost } from './validar';
import type { ClientePlany, ContaSocial, Post, PostEvento, PostMidia } from './tipos';

export type { AcaoDoPost };

export type DadosDoPlany = {
	clientes: ClientePlany[];
	contas: ContaSocial[];
	posts: Post[];
	usuario: { id: string; nome: string };
	podeEditar: boolean;
};

/**
 * O que a tela manda para gravar (as URLs públicas o servidor monta). Vai o formato, e não
 * o tipo: o tipo de cada post sai das mídias, e as datas vão à parte ($lib/plany/lote).
 */
export type PostParaGravar = {
	cliente_id: string;
	conta_id: string;
	formato: Formato;
	legenda: string;
	colaboradores: string[];
	texto_alternativo: string | null;
	capa_caminho: string | null;
	capa_momento_ms: number | null;
	mostrar_no_feed: boolean;
};

export type MidiaParaGravar = Pick<
	PostMidia,
	'id' | 'tipo' | 'caminho_arquivo' | 'miniatura_caminho' | 'largura' | 'altura' | 'duracao_seg' | 'tamanho_bytes' | 'formato'
>;

/** Erro que a pessoa precisa ler (vem do servidor já em português). */
export class ErroPlany extends Error {
	name = 'ErroPlany';
}

class EstadoPlany {
	iniciado = $state(false);
	clientes = $state.raw<ClientePlany[]>([]);
	contas = $state.raw<ContaSocial[]>([]);
	posts = $state.raw<Post[]>([]);
	/** Histórico por post, lido quando o painel abre. */
	eventos = $state<Record<string, PostEvento[]>>({});
	/** Sobe a cada recarga: o painel do histórico relê. */
	geracao = $state(0);
	usuario = $state<{ id: string; nome: string }>({ id: '', nome: 'Você' });
	podeEditar = $state(false);
	/** O post com o histórico aberto no painel lateral. */
	historicoDe = $state<string | null>(null);
	supabase: SupabaseClient | null = null;

	comErro = $derived(this.posts.filter((p) => p.status === 'erro').length);

	carregar(d: DadosDoPlany, supabase: SupabaseClient | null) {
		this.clientes = d.clientes;
		this.contas = d.contas;
		this.posts = d.posts;
		this.usuario = d.usuario;
		this.podeEditar = d.podeEditar;
		this.supabase = supabase;
		this.geracao += 1;
		this.iniciado = true;
	}

	cliente = (id: string) => this.clientes.find((c) => c.id === id);
	conta = (id: string) => this.contas.find((c) => c.id === id);
	post = (id: string) => this.posts.find((p) => p.id === id);
	eventosDo = (postId: string) => this.eventos[postId] ?? [];

	private async pedir(corpo: Record<string, unknown>): Promise<{ id: string; ids?: string[] }> {
		let r: Response;
		try {
			r = await fetch('/dtools/plany/acoes', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(corpo)
			});
		} catch {
			throw new ErroPlany('Sem conexão com o servidor. Confira a internet e tente de novo.');
		}
		const j = await r.json().catch(() => null);
		if (!r.ok) throw new ErroPlany(j?.message ?? 'Não deu para gravar. Tente de novo em instantes.');
		return j;
	}

	atualizar = () => invalidate('plany:dados');

	/**
	 * Grava o envio do editor e devolve os posts que ele virou: um por data e, no Story, um
	 * por mídia. Com id, o primeiro atualiza aquele post e os outros nascem novos.
	 * "publicar" não usa as datas: agenda para agora, e o robô pega em até 1 minuto.
	 * @param datas instantes em UTC (ISO)
	 */
	async salvar(modo: AcaoDoPost, post: PostParaGravar, midias: MidiaParaGravar[], datas: string[], id?: string): Promise<string[]> {
		const r = await this.pedir({ acao: 'salvar', modo, id: id ?? null, post, midias, datas });
		await this.atualizar();
		return r.ids ?? [r.id];
	}

	/** Cópia como rascunho, sem data, com as mesmas mídias. Devolve o id da cópia. */
	async duplicar(id: string): Promise<string> {
		const r = await this.pedir({ acao: 'duplicar', id });
		await this.atualizar();
		return r.id;
	}

	async cancelar(id: string) {
		await this.pedir({ acao: 'cancelar', id });
		await this.atualizar();
	}

	async publicarAgora(id: string) {
		await this.pedir({ acao: 'publicar_agora', id });
		await this.atualizar();
	}

	/** Arrastar no calendário: muda o dia, mantém a hora (de Brasília). */
	async remarcar(id: string, dia: string) {
		const p = this.post(id);
		if (!p?.agendado_para) return;
		const novo = deBrasilia(dia, horaEmBrasilia(p.agendado_para));
		if (!novo) return;
		await this.pedir({ acao: 'remarcar', id, para: novo.toISOString() });
		await this.atualizar();
	}

	async adicionarConta(cliente_id: string, usuario: string) {
		await this.pedir({ acao: 'adicionar_conta', cliente_id, usuario });
		await this.atualizar();
	}

	/** Lê o histórico do post (RLS 'ver'), com o nome de quem fez; vazio = o robô. */
	async carregarEventos(postId: string) {
		if (!this.supabase) return;
		const { data, error } = await this.supabase
			.from('plany_eventos')
			.select('id, post_id, evento, detalhes, usuario_id, criado_em, usuario:colaboradores!plany_eventos_usuario_id_fkey(nome)')
			.eq('post_id', postId)
			.order('criado_em');
		if (error) {
			console.error('Plany: histórico', error.message);
			return;
		}
		this.eventos[postId] = (data ?? []).map((e) => {
			const u = e.usuario as { nome?: string } | { nome?: string }[] | null;
			const nome = Array.isArray(u) ? u[0]?.nome : u?.nome;
			return {
				id: e.id,
				post_id: e.post_id,
				evento: e.evento as PostEvento['evento'],
				detalhes: (e.detalhes ?? {}) as Record<string, unknown>,
				usuario_id: e.usuario_id,
				usuario_nome: nome ?? (e.usuario_id ? 'Alguém da equipe' : null),
				criado_em: e.criado_em
			};
		});
	}
}

export const plany = new EstadoPlany();
