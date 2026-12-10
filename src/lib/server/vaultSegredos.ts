// Vault: o sigilo de um registro financeiro (agência, conta, cartão, senhas, Pix, frase da
// carteira) é um JSON criptografado com AES-256-GCM antes de ir ao banco (migration 0117).
//
// A chave é a variável CHAVE_CRIPTOGRAFIA_VAULT da Vercel (32 bytes em base64), e quem lê a
// variável é a rota: aqui as funções recebem a chave pronta, para poderem ser testadas.
// A chave NÃO pode ser trocada sem antes regravar tudo: sem ela, o que está guardado não
// abre mais. Uma cópia fica fora do Drive, em ~/.config/dunamisspace/vault.env.
import { destrancar, trancar } from '$lib/server/plany/cofre';
import { limparSegredos, type VaultSegredos } from '$lib/vault';

export function trancarSegredos(segredos: VaultSegredos, chave: Buffer): string {
	return trancar(JSON.stringify(limparSegredos(segredos)), chave);
}

/** null quando a chave não abre o que está guardado (chave trocada ou dado corrompido). */
export function destrancarSegredos(guardado: string, chave: Buffer): VaultSegredos | null {
	const texto = destrancar(guardado, chave);
	if (texto === null) return null;
	try {
		return limparSegredos(JSON.parse(texto));
	} catch {
		return null;
	}
}
