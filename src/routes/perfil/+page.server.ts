import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals: { supabase, user } }) => {
	const email = user?.email ?? '';

	// Vincula o auth_user_id quando ainda não estiver ligado. Ninguém se cadastra
	// sozinho: quem cria o colaborador é a tela Equipe (o banco recusa, 0121).
	const { data: colab } = await supabase
		.from('colaboradores')
		.select('*')
		.eq('email', email)
		.maybeSingle();

	if (colab && !colab.auth_user_id && user?.id) {
		await supabase.from('colaboradores').update({ auth_user_id: user.id }).eq('id', colab.id);
	}

	// Métricas da agência ligadas a este colaborador.
	let metricas = { conteudos: 0, projetos: 0, clientes: 0 };
	if (colab?.id) {
		const [t, p, c] = await Promise.all([
			// Tarefas foi aposentado; o que a pessoa "tem em mãos" agora é conteúdo.
			supabase
				.from('conteudos')
				.select('id', { count: 'exact', head: true })
				.eq('responsavel_id', colab.id)
				.neq('status', 'publicado'),
			supabase
				.from('projetos')
				.select('id', { count: 'exact', head: true })
				.eq('responsavel_id', colab.id)
				.neq('status', 'finalizado'),
			supabase
				.from('clientes')
				.select('id', { count: 'exact', head: true })
				.eq('responsavel_id', colab.id)
				.eq('status', 'ativo')
		]);
		metricas = { conteudos: t.count ?? 0, projetos: p.count ?? 0, clientes: c.count ?? 0 };
	}

	return { colab, metricas, email };
};

export const actions: Actions = {
	// Dados pessoais (nome, telefone, localização). Email é o login → só leitura.
	//
	// Cargo NÃO entra aqui: é o que define permissão. Quando gravávamos funcao/funcoes
	// direto do formulário, qualquer colaborador se marcava como "Diretor Executivo"
	// e virava super-admin (perm_nivel_efetivo tem short-circuit para ceo/admin).
	// Quem define cargo é o admin de Equipe, em /equipe. Ver migration 0039.
	salvar: async ({ request, locals: { supabase, user } }) => {
		const email = user?.email;
		if (!email) return fail(401, { error: 'Sessão expirada. Entre novamente.' });

		const fd = await request.formData();
		const nome = ((fd.get('nome') as string) ?? '').trim();
		if (!nome) return fail(400, { error: 'O nome é obrigatório.' });

		const telefone = ((fd.get('telefone') as string) ?? '').trim() || null;
		const local = ((fd.get('local') as string) ?? '').trim() || null;

		const { error } = await supabase
			.from('colaboradores')
			.update({ nome, telefone, local })
			.eq('email', email);
		if (error) return fail(500, { error: error.message });

		return { success: true };
	}
};
