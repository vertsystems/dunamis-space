// Vault: o cofre de acessos num lugar só, com o dono à escolha (cliente, projeto ou pessoa).
//
// A tabela é a mesma do cofre da área do cliente (`cliente_vault`). Quem vê e quem grava cada
// escopo é o RLS da migration 0116; aqui o servidor confere o módulo 'vault' para dar um erro
// claro antes, e monta as colunas do dono a partir do formulário.
//
// Registro financeiro (0117): agência, conta, cartão, senhas, Pix e frase da carteira são
// criptografados aqui antes de ir ao banco, e só voltam pela ação `revelar`, uma linha por vez.
import { fail } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { exigirPermissao } from '$lib/server/permissao';
import { chaveDoCofre } from '$lib/server/plany/cofre';
import { carregarCofreGeral, COFRE_FECHADO } from '$lib/server/vault';
import { acoesDaChave, estadoDaChave } from '$lib/server/vaultChave';
import { destrancarSegredos, trancarSegredos } from '$lib/server/vaultSegredos';
import { DONO_NOVO, acessoFromForm, colunasDoDono, segredosFromForm, validarAcesso } from '$lib/vault';
import type { Actions, PageServerLoad } from './$types';

const SEM_CHAVE =
	'A chave de criptografia do Vault não está configurada neste ambiente (CHAVE_CRIPTOGRAFIA_VAULT). Banco, cartão e carteira só abrem e gravam com ela.';

export const load: PageServerLoad = async ({ locals, depends }) => {
	exigirPermissao(locals, 'vault', 'ver');
	depends('vault:dados');
	// Sem a chave de 4 dígitos (0122) o banco devolve zero linhas: nem se consulta.
	const chave = await estadoDaChave(locals.supabase);
	return { chave, cofre: chave.liberado ? await carregarCofreGeral(locals.supabase) : COFRE_FECHADO };
};

/**
 * O que vai ao banco: os campos do formulário com o dono já nas colunas certas e, no
 * financeiro, o sigilo criptografado. Devolve a mensagem de erro quando falta a chave.
 */
function linhaDoForm(v: ReturnType<typeof acessoFromForm>, fd: FormData): Record<string, unknown> | string {
	const { escopo, dono_id, ...campos } = v;
	// validarAcesso já garantiu os dois; o `!` só conta isso ao TypeScript.
	const linha: Record<string, unknown> = { ...campos, ...colunasDoDono(escopo!, dono_id!), segredos: null };
	if (v.tipo === 'financeiro') {
		const chave = chaveDoCofre(env.CHAVE_CRIPTOGRAFIA_VAULT);
		if (!chave) return SEM_CHAVE;
		linha.segredos = trancarSegredos(segredosFromForm(fd), chave);
	}
	return linha;
}

/**
 * Projeto novo escrito no próprio formulário (a tela Projetos saiu em 24/12/2026): cria o dono e
 * troca o `dono_id`. Se já existe um com o mesmo nome, usa ele. Devolve a mensagem de erro, se houver.
 */
async function criarProjetoSePreciso(
	supabase: App.Locals['supabase'],
	v: ReturnType<typeof acessoFromForm>,
	fd: FormData
): Promise<string | null> {
	if (v.dono_id !== DONO_NOVO) return null;
	const nome = String(fd.get('projeto_novo') ?? '').trim().slice(0, 80);
	if (!nome) return 'Escreva o nome do projeto novo.';
	const { data: todos, error: erroLista } = await supabase.from('projetos').select('id, nome');
	if (erroLista) return erroLista.message;
	const igual = (todos ?? []).find((p) => p.nome.trim().toLowerCase() === nome.toLowerCase());
	if (igual) {
		v.dono_id = igual.id;
		return null;
	}
	const { data, error } = await supabase.from('projetos').insert({ nome }).select('id').single();
	if (error) return traduzir(error.message);
	v.dono_id = data.id;
	return null;
}

/** RLS recusando a gravação: a mensagem do Postgres não diz nada a quem está na tela. */
function traduzir(msg: string): string {
	return /row-level security/i.test(msg)
		? 'O Vault foi trancado ou você não tem permissão neste dono. Recarregue a página.'
		: msg;
}

export const actions: Actions = {
	...acoesDaChave,

	criar: async ({ request, locals }) => {
		exigirPermissao(locals, 'vault', 'editar');
		const fd = await request.formData();
		const values = acessoFromForm(fd);
		const problema = validarAcesso(values);
		if (problema) return fail(400, { erro: problema });
		const semProjeto = await criarProjetoSePreciso(locals.supabase, values, fd);
		if (semProjeto) return fail(400, { erro: semProjeto });
		const linha = linhaDoForm(values, fd);
		if (typeof linha === 'string') return fail(500, { erro: linha });

		// Acesso novo entra no fim da lista do dono.
		const coluna = `${values.escopo}_id` as 'cliente_id' | 'projeto_id' | 'pessoa_id';
		const { data: ultimo } = await locals.supabase
			.from('cliente_vault')
			.select('posicao')
			.eq(coluna, values.dono_id!)
			.order('posicao', { ascending: false })
			.limit(1)
			.maybeSingle();
		const posicao = ((ultimo?.posicao as number | undefined) ?? -1) + 1;

		const { error } = await locals.supabase.from('cliente_vault').insert({ ...linha, posicao });
		if (error) return fail(500, { erro: traduzir(error.message) });
		return { salvo: true };
	},

	atualizar: async ({ request, locals }) => {
		exigirPermissao(locals, 'vault', 'editar');
		const fd = await request.formData();
		const id = fd.get('id');
		if (typeof id !== 'string' || !id) return fail(400, { erro: 'Acesso inválido.' });
		const values = acessoFromForm(fd);
		const problema = validarAcesso(values);
		if (problema) return fail(400, { erro: problema });
		const semProjeto = await criarProjetoSePreciso(locals.supabase, values, fd);
		if (semProjeto) return fail(400, { erro: semProjeto });
		const linha = linhaDoForm(values, fd);
		if (typeof linha === 'string') return fail(500, { erro: linha });

		// `.select('id')` conta as linhas tocadas: o RLS não dá erro quando a pessoa
		// não alcança a linha, só não grava, e a tela diria "salvo" sem ter salvado.
		// O `.eq('tipo', ...)` impede um formulário de acesso de gravar por cima de um
		// registro financeiro (e apagar o sigilo dele), e o contrário.
		const { data, error } = await locals.supabase
			.from('cliente_vault')
			.update({ ...linha, updated_at: new Date().toISOString() })
			.eq('id', id)
			.eq('tipo', values.tipo)
			.select('id');
		if (error) return fail(500, { erro: traduzir(error.message) });
		if (!data?.length) return fail(403, { erro: 'Você não tem permissão para alterar este acesso.' });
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
	},

	/**
	 * Abre o sigilo de UM registro financeiro. A consulta passa pelo RLS da pessoa logada:
	 * quem não alcança a linha recebe "não encontrado", e a chave nem chega a ser usada.
	 */
	revelar: async ({ request, locals }) => {
		exigirPermissao(locals, 'vault', 'ver');
		const id = (await request.formData()).get('id');
		if (typeof id !== 'string' || !id) return fail(400, { erro: 'Registro inválido.' });
		const { data, error } = await locals.supabase
			.from('cliente_vault')
			.select('segredos')
			.eq('id', id)
			.eq('tipo', 'financeiro')
			.maybeSingle();
		if (error) return fail(500, { erro: error.message });
		if (!data) return fail(404, { erro: 'Registro não encontrado, ou você não tem permissão para ver.' });
		const guardado = data.segredos as string | null;
		if (!guardado) return { segredos: {} };
		const chave = chaveDoCofre(env.CHAVE_CRIPTOGRAFIA_VAULT);
		if (!chave) return fail(500, { erro: SEM_CHAVE });
		const segredos = destrancarSegredos(guardado, chave);
		if (!segredos) {
			return fail(500, { erro: 'Não foi possível abrir este registro: a chave de criptografia não bate com a que gravou.' });
		}
		return { segredos };
	}
};
