// Plany — faxina das mídias soltas, uma vez por dia (cron da Vercel, vercel.json).
//
// A tela sobe o arquivo antes de gravar o post. Se a gravação falha e a tela não consegue
// apagar o que subiu (aba fechada, rede caída), o arquivo fica no bucket sem post nenhum.
// Esta rota apaga só esses: arquivo que nenhuma mídia, miniatura ou capa usa, com mais de
// 24 horas (para nunca pegar um envio em andamento). Mídia de post, publicado ou não, fica.
import { json, error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { env as envPublic } from '$env/dynamic/public';
import { createClient } from '@supabase/supabase-js';
import { BUCKET } from '$lib/plany/armazenamento';
import type { RequestHandler } from './$types';

export const config = { maxDuration: 60 };

const PAGINA = 1000;
const FOLGA_MS = 24 * 60 * 60 * 1000;

/** Só a Vercel (ou quem tiver o CRON_SECRET) roda. Sem a variável, a rota fica fechada. */
function autorizado(request: Request): boolean {
	const segredo = env.CRON_SECRET;
	return !!segredo && request.headers.get('authorization') === `Bearer ${segredo}`;
}

export const GET: RequestHandler = async ({ request }) => {
	if (!autorizado(request)) error(401, 'Não autorizado.');
	const url = envPublic.PUBLIC_SUPABASE_URL;
	const chave = env.SUPABASE_SERVICE_ROLE_KEY;
	if (!url || !chave) error(500, 'Falta SUPABASE_SERVICE_ROLE_KEY para a faxina do Plany.');
	const supabase = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });

	const objetos: { name: string; created_at: string | null }[] = [];
	for (let pagina = 0; ; pagina++) {
		const { data, error: e } = await supabase.storage.from(BUCKET).list('', { limit: PAGINA, offset: pagina * PAGINA });
		if (e) error(500, `Falha ao listar o bucket: ${e.message}`);
		objetos.push(...(data ?? []).map((o) => ({ name: o.name, created_at: o.created_at ?? null })));
		if ((data ?? []).length < PAGINA) break;
	}

	const [midias, posts] = await Promise.all([
		supabase.from('plany_midias').select('caminho_arquivo, miniatura_caminho'),
		supabase.from('plany_posts').select('capa_caminho').not('capa_caminho', 'is', null)
	]);
	if (midias.error || posts.error) error(500, `Falha ao ler as mídias: ${(midias.error ?? posts.error)?.message}`);
	const usados = new Set<string>();
	for (const m of midias.data ?? []) {
		usados.add(m.caminho_arquivo);
		if (m.miniatura_caminho) usados.add(m.miniatura_caminho);
	}
	for (const p of posts.data ?? []) if (p.capa_caminho) usados.add(p.capa_caminho);

	const limite = Date.now() - FOLGA_MS;
	const soltos = objetos
		.filter((o) => !usados.has(o.name) && o.created_at && new Date(o.created_at).getTime() < limite)
		.map((o) => o.name);
	if (soltos.length) {
		const { error: e } = await supabase.storage.from(BUCKET).remove(soltos);
		if (e) error(500, `Falha ao apagar: ${e.message}`);
	}
	return json({ ok: true, arquivos: objetos.length, apagados: soltos.length });
};
