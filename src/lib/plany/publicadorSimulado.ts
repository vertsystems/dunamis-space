// Publicador Simulado (Fase 1 do roteiro): finge publicar, para testar o painel inteiro sem
// tocar no Instagram. Nunca chama endereço nenhum de fora.
//   #teste-erro            na legenda → falha temporária (o robô tenta de novo)
//   #teste-erro-definitivo na legenda → falha definitiva (vai direto para Erro)

import type { ContaSocial, Post, PostMidia, Publicador, ResultadoPublicacao } from './tipos';

export const ESPERA_MS = 2000;

export function resultadoSimulado(post: Pick<Post, 'id' | 'legenda'>): ResultadoPublicacao {
	if (/#teste-erro-definitivo\b/.test(post.legenda))
		return { ok: false, tipo: 'definitivo', mensagem: 'O Instagram recusou a mídia deste post. Troque o arquivo e agende de novo.', tecnico: 'simulado: #teste-erro-definitivo' };
	if (/#teste-erro(?!-)\b/.test(post.legenda))
		return { ok: false, tipo: 'temporario', mensagem: 'O Instagram não respondeu. O robô tenta de novo sozinho.', tecnico: 'simulado: #teste-erro' };
	return { ok: true, mediaId: `SIMULADO-${post.id}`, link: `https://instagram.com/p/SIMULADO-${post.id}` };
}

export class PublicadorSimulado implements Publicador {
	constructor(private espera = ESPERA_MS) {}
	async publicar(post: Post, _midias: PostMidia[], _conta: ContaSocial): Promise<ResultadoPublicacao> {
		await new Promise((r) => setTimeout(r, this.espera));
		return resultadoSimulado(post);
	}
}
