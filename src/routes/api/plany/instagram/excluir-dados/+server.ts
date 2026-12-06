// Plany — pedido de exclusão de dados que a Meta repassa (o "Data Deletion Request Callback"
// do app "Plany by Dunamis"). Rota pública (publicRoute do hooks.server.ts): só age com o
// signed_request assinado pela chave secreta do app.
//
// Apaga a chave e o que veio do Instagram (ID, foto e validade) das contas ligadas ao usuário
// e responde no formato que a Meta pede: { url, confirmation_code }. O endereço de
// acompanhamento (GET com ?codigo=) só confirma que pedidos assim são atendidos na hora: o
// Plany não guarda registro do pedido, para não guardar dado da pessoa que pediu para apagar.
import { json, error } from '@sveltejs/kit';
import { randomBytes } from 'node:crypto';
import { lerPedidoAssinado } from '$lib/server/plany/assinaturaMeta';
import { bancoDoServidor, configMeta, desligarContasDaMeta } from '$lib/server/plany/contasReais';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, url }) => {
	const cfg = configMeta();
	const banco = bancoDoServidor();
	if (!cfg || !banco) error(503, 'Plany sem configuração da Meta.');
	const form = await request.formData().catch(() => null);
	const pedido = lerPedidoAssinado(form?.get('signed_request')?.toString(), cfg.segredo);
	if (!pedido) error(400, 'Assinatura inválida.');

	const contas = await desligarContasDaMeta(
		banco,
		String(pedido.user_id ?? ''),
		'O dono da conta pediu à Meta para apagar os dados dela no Plany. Para voltar a publicar, conecte de novo.',
		true
	);
	const codigo = randomBytes(8).toString('hex');
	console.info('[plany] excluir dados', JSON.stringify({ codigo, contas }));
	return json({ url: `${url.origin}${url.pathname}?codigo=${codigo}`, confirmation_code: codigo });
};

export const GET: RequestHandler = ({ url }) => {
	const codigo = (url.searchParams.get('codigo') ?? '').replace(/[^0-9a-f]/gi, '').slice(0, 32);
	const texto = codigo
		? `Pedido ${codigo}: os dados de acesso da conta do Instagram foram apagados do Plany (Dunamis Company) no momento em que a Meta repassou o pedido.`
		: 'Pedidos de exclusão de dados do Plany (Dunamis Company) são atendidos no momento em que a Meta os repassa.';
	return new Response(texto, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
