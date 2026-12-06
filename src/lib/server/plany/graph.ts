// Plany — uma chamada à Graph API da Meta (graph.facebook.com), sempre do servidor.
// A chave vai no cabeçalho Authorization, nunca no endereço, e nada aqui imprime chave ou
// resposta inteira no log. Erro vira dado (`ok: false`), não exceção: quem chama decide.

import { GRAPH, type ErroGraph } from '$lib/plany/instagram';

export type Busca = typeof fetch;

export type RespostaGraph<T> =
	| { ok: true; dados: T }
	/** http null = nem chegou resposta (rede caiu ou o tempo acabou). */
	| { ok: false; http: number | null; erro: ErroGraph | null };

export const TEMPO_LIMITE_MS = 20_000;

export async function chamarGraph<T>(
	busca: Busca,
	metodo: 'GET' | 'POST',
	caminho: string,
	chave: string | null,
	parametros: Record<string, string> = {}
): Promise<RespostaGraph<T>> {
	const corpo = new URLSearchParams(parametros);
	const url = `${GRAPH}/${caminho.replace(/^\//, '')}${metodo === 'GET' && [...corpo].length ? `?${corpo}` : ''}`;
	let r: Response;
	try {
		r = await busca(url, {
			method: metodo,
			headers: {
				...(chave ? { Authorization: `Bearer ${chave}` } : {}),
				...(metodo === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {})
			},
			body: metodo === 'POST' ? corpo.toString() : undefined,
			signal: AbortSignal.timeout(TEMPO_LIMITE_MS)
		});
	} catch (e) {
		return { ok: false, http: null, erro: { message: e instanceof Error ? e.message : String(e) } };
	}
	const json = (await r.json().catch(() => null)) as (T & { error?: ErroGraph }) | null;
	if (!r.ok || !json || json.error) return { ok: false, http: r.status, erro: json?.error ?? null };
	return { ok: true, dados: json };
}
