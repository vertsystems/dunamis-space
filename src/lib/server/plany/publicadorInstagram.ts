// Plany — Publicador Instagram (Fase 2): publica de verdade, pela Graph API da Meta.
//
// Publicar no Instagram pela API são três passos:
//   1. criar o container (POST /{ig}/media) com o link público da mídia e a legenda.
//      Carrossel: um container por mídia (os filhos) e depois o que junta todos;
//   2. esperar o container ficar pronto (status_code FINISHED). Foto fica na hora; vídeo
//      pode levar minutos;
//   3. publicar (POST /{ig}/media_publish) e buscar o link do post.
//
// A rodada do robô tem 60 s. Se o vídeo não ficar pronto até o prazo, o ID do container fica
// gravado no post (ig_container_id) e a falha é temporária: na próxima tentativa (5, 15 e
// 30 min depois) o publicador confere o mesmo container em vez de mandar o vídeo de novo.
// Chave inválida ou permissão tirada marcam a conta como sem conexão, para a tela avisar.

import { classificarErro, linkDoPost, montarContainers, type StatusContainer } from '$lib/plany/instagram';
import type { ContaSocial, Post, PostMidia, Publicador, ResultadoPublicacao } from '$lib/plany/tipos';
import { chamarGraph, type Busca, type RespostaGraph } from './graph';

export type DependenciasDoPublicador = {
	/** A chave da conta, já aberta. null = não há chave guardada (ou não abre). */
	lerChave(contaId: string): Promise<string | null>;
	/** Grava (ou limpa) o container do post, para a próxima tentativa reaproveitar. */
	guardarContainer(postId: string, containerId: string | null): Promise<void>;
	/** A chave não serve mais: a conta vai para "Erro" com a mensagem. */
	perdeuConexao(contaId: string, mensagem: string): Promise<void>;
	busca?: Busca;
	esperar?: (ms: number) => Promise<void>;
	agora?: () => number;
	/** Quanto esperar o container ficar pronto nesta rodada. */
	prazoMs?: number;
	intervaloMs?: number;
};

export const PRAZO_MS = 30_000;
export const INTERVALO_MS = 3_000;

type Falha = Extract<ResultadoPublicacao, { ok: false }>;
type Pronto = { pronto: true } | { pronto: false; falha: Falha };

const definitivo = (mensagem: string, tecnico?: string): Falha => ({ ok: false, tipo: 'definitivo', mensagem, tecnico });

export class PublicadorInstagram implements Publicador {
	private busca: Busca;
	private esperar: (ms: number) => Promise<void>;
	private agora: () => number;

	constructor(private d: DependenciasDoPublicador) {
		this.busca = d.busca ?? fetch;
		this.esperar = d.esperar ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
		this.agora = d.agora ?? Date.now;
	}

	async publicar(post: Post, midias: PostMidia[], conta: ContaSocial): Promise<ResultadoPublicacao> {
		const usuario = conta.usuario;
		const ig = conta.ig_user_id;
		if (conta.modo !== 'real' || !ig)
			return definitivo(`@${usuario} não está conectada ao Instagram. Conecte a conta em Contas e agende de novo.`, 'conta sem ig_user_id');
		if (!midias.length) return definitivo('O post está sem mídia. Edite, suba o arquivo e agende de novo.', 'post sem mídia');

		const chave = await this.d.lerChave(conta.id);
		if (!chave) {
			const mensagem = `A chave de @${usuario} não está guardada no Plany. Reconecte a conta em Contas e agende de novo.`;
			await this.d.perdeuConexao(conta.id, mensagem);
			return definitivo(mensagem, 'sem chave em plany_contas_chaves (ou não abriu com a CHAVE_CRIPTOGRAFIA_TOKENS)');
		}

		const falhou = async (r: Extract<RespostaGraph<unknown>, { ok: false }>, etapa: string): Promise<Falha> => {
			const c = classificarErro(r.erro, r.http, usuario);
			if (c.perdeuConexao) await this.d.perdeuConexao(conta.id, c.mensagem);
			return { ok: false, tipo: c.tipo, mensagem: c.mensagem, tecnico: `${etapa}: ${c.tecnico}` };
		};
		const prazo = this.agora() + (this.d.prazoMs ?? PRAZO_MS);

		// 1. O container de uma tentativa anterior, se ainda servir.
		let container = post.ig_container_id;
		if (container) {
			const s = await this.statusDo(container, chave);
			if (!s.ok) {
				// Sem saber se o anterior já saiu, não cria outro (seria post duplicado): tenta depois.
				// Só um container que a Meta não reconhece mais (erro definitivo) é refeito.
				const c = classificarErro(s.erro, s.http, usuario);
				if (c.perdeuConexao || c.tipo === 'temporario') return falhou(s, 'status do container anterior');
				container = null;
			} else if (s.dados.status_code === 'PUBLISHED') {
				// A tentativa anterior publicou e caiu antes de gravar: não publica de novo.
				return { ok: true, mediaId: container, link: linkDoPost(null, usuario) };
			} else if (s.dados.status_code !== 'FINISHED' && s.dados.status_code !== 'IN_PROGRESS') {
				container = null;
			}
			if (!container) await this.d.guardarContainer(post.id, null);
		}

		// 2. Cria o container (no carrossel, os filhos primeiro).
		if (!container) {
			const { filhos, principal } = montarContainers(post, midias);
			const parametros = { ...principal };
			if (filhos.length) {
				const ids: string[] = [];
				for (const filho of filhos) {
					const r = await chamarGraph<{ id?: string }>(this.busca, 'POST', `${ig}/media`, chave, filho);
					if (!r.ok) return falhou(r, `mídia ${ids.length + 1} do carrossel`);
					if (!r.dados.id) return definitivo('O Instagram não devolveu o item do carrossel. Agende de novo.', 'container filho sem id');
					ids.push(r.dados.id);
				}
				for (const [i, id] of ids.entries()) {
					const p = await this.ficarPronto(id, chave, prazo, usuario, `mídia ${i + 1} do carrossel`);
					if (!p.pronto) return p.falha;
				}
				parametros.children = ids.join(',');
			}
			const r = await chamarGraph<{ id?: string }>(this.busca, 'POST', `${ig}/media`, chave, parametros);
			if (!r.ok) return falhou(r, 'criar o post');
			if (!r.dados.id) return definitivo('O Instagram não devolveu o post criado. Agende de novo.', 'container sem id');
			container = r.dados.id;
			await this.d.guardarContainer(post.id, container);
		}

		// 3. Espera ficar pronto e publica.
		const p = await this.ficarPronto(container, chave, prazo, usuario, 'preparar o post');
		if (!p.pronto) {
			if (p.falha.tipo === 'definitivo') await this.d.guardarContainer(post.id, null);
			return p.falha;
		}
		const pub = await chamarGraph<{ id?: string }>(this.busca, 'POST', `${ig}/media_publish`, chave, { creation_id: container });
		if (!pub.ok) return falhou(pub, 'publicar');
		const mediaId = pub.dados.id;
		if (!mediaId) return definitivo('O Instagram não confirmou a publicação. Confira o perfil antes de agendar de novo.', 'media_publish sem id');

		const link = await chamarGraph<{ permalink?: string }>(this.busca, 'GET', mediaId, chave, { fields: 'permalink' });
		return { ok: true, mediaId, link: linkDoPost(link.ok ? link.dados.permalink : null, usuario) };
	}

	private statusDo(container: string, chave: string) {
		return chamarGraph<{ status_code?: StatusContainer; status?: string }>(this.busca, 'GET', container, chave, { fields: 'status_code,status' });
	}

	/** Confere o container até FINISHED, ERROR ou o prazo. */
	private async ficarPronto(container: string, chave: string, prazo: number, usuario: string, etapa: string): Promise<Pronto> {
		for (;;) {
			const s = await this.statusDo(container, chave);
			if (!s.ok) {
				const c = classificarErro(s.erro, s.http, usuario);
				if (c.perdeuConexao || c.tipo === 'definitivo') return { pronto: false, falha: { ok: false, tipo: c.tipo, mensagem: c.mensagem, tecnico: `${etapa}: ${c.tecnico}` } };
			} else {
				const st = s.dados.status_code;
				if (st === 'FINISHED') return { pronto: true };
				if (st === 'ERROR' || st === 'EXPIRED')
					return {
						pronto: false,
						falha: definitivo(
							'O Instagram não aceitou a mídia deste post (formato, tamanho ou duração). Troque o arquivo e agende de novo.',
							`${etapa}: container ${st}${s.dados.status ? ` · ${s.dados.status}` : ''}`
						)
					};
			}
			if (this.agora() + (this.d.intervaloMs ?? INTERVALO_MS) > prazo)
				return {
					pronto: false,
					falha: {
						ok: false,
						tipo: 'temporario',
						mensagem: 'O Instagram ainda está preparando a mídia. O robô confere de novo sozinho.',
						tecnico: `${etapa}: container ${container} ainda em ${s.ok ? (s.dados.status_code ?? '?') : 'erro de rede'}`
					}
				};
			await this.esperar(this.d.intervaloMs ?? INTERVALO_MS);
		}
	}
}
