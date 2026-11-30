import { exigirPermissao } from '$lib/server/permissao';
import type { ClientePlany } from '$lib/plany/tipos';
import type { LayoutServerLoad } from './$types';

// Plany (prévia de 30/11/2026): por enquanto só os clientes ativos vêm do banco. As contas
// e os posts são de exemplo e moram no navegador (src/lib/plany/estado.svelte.ts).
export const load: LayoutServerLoad = async ({ locals, parent }) => {
	exigirPermissao(locals, 'plany', 'ver');
	const [{ perfil }, { data, error }] = await Promise.all([
		parent(),
		locals.supabase.from('clientes').select('id, nome, logo_url').eq('status', 'ativo').order('nome')
	]);
	if (error) console.error('Plany: clientes', error.message);
	const p = perfil as { id?: string; nome?: string } | null;
	return {
		clientes: (data ?? []) as ClientePlany[],
		usuario: { id: p?.id ?? '', nome: p?.nome ?? 'Você' }
	};
};
