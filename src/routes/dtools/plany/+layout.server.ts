import { exigirPermissao } from '$lib/server/permissao';
import { temNivel } from '$lib/permissoes';
import type { ClientePlany, ContaSocial, Post } from '$lib/plany/tipos';
import type { LayoutServerLoad } from './$types';

/** Posts publicados e cancelados mais antigos que isto não descem (o calendário mostra 6 meses para trás). */
const DIAS_PARA_TRAS = 180;

// Plany: clientes, contas e posts (com as mídias) do banco, pelo RLS do módulo 'plany'.
// Cada ação da tela chama invalidate('plany:dados') e isto recarrega.
export const load: LayoutServerLoad = async ({ locals, parent, depends }) => {
	exigirPermissao(locals, 'plany', 'ver');
	depends('plany:dados');
	const desde = new Date(Date.now() - DIAS_PARA_TRAS * 86_400_000).toISOString();
	const [{ perfil }, clientes, contas, posts] = await Promise.all([
		parent(),
		// só nome, logo e status, pela função do Plany: quem tem só o Plany não lê o cadastro
		locals.supabase.rpc('plany_clientes'),
		locals.supabase
			.from('plany_contas')
			.select('id, cliente_id, rede, modo, usuario, nome_exibicao, foto_url, ig_user_id, token_expira_em, status, ultimo_erro, criado_em')
			.order('usuario'),
		locals.supabase
			.from('plany_posts')
			.select('*, midias:plany_midias(*)')
			// o que ainda está em andamento desce sempre; o que já terminou, só dos últimos 6 meses
			.or(`agendado_para.gte."${desde}",agendado_para.is.null,status.in.(rascunho,agendado,publicando,erro)`)
			.order('agendado_para', { ascending: true, nullsFirst: false })
			.limit(3000)
	]);
	for (const [nome, r] of [['clientes', clientes], ['contas', contas], ['posts', posts]] as const)
		if (r.error) console.error(`Plany: ${nome}`, r.error.message);

	const comConta = new Set((contas.data ?? []).map((c) => c.cliente_id));
	const p = perfil as { id?: string; nome?: string } | null;
	return {
		// os ativos e os que já têm conta (um cliente em pausa continua com os posts dele)
		clientes: ((clientes.data ?? []) as { id: string; nome: string; logo_url: string | null; status: string }[])
			.filter((c) => c.status === 'ativo' || comConta.has(c.id))
			.map((c) => ({ id: c.id, nome: c.nome, logo_url: c.logo_url, ativo: c.status === 'ativo' })) as ClientePlany[],
		contas: (contas.data ?? []) as ContaSocial[],
		posts: (posts.data ?? []).map((x) => ({
			...x,
			midias: [...((x.midias ?? []) as Post['midias'])].sort((a, b) => a.ordem - b.ordem)
		})) as Post[],
		usuario: { id: p?.id ?? '', nome: p?.nome ?? 'Você' },
		podeEditar: temNivel(locals.permissoes, 'plany', 'editar')
	};
};
