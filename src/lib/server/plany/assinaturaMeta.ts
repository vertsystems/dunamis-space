// Plany — confere o `signed_request` que a Meta manda para as rotas de desautorizar e de
// excluir dados. O formato: "<assinatura>.<dados>", os dois em base64url; a assinatura é o
// HMAC-SHA256 do trecho <dados> com a chave secreta do app (INSTAGRAM_APP_SECRET).
// Sem assinatura válida, a rota não mexe em nada.

import { createHmac, timingSafeEqual } from 'node:crypto';

export type PedidoAssinado = { algorithm?: string; issued_at?: number; user_id?: string | number; [k: string]: unknown };

export function lerPedidoAssinado(signedRequest: string | null | undefined, segredo: string): PedidoAssinado | null {
	if (!signedRequest || !segredo) return null;
	const [assinatura, dados, ...resto] = signedRequest.trim().split('.');
	if (!assinatura || !dados || resto.length) return null;
	let pedido: PedidoAssinado;
	try {
		pedido = JSON.parse(Buffer.from(dados, 'base64url').toString('utf8')) as PedidoAssinado;
	} catch {
		return null;
	}
	if (!pedido || typeof pedido !== 'object' || String(pedido.algorithm ?? '').toUpperCase() !== 'HMAC-SHA256') return null;
	const esperada = createHmac('sha256', segredo).update(dados).digest();
	const recebida = Buffer.from(assinatura, 'base64url');
	if (recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) return null;
	return pedido;
}
