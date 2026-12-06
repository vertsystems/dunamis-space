// Plany — "Conectar Instagram": manda a pessoa para o login da Meta (login unificado).
// Antes, guarda num cookie o estado aleatório e o cliente escolhido. O estado volta igual no
// retorno (/dtools/plany/contas/instagram/retorno) e prova que o login saiu daqui.
import { redirect } from '@sveltejs/kit';
import { randomBytes } from 'node:crypto';
import { exigirPermissao } from '$lib/server/permissao';
import { COOKIE_DO_LOGIN, OPCOES_DO_COOKIE, configMeta } from '$lib/server/plany/contasReais';
import { CAMINHO_RETORNO, urlDeLogin, type CodigoRetorno } from '$lib/plany/instagram';
import type { RequestHandler } from './$types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function volta(codigo: CodigoRetorno): never {
	redirect(303, `/dtools/plany/contas?instagram=${codigo}`);
}

export const GET: RequestHandler = async ({ url, locals, cookies }) => {
	exigirPermissao(locals, 'plany', 'editar');
	const cfg = configMeta();
	if (!cfg) volta('config');
	const clienteId = url.searchParams.get('cliente') ?? '';
	if (!UUID.test(clienteId)) volta('falha');
	const { data: clientes } = await locals.supabase.rpc('plany_clientes');
	if (!((clientes ?? []) as { id: string }[]).some((c) => c.id === clienteId)) volta('falha');

	const estado = randomBytes(24).toString('base64url');
	cookies.set(COOKIE_DO_LOGIN, `${estado}.${clienteId}`, OPCOES_DO_COOKIE);
	redirect(303, urlDeLogin({ appId: cfg.appId, configId: cfg.configId, redirectUri: url.origin + CAMINHO_RETORNO, estado }));
};
