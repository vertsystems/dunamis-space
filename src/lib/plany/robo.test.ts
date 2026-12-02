import { describe, expect, it } from 'vitest';
import { ESPERAS_MIN, MAX_TENTATIVAS, SEM_PUBLICADOR_REAL, desfecho, falhaInesperada, publicadorDa } from './robo';
import { PublicadorSimulado } from './publicadorSimulado';

const agora = new Date('2026-12-02T15:00:00Z');
const temporaria = { ok: false as const, tipo: 'temporario' as const, mensagem: 'O Instagram não respondeu.', tecnico: 'timeout' };

describe('desfecho do robô', () => {
	it('sucesso: publicado, com o link e a hora', () => {
		const d = desfecho({ ok: true, mediaId: 'SIMULADO-1', link: 'https://instagram.com/p/SIMULADO-1' }, 1, agora);
		expect(d.evento).toBe('publicado');
		expect(d.mudanca).toMatchObject({
			status: 'publicado',
			ig_media_id: 'SIMULADO-1',
			link_publicado: 'https://instagram.com/p/SIMULADO-1',
			publicado_em: '2026-12-02T15:00:00.000Z',
			publicando_desde: null,
			erro_mensagem: null
		});
		expect(d.detalhes).toEqual({ link: 'https://instagram.com/p/SIMULADO-1' });
	});

	it('falha temporária: tenta de novo em 5, 15 e 30 min e, na 4ª, vai para erro', () => {
		expect(ESPERAS_MIN).toEqual([5, 15, 30]);
		expect(MAX_TENTATIVAS).toBe(4);
		const minutos = [1, 2, 3].map((t) => {
			const d = desfecho(temporaria, t, agora);
			expect(d.mudanca.status).toBe('agendado');
			expect(d.evento).toBe('erro');
			return (new Date(d.mudanca.proxima_tentativa_em!).getTime() - agora.getTime()) / 60_000;
		});
		expect(minutos).toEqual([5, 15, 30]);
		expect(desfecho(temporaria, 1, agora).detalhes.mensagem).toBe('O Instagram não respondeu. Nova tentativa em 5 min.');

		const ultima = desfecho(temporaria, 4, agora);
		expect(ultima.mudanca.status).toBe('erro');
		expect(ultima.mudanca.proxima_tentativa_em).toBeNull();
		expect(ultima.mudanca.erro_mensagem).toBe(
			'O Instagram não respondeu nas 4 tentativas (na hora e depois de 5, 15 e 30 minutos). Confira a conta e agende de novo.'
		);
		expect(ultima.mudanca.erro_tecnico).toBe('timeout');
	});

	it('falha definitiva: erro na hora, com a mensagem do publicador', () => {
		const d = desfecho({ ok: false, tipo: 'definitivo', mensagem: 'O Instagram recusou a mídia.' }, 1, agora);
		expect(d.mudanca).toMatchObject({ status: 'erro', erro_mensagem: 'O Instagram recusou a mídia.', erro_tecnico: null });
		expect(d.detalhes).toEqual({ mensagem: 'O Instagram recusou a mídia.' });
	});

	it('conta real sem o Publicador Instagram (Fase 1) é falha definitiva', () => {
		const simulado = new PublicadorSimulado(1);
		expect(publicadorDa({ modo: 'simulada' }, { simulada: simulado, real: null })).toBe(simulado);
		expect(publicadorDa({ modo: 'real' }, { simulada: simulado, real: null })).toBeNull();
		expect(desfecho(SEM_PUBLICADOR_REAL, 1, agora).mudanca.status).toBe('erro');
	});

	it('exceção no publicador conta como falha temporária', () => {
		const r = falhaInesperada(new Error('rede caiu'));
		expect(r).toMatchObject({ ok: false, tipo: 'temporario', tecnico: 'rede caiu' });
		expect(desfecho(r, 1, agora).mudanca.status).toBe('agendado');
	});
});
