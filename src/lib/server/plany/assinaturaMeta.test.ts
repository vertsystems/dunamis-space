import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { lerPedidoAssinado } from './assinaturaMeta';

const SEGREDO = 'segredo-de-teste';

function assinar(dados: object, segredo = SEGREDO) {
	const corpo = Buffer.from(JSON.stringify(dados)).toString('base64url');
	const sig = createHmac('sha256', segredo).update(corpo).digest('base64url');
	return `${sig}.${corpo}`;
}

describe('signed_request da Meta', () => {
	const pedido = { algorithm: 'HMAC-SHA256', issued_at: 1765000000, user_id: '1784140000' };

	it('aceita o pedido assinado com a chave do app', () => {
		expect(lerPedidoAssinado(assinar(pedido), SEGREDO)).toEqual(pedido);
	});

	it('recusa assinatura de outra chave, dados trocados e algoritmo diferente', () => {
		expect(lerPedidoAssinado(assinar(pedido, 'outra'), SEGREDO)).toBeNull();
		const [sig] = assinar(pedido).split('.');
		const outro = Buffer.from(JSON.stringify({ ...pedido, user_id: '999' })).toString('base64url');
		expect(lerPedidoAssinado(`${sig}.${outro}`, SEGREDO)).toBeNull();
		expect(lerPedidoAssinado(assinar({ ...pedido, algorithm: 'NONE' }), SEGREDO)).toBeNull();
	});

	it('recusa vazio, lixo e segredo vazio', () => {
		expect(lerPedidoAssinado(undefined, SEGREDO)).toBeNull();
		expect(lerPedidoAssinado('', SEGREDO)).toBeNull();
		expect(lerPedidoAssinado('abc', SEGREDO)).toBeNull();
		expect(lerPedidoAssinado('a.b.c', SEGREDO)).toBeNull();
		expect(lerPedidoAssinado(assinar(pedido), '')).toBeNull();
	});
});
