// Vault: o cofre de acessos num lugar só, com o dono à escolha (cliente, projeto ou pessoa).
//
// A tabela é a mesma do cofre da área do cliente (`cliente_vault`). Quem vê e quem grava cada
// escopo é o RLS da migration 0116; aqui o servidor confere o módulo 'vault' para dar um erro
// claro antes, e monta as colunas do dono a partir do formulário.
import { fail } from '@sveltejs/kit';
import { exigirPermissao } from '$lib/server/permissao';
import { carregarCofreGeral } from '$lib/server/vault';
import { acessoFromForm, colunasDoDono, validarAcesso } from '$lib/vault';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, depends }) => {
	exigirPermissao(locals, 'vault', 'ver');
	depends('vault:dados');
	return { cofre: await carregarCofreGeral(locals.supabase) };
};

/** O que vai ao banco: os campos do formulário com o dono já nas colunas certas. */
function linhaDoForm(v: ReturnType<typeof acessoFromForm>) {
	const { escopo, dono_id, ...campos } = v;
	// validarAcesso já garantiu os dois; o `!` só conta isso ao TypeScript.
	return { ...campos, ...colunasDoDono(escopo!, dono_id!) };
}

/** RLS recusando a gravação: a mensagem do Postgres não diz nada a quem está na tela. */
function traduzir(msg: string): string {
	return /row-level security/i.test(msg)
		? 'Você não tem permissão para guardar acesso neste dono.'
		: msg;
}

export const actions: Actions = {
	criar: async ({ request, locals }) => {
		exigirPermissao(locals, 'vault', 'editar');
		const values = acessoFromForm(await request.formData());
		const problema = validarAcesso(values);
		if (problema) return fail(400, { erro: problema, values });

		const linha = linhaDoForm(values);
		// Acesso novo entra no fim da lista do dono.
		const coluna = `${linha.escopo}_id` as 'cliente_id' | 'projeto_id' | 'pessoa_id';
		const { data: ultimo } = await locals.supabase
			.from('cliente_vault')
			.select('posicao')
			.eq(coluna, values.dono_id!)
			.order('posicao', { ascending: false })
			.limit(1)
			.maybeSingle();
		const posicao = ((ultimo?.posicao as number | undefined) ?? -1) + 1;

		const { error } = await locals.supabase.from('cliente_vault').insert({ ...linha, posicao });
		if (error) return fail(500, { erro: traduzir(error.message), values });
		return { salvo: true };
	},

	atualizar: async ({ request, locals }) => {
		exigirPermissao(locals, 'vault', 'editar');
		const fd = await request.formData();
		const id = fd.get('id');
		if (typeof id !== 'string' || !id) return fail(400, { erro: 'Acesso inválido.' });
		const values = acessoFromForm(fd);
		const problema = validarAcesso(values);
		if (problema) return fail(400, { erro: problema, values });

		// `.select('id')` conta as linhas tocadas: o RLS não dá erro quando a pessoa
		// não alcança a linha, só não grava, e a tela diria "salvo" sem ter salvado.
		const { data, error } = await locals.supabase
			.from('cliente_vault')
			.update({ ...linhaDoForm(values), updated_at: new Date().toISOString() })
			.eq('id', id)
			.select('id');
		if (error) return fail(500, { erro: traduzir(error.message), values });
		if (!data?.length) return fail(403, { erro: 'Você não tem permissão para alterar este acesso.', values });
		return { salvo: true };
	},

	excluir: async ({ request, locals }) => {
		exigirPermissao(locals, 'vault', 'excluir');
		const id = (await request.formData()).get('id');
		if (typeof id !== 'string' || !id) return fail(400, { erro: 'Acesso inválido.' });
		const { data, error } = await locals.supabase.from('cliente_vault').delete().eq('id', id).select('id');
		if (error) return fail(500, { erro: traduzir(error.message) });
		if (!data?.length) return fail(403, { erro: 'Você não tem permissão para excluir este acesso.' });
		return { excluido: true };
	}
};
