// Plany — o robô de publicação. Quem chama é o pg_cron do Supabase, a cada minuto, só
// quando há post na hora (função plany_robo_chamar, migration 0114). A Vercel não serve
// aqui: os crons dela no dspace rodam no máximo uma vez por dia.
//
// O segredo que o pg_cron manda nasceu no Vault do Supabase e só existe lá: a rota confere
// pelo próprio banco (plany_robo_segredo_ok), sem variável nova na Vercel. A rodada em si
// está em $lib/server/planyRobo; o Publicador Instagram, em $lib/server/plany/.
import { json, error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { env as envPublic } from '$env/dynamic/public';
import { createClient } from '@supabase/supabase-js';
import { rodarRobo } from '$lib/server/planyRobo';
import { PublicadorSimulado } from '$lib/plany/publicadorSimulado';
import { publicadorReal } from '$lib/server/plany/contasReais';
import type { RequestHandler } from './$types';

export const config = { maxDuration: 60 };

const rodar: RequestHandler = async ({ request }) => {
	const segredo = request.headers.get('authorization')?.match(/^Bearer (\S{32,})$/)?.[1];
	if (!segredo) error(401, 'Não autorizado.');

	const url = envPublic.PUBLIC_SUPABASE_URL;
	const chave = env.SUPABASE_SERVICE_ROLE_KEY;
	if (!url || !chave) error(500, 'Falta SUPABASE_SERVICE_ROLE_KEY para o robô do Plany.');
	const supabase = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });

	const { data: ok, error: e } = await supabase.rpc('plany_robo_segredo_ok', { p_segredo: segredo });
	if (e) error(500, `Falha ao conferir o segredo: ${e.message}`);
	if (ok !== true) error(401, 'Não autorizado.');

	try {
		// Conta simulada → Publicador Simulado; conta real → Publicador Instagram (Fase 2). Sem as
		// variáveis da Meta, o real fica null e o post da conta real vai para Erro com o aviso.
		return json({ ok: true, ...(await rodarRobo(supabase, { simulada: new PublicadorSimulado(), real: publicadorReal(supabase) })) });
	} catch (falha) {
		console.error('[plany] robô', falha);
		error(500, 'A rodada do robô falhou.');
	}
};

export const POST = rodar;
export const GET = rodar;
