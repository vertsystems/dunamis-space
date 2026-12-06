import { describe, expect, it } from 'vitest';
import { GRAPH } from '$lib/plany/instagram';
import { ErroLogin, contasDoInstagram, lerChave, trocarCodigo, type ConfigMeta } from './loginInstagram';

const cfg: ConfigMeta = { appId: '1050', configId: '1013', segredo: 'S3GR3D0' };

/** Responde por caminho (sem a versão); guarda URL e cabeçalho de cada chamada. */
function falsa(rotas: Record<string, (u: URL) => { status?: number; json: unknown }>) {
	const chamadas: { url: URL; auth: string | null }[] = [];
	const busca = (async (entrada: string | URL | Request, init?: RequestInit) => {
		const url = new URL(String(entrada));
		chamadas.push({ url, auth: new Headers(init?.headers).get('authorization') });
		const r = rotas[url.pathname.replace(new URL(GRAPH).pathname + '/', '')];
		const resp = r ? r(url) : { status: 404, json: { error: { code: 100, message: 'sem rota' } } };
		return new Response(JSON.stringify(resp.json), { status: resp.status ?? 200 });
	}) as typeof fetch;
	return { busca, chamadas };
}

describe('login do Instagram (lado do servidor)', () => {
	it('troca o código pela chave, com o redirect igual ao do login', async () => {
		const f = falsa({
			'oauth/access_token': (u) => ({
				json: u.searchParams.get('code') === 'COD' && u.searchParams.get('redirect_uri') === 'https://d/r' ? { access_token: 'TOK' } : {}
			})
		});
		expect(await trocarCodigo(f.busca, cfg, 'COD', 'https://d/r')).toBe('TOK');
	});

	it('troca recusada vira ErroLogin com código "falha" e detalhe sem o segredo', async () => {
		const f = falsa({ 'oauth/access_token': () => ({ status: 400, json: { error: { code: 100, message: 'code expired' } } }) });
		const e = await trocarCodigo(f.busca, cfg, 'COD', 'https://d/r').catch((x) => x);
		expect(e).toBeInstanceOf(ErroLogin);
		expect(e.codigo).toBe('falha');
		expect(e.tecnico).toContain('code expired');
		expect(e.tecnico).not.toContain(cfg.segredo);
	});

	it('lê a chave: permissões, contas liberadas, usuário e validade (0 = não vence)', async () => {
		const f = falsa({
			debug_token: () => ({
				json: {
					data: {
						app_id: '1050',
						is_valid: true,
						expires_at: 0,
						user_id: '122',
						scopes: ['instagram_basic', 'instagram_content_publish'],
						granular_scopes: [
							{ scope: 'instagram_basic', target_ids: ['1784'] },
							{ scope: 'instagram_content_publish', target_ids: ['1784'] },
							{ scope: 'business_management', target_ids: ['999'] }
						]
					}
				}
			})
		});
		expect(await lerChave(f.busca, cfg, 'TOK')).toEqual({
			usuarioId: '122',
			permissoes: ['instagram_basic', 'instagram_content_publish', 'business_management'],
			contasLiberadas: ['1784'],
			expiraEm: null
		});
		expect(f.chamadas[0].auth).toBe('Bearer 1050|S3GR3D0');
	});

	it('recusa chave de outro app ou inválida', async () => {
		const outro = falsa({ debug_token: () => ({ json: { data: { app_id: '777', is_valid: true } } }) });
		await expect(lerChave(outro.busca, cfg, 'TOK')).rejects.toBeInstanceOf(ErroLogin);
		const invalida = falsa({ debug_token: () => ({ json: { data: { app_id: '1050', is_valid: false } } }) });
		await expect(lerChave(invalida.busca, cfg, 'TOK')).rejects.toBeInstanceOf(ErroLogin);
	});

	it('acha a conta pelo /me/assigned_instagram_accounts, junta com as liberadas e busca o perfil', async () => {
		const f = falsa({
			'me/assigned_instagram_accounts': () => ({ json: { data: [{ id: '1784', username: 'digitaldunamis' }] } }),
			'1784': () => ({ json: { id: '1784', username: 'digitaldunamis', name: 'Dunamis', profile_picture_url: 'https://cdn/x.jpg' } })
		});
		expect(await contasDoInstagram(f.busca, 'TOK', ['1784'])).toEqual([{ id: '1784', usuario: 'digitaldunamis', nome: 'Dunamis', foto: 'https://cdn/x.jpg' }]);
	});

	it('sem a lista do /me, usa as contas liberadas na permissão', async () => {
		const f = falsa({ '555': () => ({ json: { id: '555', username: 'loja' } }) });
		expect(await contasDoInstagram(f.busca, 'TOK', ['555'])).toEqual([{ id: '555', usuario: 'loja', nome: null, foto: null }]);
	});
});
