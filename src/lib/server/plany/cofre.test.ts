import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { chaveDoCofre, destrancar, trancar } from './cofre';

describe('cofre das chaves do Instagram', () => {
	const chave = randomBytes(32);

	it('lê a variável em base64 ou hexadecimal, e recusa tamanho errado', () => {
		expect(chaveDoCofre(chave.toString('base64'))?.equals(chave)).toBe(true);
		expect(chaveDoCofre(chave.toString('hex'))?.equals(chave)).toBe(true);
		expect(chaveDoCofre(randomBytes(16).toString('base64'))).toBeNull();
		expect(chaveDoCofre('')).toBeNull();
		expect(chaveDoCofre(undefined)).toBeNull();
	});

	it('tranca e destranca; o texto guardado não mostra a chave', () => {
		const token = 'EAAG-chave-de-teste-123'; // contexos:segredo-ok (valor inventado para o teste)
		const guardado = trancar(token, chave);
		expect(guardado.startsWith('v1.')).toBe(true);
		expect(guardado).not.toContain(token);
		expect(destrancar(guardado, chave)).toBe(token);
	});

	it('cada vez sai diferente (IV aleatório)', () => {
		expect(trancar('x', chave)).not.toBe(trancar('x', chave));
	});

	it('com outra chave, ou mexido, devolve null em vez de lançar', () => {
		const guardado = trancar('segredo', chave);
		expect(destrancar(guardado, randomBytes(32))).toBeNull();
		const partes = guardado.split('.');
		partes[3] = Buffer.from('outra coisa').toString('base64url');
		expect(destrancar(partes.join('.'), chave)).toBeNull();
		expect(destrancar('lixo', chave)).toBeNull();
	});
});
