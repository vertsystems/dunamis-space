import { describe, expect, it } from 'vitest';
import { PublicadorSimulado, resultadoSimulado } from './publicadorSimulado';
import type { ContaSocial, Post } from './tipos';

describe('Publicador Simulado', () => {
	it('publica de mentira, com link fictício', () => {
		expect(resultadoSimulado({ id: 'abc', legenda: 'Oi #promo' })).toEqual({
			ok: true,
			mediaId: 'SIMULADO-abc',
			link: 'https://instagram.com/p/SIMULADO-abc'
		});
	});
	it('#teste-erro dá falha temporária; #teste-erro-definitivo, definitiva', () => {
		expect(resultadoSimulado({ id: 'a', legenda: 'x #teste-erro' })).toMatchObject({ ok: false, tipo: 'temporario' });
		expect(resultadoSimulado({ id: 'a', legenda: 'x #teste-erro-definitivo' })).toMatchObject({ ok: false, tipo: 'definitivo' });
		expect(resultadoSimulado({ id: 'a', legenda: 'x #teste-errou' }).ok).toBe(true);
	});
	it('segue a tomada do publicador (espera e devolve o resultado)', async () => {
		const r = await new PublicadorSimulado(1).publicar({ id: 'p1', legenda: '' } as Post, [], {} as ContaSocial);
		expect(r.ok).toBe(true);
	});
});
