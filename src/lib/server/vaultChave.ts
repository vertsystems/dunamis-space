/**
 * Chave de 4 dígitos do Vault (migration 0122). A trava de verdade é a política
 * restritiva do banco: sem a sessão liberada, `cliente_vault` devolve zero linhas.
 * Aqui se pergunta o estado, para a tela pedir a chave em vez de parecer vazia.
 */
import { fail } from '@sveltejs/kit';
import { exigirPermissao } from '$lib/server/permissao';
import { CHAVE_RX, mensagemDaChave, type EstadoChave, type RespostaChave } from '$lib/vaultChave';

type Supa = App.Locals['supabase'];

export async function estadoDaChave(supabase: Supa): Promise<EstadoChave> {
	const { data, error } = await supabase.rpc('vault_estado');
	if (error || !data) {
		console.error(`[query] vault: estado da chave: ${error?.message ?? 'sem resposta'}`);
		return {
			criada: true,
			liberado: false,
			ate: null,
			travado_ate: null,
			direcao: false,
			falha: 'Não foi possível conferir a trava do Vault. Recarregue a página.'
		};
	}
	return data as unknown as EstadoChave;
}

/** Só a mensagem volta à tela: a chave digitada nunca é devolvida nem vai para o log. */
async function chamar(supabase: Supa, funcao: string, args: Record<string, string>) {
	const { data, error } = await supabase.rpc(funcao as never, args as never);
	if (error) {
		console.error(`[query] vault: ${funcao}: ${error.message}`);
		return fail(500, { chaveErro: mensagemDaChave({}) });
	}
	const r = (data ?? {}) as RespostaChave;
	if (r.erro) return fail(400, { chaveErro: mensagemDaChave(r) });
	return { chaveOk: true };
}

type Evento = { request: Request; locals: App.Locals };

const ler = (fd: FormData, nome: string) => {
	const v = fd.get(nome);
	return typeof v === 'string' ? v.trim() : '';
};

export const acoesDaChave = {
	chave_criar: async ({ request, locals }: Evento) => {
		exigirPermissao(locals, 'vault', 'ver');
		const fd = await request.formData();
		const chave = ler(fd, 'chave');
		if (!CHAVE_RX.test(chave)) return fail(400, { chaveErro: mensagemDaChave({ erro: 'formato' }) });
		if (chave !== ler(fd, 'repetir')) return fail(400, { chaveErro: 'As duas chaves não são iguais.' });
		return chamar(locals.supabase, 'vault_criar_chave', { p_chave: chave });
	},
	chave_abrir: async ({ request, locals }: Evento) => {
		exigirPermissao(locals, 'vault', 'ver');
		const chave = ler(await request.formData(), 'chave');
		// Fora do formato nem vai ao banco: não gasta tentativa.
		if (!CHAVE_RX.test(chave)) return fail(400, { chaveErro: mensagemDaChave({ erro: 'formato' }) });
		return chamar(locals.supabase, 'vault_abrir', { p_chave: chave });
	},
	chave_trocar: async ({ request, locals }: Evento) => {
		exigirPermissao(locals, 'vault', 'ver');
		const fd = await request.formData();
		const atual = ler(fd, 'atual');
		const nova = ler(fd, 'chave');
		if (!CHAVE_RX.test(atual) || !CHAVE_RX.test(nova))
			return fail(400, { chaveErro: mensagemDaChave({ erro: 'formato' }) });
		if (nova !== ler(fd, 'repetir')) return fail(400, { chaveErro: 'As duas chaves não são iguais.' });
		return chamar(locals.supabase, 'vault_trocar_chave', { p_atual: atual, p_nova: nova });
	},
	chave_trancar: async ({ locals }: Evento) => {
		exigirPermissao(locals, 'vault', 'ver');
		return chamar(locals.supabase, 'vault_trancar', {});
	}
};
