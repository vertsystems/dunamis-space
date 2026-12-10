import { describe, it, expect } from 'vitest';
import { randomBytes } from 'node:crypto';
import { destrancarSegredos, trancarSegredos } from './vaultSegredos';

const chave = randomBytes(32);

describe('segredos do Vault', () => {
	it('o que foi trancado abre igual, com acento e quebra de linha', () => {
		const segredos = { agencia: '0001', conta: '12345-6', carteira: 'maçã pêra\nuva', outras_senhas: 'cartão: 4321' };
		const guardado = trancarSegredos(segredos, chave);
		expect(destrancarSegredos(guardado, chave)).toEqual(segredos);
	});

	it('o texto guardado não mostra o conteúdo', () => {
		const guardado = trancarSegredos({ codigo: '987', cartao: '4111 1111 1111 1111' }, chave);
		expect(guardado).not.toContain('987');
		expect(guardado).not.toContain('4111');
		expect(guardado.startsWith('v1.')).toBe(true);
	});

	it('duas gravações do mesmo dado saem diferentes', () => {
		expect(trancarSegredos({ pix: 'a@b.com' }, chave)).not.toBe(trancarSegredos({ pix: 'a@b.com' }, chave));
	});

	it('com outra chave não abre, e não lança', () => {
		const guardado = trancarSegredos({ pix: 'a@b.com' }, chave);
		expect(destrancarSegredos(guardado, randomBytes(32))).toBeNull();
		expect(destrancarSegredos('qualquer coisa', chave)).toBeNull();
	});

	it('campo desconhecido não é gravado', () => {
		const guardado = trancarSegredos({ pix: 'a@b.com', invasor: 'x' } as never, chave);
		expect(destrancarSegredos(guardado, chave)).toEqual({ pix: 'a@b.com' });
	});
});
