// Plany — o que acontece no servidor depois que a pessoa volta do login da Meta:
//   1. troca o código pela chave (oauth/access_token);
//   2. confere a chave no debug_token: é deste app? tem a permissão de publicar? quem é o
//      usuário (o ID que a Meta manda se alguém tirar o acesso depois)?
//   3. descobre a conta do Instagram que veio junto. Sem página do Facebook: a chave é de um
//      usuário do sistema, e a conta vem em /me/assigned_instagram_accounts. Se essa lista
//      vier vazia, vale a dos alvos da permissão no debug_token.
// Nada aqui grava: a rota de retorno decide o que fazer com o resultado.

import { PERMISSAO_LER, PERMISSAO_PUBLICAR, descreverErro, type CodigoRetorno } from '$lib/plany/instagram';
import { chamarGraph, type Busca } from './graph';

export type ConfigMeta = { appId: string; configId: string; segredo: string };

export class ErroLogin extends Error {
	constructor(
		readonly codigo: CodigoRetorno,
		readonly tecnico: string
	) {
		super(tecnico);
		this.name = 'ErroLogin';
	}
}

export async function trocarCodigo(busca: Busca, cfg: ConfigMeta, codigo: string, redirectUri: string): Promise<string> {
	const r = await chamarGraph<{ access_token?: string }>(busca, 'GET', 'oauth/access_token', null, {
		client_id: cfg.appId,
		client_secret: cfg.segredo,
		redirect_uri: redirectUri,
		code: codigo
	});
	if (!r.ok) throw new ErroLogin('falha', `troca do código: ${descreverErro(r.erro, r.http)}`);
	if (!r.dados.access_token) throw new ErroLogin('falha', 'troca do código: resposta sem access_token');
	return r.dados.access_token;
}

export type InfoDaChave = {
	/** user_id do debug_token: é por ele que as rotas de desautorizar e excluir dados acham a conta. */
	usuarioId: string | null;
	permissoes: string[];
	/** IDs das contas do Instagram liberadas nas permissões do Instagram. */
	contasLiberadas: string[];
	/** null = não vence. */
	expiraEm: string | null;
};

type DebugToken = {
	data?: {
		app_id?: string;
		is_valid?: boolean;
		expires_at?: number;
		user_id?: string;
		scopes?: string[];
		granular_scopes?: { scope: string; target_ids?: string[] }[];
	};
};

export async function lerChave(busca: Busca, cfg: ConfigMeta, chave: string): Promise<InfoDaChave> {
	const r = await chamarGraph<DebugToken>(busca, 'GET', 'debug_token', `${cfg.appId}|${cfg.segredo}`, { input_token: chave });
	if (!r.ok) throw new ErroLogin('falha', `debug_token: ${descreverErro(r.erro, r.http)}`);
	const d = r.dados.data ?? {};
	if (!d.is_valid) throw new ErroLogin('falha', 'debug_token: chave inválida');
	if (String(d.app_id ?? '') !== cfg.appId) throw new ErroLogin('falha', `debug_token: chave de outro app (${d.app_id ?? '?'})`);
	const granulares = d.granular_scopes ?? [];
	const contasLiberadas = [
		...new Set(granulares.filter((g) => g.scope === PERMISSAO_LER || g.scope === PERMISSAO_PUBLICAR).flatMap((g) => g.target_ids ?? []))
	];
	return {
		usuarioId: d.user_id ? String(d.user_id) : null,
		permissoes: [...new Set([...(d.scopes ?? []), ...granulares.map((g) => g.scope)])],
		contasLiberadas,
		expiraEm: d.expires_at ? new Date(d.expires_at * 1000).toISOString() : null
	};
}

export type ContaInstagram = { id: string; usuario: string; nome: string | null; foto: string | null };

export async function contasDoInstagram(busca: Busca, chave: string, contasLiberadas: string[]): Promise<ContaInstagram[]> {
	const lista = await chamarGraph<{ data?: { id: string }[] }>(busca, 'GET', 'me/assigned_instagram_accounts', chave, { fields: 'id,username' });
	const ids = [...new Set([...(lista.ok ? (lista.dados.data ?? []).map((c) => String(c.id)) : []), ...contasLiberadas])];
	const contas = await Promise.all(
		ids.map(async (id) => {
			const r = await chamarGraph<{ id: string; username?: string; name?: string; profile_picture_url?: string }>(busca, 'GET', id, chave, {
				fields: 'id,username,name,profile_picture_url'
			});
			if (!r.ok || !r.dados.username) return null;
			return { id: String(r.dados.id ?? id), usuario: r.dados.username, nome: r.dados.name ?? null, foto: r.dados.profile_picture_url ?? null };
		})
	);
	return contas.filter((c): c is ContaInstagram => !!c);
}
