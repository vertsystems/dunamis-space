// Plany — a chave de acesso do Instagram guardada no banco vai criptografada (AES-256-GCM).
//
// A chave de criptografia é a variável CHAVE_CRIPTOGRAFIA_TOKENS da Vercel (32 bytes em
// base64, `openssl rand -base64 32`), fora do banco: quem tiver só um dump do banco não lê
// as chaves do Instagram. Trocar essa variável invalida o que está guardado, e aí cada
// conta precisa ser reconectada.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSAO = 'v1';

/** Lê a variável: 32 bytes em base64 (44 caracteres) ou em hexadecimal (64). */
export function chaveDoCofre(texto: string | undefined | null): Buffer | null {
	const t = (texto ?? '').trim();
	if (!t) return null;
	const chave = /^[0-9a-f]{64}$/i.test(t) ? Buffer.from(t, 'hex') : Buffer.from(t, 'base64');
	return chave.length === 32 ? chave : null;
}

export function trancar(texto: string, chave: Buffer): string {
	const iv = randomBytes(12);
	const c = createCipheriv('aes-256-gcm', chave, iv);
	const cifra = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
	return [VERSAO, iv.toString('base64url'), c.getAuthTag().toString('base64url'), cifra.toString('base64url')].join('.');
}

/** Devolve null se o texto não for deste cofre ou se a chave não bater (nunca lança). */
export function destrancar(guardado: string, chave: Buffer): string | null {
	const [versao, iv, tag, cifra] = guardado.split('.');
	if (versao !== VERSAO || !iv || !tag || cifra === undefined) return null;
	try {
		const d = createDecipheriv('aes-256-gcm', chave, Buffer.from(iv, 'base64url'));
		d.setAuthTag(Buffer.from(tag, 'base64url'));
		return Buffer.concat([d.update(Buffer.from(cifra, 'base64url')), d.final()]).toString('utf8');
	} catch {
		return null;
	}
}
