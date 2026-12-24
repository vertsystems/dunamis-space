import { describe, expect, it } from 'vitest';
import { CHAVE_RX, mensagemDaChave, quando } from './vaultChave';

const agora = new Date('2026-12-24T15:00:00Z'); // 12:00 em Brasília

describe('chave do Vault', () => {
	it('só aceita 4 números', () => {
		expect(CHAVE_RX.test('0739')).toBe(true);
		for (const ruim of ['739', '07391', '07a9', ' 739', '']) expect(CHAVE_RX.test(ruim)).toBe(false);
	});

	it('diz a hora, e o dia só quando não é hoje', () => {
		expect(quando('2026-12-24T17:30:00Z', agora)).toBe('às 14:30');
		expect(quando('2026-12-25T17:30:00Z', agora)).toBe('em 25/12, às 14:30');
		// 01:00 UTC do dia 25 ainda é 24 em Brasília.
		expect(quando('2026-12-25T01:00:00Z', agora)).toBe('às 22:00');
	});

	it('explica cada resposta do banco', () => {
		expect(mensagemDaChave({ erro: 'errada', restam: 3 })).toContain('Restam 3 tentativas');
		expect(mensagemDaChave({ erro: 'errada', restam: 1 })).toContain('Mais um erro');
		expect(mensagemDaChave({ erro: 'travado', travado_ate: '2026-12-24T17:30:00Z' }, agora)).toContain('às 14:30');
		expect(mensagemDaChave({ erro: 'coisa nova' })).toContain('Tente de novo');
	});
});
