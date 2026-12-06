// Plany — Fase 2: as variáveis do app da Meta e o que o servidor grava sobre as contas reais.
//
// Variáveis da Vercel (projeto dunamis-space, Production):
//   INSTAGRAM_APP_ID           ID do app da Meta "Plany by Dunamis" (o login unificado usa o da Meta)
//   INSTAGRAM_CONFIG_ID        ID da configuração "Plany - Instagram" do Login do Facebook para Empresas
//   INSTAGRAM_APP_SECRET       chave secreta do app (Secret: não aparece nem no painel)
//   CHAVE_CRIPTOGRAFIA_TOKENS  32 bytes em base64, para criptografar a chave de cada conta
// Faltando qualquer uma, o botão de conectar avisa e o robô não publica conta real.
//
// plany_contas_chaves não tem regra de RLS: só a service role lê e grava ali.

import { env } from '$env/dynamic/private';
import { env as envPublic } from '$env/dynamic/public';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { chaveDoCofre, destrancar, trancar } from './cofre';
import type { ConfigMeta } from './loginInstagram';
import { PublicadorInstagram } from './publicadorInstagram';

export function configMeta(): ConfigMeta | null {
	const appId = env.INSTAGRAM_APP_ID?.trim();
	const configId = env.INSTAGRAM_CONFIG_ID?.trim();
	const segredo = env.INSTAGRAM_APP_SECRET?.trim();
	return appId && configId && segredo ? { appId, configId, segredo } : null;
}

export function chaveDoAmbiente(): Buffer | null {
	return chaveDoCofre(env.CHAVE_CRIPTOGRAFIA_TOKENS);
}

/** Cliente do banco com a service role (sem usuário logado). null se faltar a variável. */
export function bancoDoServidor(): SupabaseClient | null {
	const url = envPublic.PUBLIC_SUPABASE_URL;
	const chave = env.SUPABASE_SERVICE_ROLE_KEY;
	return url && chave ? createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

export async function guardarChave(banco: SupabaseClient, contaId: string, chave: string, metaUsuarioId: string | null, cofre: Buffer) {
	const { error } = await banco.from('plany_contas_chaves').upsert({
		conta_id: contaId,
		token_criptografado: trancar(chave, cofre),
		meta_usuario_id: metaUsuarioId,
		atualizado_em: new Date().toISOString()
	});
	if (error) throw new Error(`plany_contas_chaves: ${error.message}`);
}

export async function lerChaveDaConta(banco: SupabaseClient, contaId: string, cofre: Buffer): Promise<string | null> {
	const { data, error } = await banco.from('plany_contas_chaves').select('token_criptografado').eq('conta_id', contaId).maybeSingle();
	if (error) throw new Error(`plany_contas_chaves: ${error.message}`);
	return data?.token_criptografado ? destrancar(data.token_criptografado as string, cofre) : null;
}

export async function marcarSemConexao(banco: SupabaseClient, contaId: string, mensagem: string, status: 'erro' | 'desconectada' = 'erro') {
	const { error } = await banco.from('plany_contas').update({ status, ultimo_erro: mensagem }).eq('id', contaId).eq('modo', 'real');
	if (error) console.error('[plany] marcar conta sem conexão', contaId, error.message);
}

/**
 * Tira o acesso das contas ligadas a um ID da Meta (o user_id do signed_request): apaga a chave
 * e marca a conta como desconectada. Com `apagarDados`, limpa também o que veio do Instagram
 * (ID, nome e foto). Devolve quantas contas mudaram.
 */
export async function desligarContasDaMeta(banco: SupabaseClient, metaId: string, mensagem: string, apagarDados: boolean): Promise<number> {
	if (!metaId) return 0;
	const [porChave, porConta] = await Promise.all([
		banco.from('plany_contas_chaves').select('conta_id').eq('meta_usuario_id', metaId),
		banco.from('plany_contas').select('id').eq('ig_user_id', metaId)
	]);
	if (porChave.error) throw new Error(`plany_contas_chaves: ${porChave.error.message}`);
	if (porConta.error) throw new Error(`plany_contas: ${porConta.error.message}`);
	const ids = [...new Set([...(porChave.data ?? []).map((x) => x.conta_id as string), ...(porConta.data ?? []).map((x) => x.id as string)])];
	if (!ids.length) return 0;
	const apagou = await banco.from('plany_contas_chaves').delete().in('conta_id', ids);
	if (apagou.error) throw new Error(`plany_contas_chaves: ${apagou.error.message}`);
	const mudanca = apagarDados
		? { status: 'desconectada', ultimo_erro: mensagem, ig_user_id: null, foto_url: null, token_expira_em: null }
		: { status: 'desconectada', ultimo_erro: mensagem };
	const r = await banco.from('plany_contas').update(mudanca).in('id', ids);
	if (r.error) throw new Error(`plany_contas: ${r.error.message}`);
	return ids.length;
}

/** O Publicador Instagram do robô, ou null se faltar variável (a conta real cai em SEM_PUBLICADOR_REAL). */
export function publicadorReal(banco: SupabaseClient): PublicadorInstagram | null {
	const cofre = chaveDoAmbiente();
	if (!configMeta() || !cofre) return null;
	return new PublicadorInstagram({
		lerChave: (contaId) => lerChaveDaConta(banco, contaId, cofre),
		guardarContainer: async (postId, containerId) => {
			const { error } = await banco.from('plany_posts').update({ ig_container_id: containerId }).eq('id', postId);
			if (error) console.error('[plany] guardar container', postId, error.message);
		},
		perdeuConexao: (contaId, mensagem) => marcarSemConexao(banco, contaId, mensagem)
	});
}

// ------------------------------------------------------------------ cookie do login

/** Estado aleatório + cliente escolhido, entre o "Conectar" e o retorno da Meta. */
export const COOKIE_DO_LOGIN = 'plany_ig_login';
export const OPCOES_DO_COOKIE = {
	path: '/dtools/plany/contas/instagram',
	httpOnly: true,
	// a volta da Meta é uma navegação de topo (GET): o Lax deixa o cookie ir junto
	sameSite: 'lax' as const,
	maxAge: 15 * 60
};
