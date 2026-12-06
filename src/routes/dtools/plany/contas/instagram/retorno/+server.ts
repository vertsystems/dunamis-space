// Plany — a volta do login da Meta (o endereço cadastrado no app "Plany by Dunamis").
//
// Confere o estado do cookie, troca o código pela chave, confere a chave e acha a conta do
// Instagram. Aí liga a conta ao cliente escolhido (ou atualiza a que já existe) e guarda a
// chave criptografada, que só o servidor lê. Termina sempre voltando para Contas com um
// código no endereço (?instagram=...), que a tela traduz em mensagem.
//
// Regras: a mesma conta não fica em dois clientes; e uma conta simulada com post agendado não
// vira real, para nenhum post de teste sair no Instagram de verdade.
import { redirect } from '@sveltejs/kit';
import { timingSafeEqual } from 'node:crypto';
import { exigirPermissao } from '$lib/server/permissao';
import {
	COOKIE_DO_LOGIN,
	OPCOES_DO_COOKIE,
	bancoDoServidor,
	chaveDoAmbiente,
	configMeta,
	guardarChave,
	marcarSemConexao
} from '$lib/server/plany/contasReais';
import { ErroLogin, contasDoInstagram, lerChave, trocarCodigo } from '$lib/server/plany/loginInstagram';
import { CAMINHO_RETORNO, PERMISSAO_PUBLICAR, type CodigoRetorno } from '$lib/plany/instagram';
import type { RequestEvent, RequestHandler } from './$types';

type Volta = { codigo: CodigoRetorno; extras?: Record<string, string> };

function mesmoTexto(a: string, b: string) {
	return a.length > 0 && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

async function conectar({ url, locals, cookies }: RequestEvent): Promise<Volta> {
	const [estado = '', clienteId = ''] = (cookies.get(COOKIE_DO_LOGIN) ?? '').split('.');
	cookies.delete(COOKIE_DO_LOGIN, { path: OPCOES_DO_COOKIE.path });

	if (url.searchParams.get('error')) return { codigo: 'cancelado' };
	if (!clienteId || !mesmoTexto(estado, url.searchParams.get('state') ?? '')) return { codigo: 'estado' };
	const codigo = url.searchParams.get('code');
	if (!codigo) return { codigo: 'falha' };

	const cfg = configMeta();
	const cofre = chaveDoAmbiente();
	const banco = bancoDoServidor();
	if (!cfg || !cofre || !banco) return { codigo: 'config' };

	const chave = await trocarCodigo(fetch, cfg, codigo, url.origin + CAMINHO_RETORNO);
	const info = await lerChave(fetch, cfg, chave);
	if (!info.permissoes.includes(PERMISSAO_PUBLICAR)) return { codigo: 'sem-permissao' };
	const contas = await contasDoInstagram(fetch, chave, info.contasLiberadas);
	if (!contas.length) return { codigo: 'sem-conta' };
	if (contas.length > 1) return { codigo: 'varias', extras: { contas: contas.map((c) => `@${c.usuario}`).join(', ') } };
	const ig = contas[0];

	// Daqui em diante grava com o login de quem conectou (RLS do Plany, e o criado_por sai dele).
	const { data: todas, error: e1 } = await locals.supabase.from('plany_contas').select('id, cliente_id, usuario, modo, ig_user_id');
	if (e1) throw new Error(`plany_contas: ${e1.message}`);
	const lista = (todas ?? []) as { id: string; cliente_id: string; usuario: string; modo: string; ig_user_id: string | null }[];
	const existente = lista.find((c) => c.ig_user_id === ig.id) ?? lista.find((c) => c.usuario.toLowerCase() === ig.usuario.toLowerCase());
	if (existente && existente.cliente_id !== clienteId) return { codigo: 'outro-cliente', extras: { usuario: ig.usuario } };
	if (existente?.modo === 'simulada') {
		const { count, error } = await locals.supabase
			.from('plany_posts')
			.select('id', { count: 'exact', head: true })
			.eq('conta_id', existente.id)
			.in('status', ['agendado', 'publicando']);
		if (error) throw new Error(`plany_posts: ${error.message}`);
		if (count) return { codigo: 'simulada-com-posts', extras: { usuario: ig.usuario } };
	}

	const dados = {
		modo: 'real',
		status: 'conectada',
		usuario: ig.usuario,
		nome_exibicao: ig.nome ?? ig.usuario,
		foto_url: ig.foto,
		ig_user_id: ig.id,
		token_expira_em: info.expiraEm,
		ultimo_erro: null
	};
	let contaId: string;
	if (existente) {
		const { error } = await locals.supabase.from('plany_contas').update(dados).eq('id', existente.id);
		if (error) throw new Error(`plany_contas: ${error.message}`);
		contaId = existente.id;
	} else {
		const { data, error } = await locals.supabase.from('plany_contas').insert({ cliente_id: clienteId, ...dados }).select('id').single();
		if (error) throw new Error(`plany_contas: ${error.message}`);
		contaId = data.id as string;
	}

	try {
		await guardarChave(banco, contaId, chave, info.usuarioId, cofre);
	} catch (e) {
		await marcarSemConexao(banco, contaId, 'A chave do Instagram não foi guardada. Conecte a conta de novo.');
		throw e;
	}
	return { codigo: 'conectada', extras: { usuario: ig.usuario } };
}

export const GET: RequestHandler = async (evento) => {
	exigirPermissao(evento.locals, 'plany', 'editar');
	let volta: Volta;
	try {
		volta = await conectar(evento);
	} catch (e) {
		// Só o texto técnico: nem a chave nem o código da Meta vão para o log.
		console.error('[plany] login do Instagram', e instanceof ErroLogin ? e.tecnico : e instanceof Error ? e.message : String(e));
		volta = { codigo: e instanceof ErroLogin ? e.codigo : 'falha' };
	}
	redirect(303, `/dtools/plany/contas?${new URLSearchParams({ instagram: volta.codigo, ...volta.extras })}`);
};
