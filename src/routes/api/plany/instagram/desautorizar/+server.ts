// Plany — a Meta chama aqui quando alguém tira o acesso do app "Plany by Dunamis" (no
// Facebook, no Instagram ou no portfólio). Rota pública (publicRoute do hooks.server.ts): só
// age com o signed_request assinado pela chave secreta do app. Apaga a chave guardada e marca
// a conta como desconectada; os posts ficam, e não saem até alguém reconectar.
import { json, error } from '@sveltejs/kit';
import { lerPedidoAssinado } from '$lib/server/plany/assinaturaMeta';
import { bancoDoServidor, configMeta, desligarContasDaMeta } from '$lib/server/plany/contasReais';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request }) => {
	const cfg = configMeta();
	const banco = bancoDoServidor();
	if (!cfg || !banco) error(503, 'Plany sem configuração da Meta.');
	const form = await request.formData().catch(() => null);
	const pedido = lerPedidoAssinado(form?.get('signed_request')?.toString(), cfg.segredo);
	if (!pedido) error(400, 'Assinatura inválida.');

	const contas = await desligarContasDaMeta(
		banco,
		String(pedido.user_id ?? ''),
		'O acesso do Plany foi removido na Meta. Reconecte a conta para voltar a publicar.',
		false
	);
	console.info('[plany] desautorizar', JSON.stringify({ contas }));
	return json({ ok: true });
};
