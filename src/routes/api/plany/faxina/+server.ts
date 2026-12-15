// Plany — faxina do bucket, uma vez por dia (cron da Vercel, vercel.json). Duas limpezas:
//
// 1. Mídia de post PUBLICADO há mais de 1 dia: sai o arquivo original (e a capa própria do
//    Reels), fica a miniatura, e a mídia é marcada com arquivo_apagado_em. A regra é de
//    $lib/plany/limpeza (pedido do Bruno, 15/12/2026). Primeiro apaga, depois marca: se a
//    marca falhar, a próxima faxina tenta apagar de novo (apagar o que já não existe não dá
//    erro) e marca. Ao contrário, ficaria marcado um arquivo que ainda ocupa espaço.
// 2. Arquivo solto: a tela sobe o arquivo antes de gravar o post. Se a gravação falha e a
//    tela não consegue apagar o que subiu (aba fechada, rede caída), ele fica no bucket sem
//    post nenhum. Sai o que nenhuma mídia, miniatura ou capa usa, com mais de 24 horas (para
//    nunca pegar um envio em andamento).
//
// Mídia de post que ainda não saiu (rascunho, agendado, erro) e de post cancelado fica.
import { json, error } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { env as envPublic } from '$env/dynamic/public';
import { createClient } from '@supabase/supabase-js';
import { BUCKET } from '$lib/plany/armazenamento';
import { planoDeLimpeza, type MidiaGuardada, type PostGuardado } from '$lib/plany/limpeza';
import type { RequestHandler } from './$types';

export const config = { maxDuration: 60 };

const PAGINA = 1000;
const FOLGA_MS = 24 * 60 * 60 * 1000;
/** Quantos ids ou arquivos por pedido: os ids vão no endereço, e ele tem limite. */
const LOTE = 100;

const emLotes = <T,>(lista: T[]) => Array.from({ length: Math.ceil(lista.length / LOTE) }, (_, i) => lista.slice(i * LOTE, (i + 1) * LOTE));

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

	// O banco devolve no máximo 1000 linhas por pedido: lê página por página, senão uma
	// mídia que ficou de fora pareceria arquivo solto e seria apagada.
	const lerTudo = async <T,>(tabela: string, colunas: string): Promise<T[]> => {
		const linhas: T[] = [];
		for (let de = 0; ; de += PAGINA) {
			const { data, error: e } = await supabase.from(tabela).select(colunas).order('id').range(de, de + PAGINA - 1);
			if (e) error(500, `Falha ao ler ${tabela}: ${e.message}`);
			linhas.push(...((data ?? []) as T[]));
			if ((data ?? []).length < PAGINA) return linhas;
		}
	};
	const [midias, posts] = await Promise.all([
		lerTudo<MidiaGuardada>('plany_midias', 'id, post_id, caminho_arquivo, miniatura_caminho, arquivo_apagado_em'),
		lerTudo<PostGuardado>('plany_posts', 'id, status, publicado_em, capa_caminho')
	]);

	// 1. Publicados há mais de 1 dia.
	const plano = planoDeLimpeza(midias, posts);
	for (const lote of emLotes(plano.arquivos)) {
		const { error: e } = await supabase.storage.from(BUCKET).remove(lote);
		if (e) error(500, `Falha ao apagar as mídias publicadas: ${e.message}`);
	}
	const agora = new Date().toISOString();
	for (const lote of emLotes(plano.midias)) {
		const { error: e } = await supabase.from('plany_midias').update({ arquivo_apagado_em: agora }).in('id', lote);
		if (e) error(500, `Falha ao marcar as mídias apagadas: ${e.message}`);
	}
	for (const lote of emLotes(plano.capas)) {
		const { error: e } = await supabase.from('plany_posts').update({ capa_caminho: null, capa_url: null }).in('id', lote);
		if (e) error(500, `Falha ao tirar as capas apagadas: ${e.message}`);
	}

	// 2. Soltos.
	const saiu = new Set(plano.arquivos);
	const usados = new Set<string>();
	for (const m of midias) {
		usados.add(m.caminho_arquivo);
		if (m.miniatura_caminho) usados.add(m.miniatura_caminho);
	}
	for (const p of posts) if (p.capa_caminho) usados.add(p.capa_caminho);

	const limite = Date.now() - FOLGA_MS;
	const soltos = objetos
		.filter((o) => !usados.has(o.name) && !saiu.has(o.name) && o.created_at && new Date(o.created_at).getTime() < limite)
		.map((o) => o.name);
	for (const lote of emLotes(soltos)) {
		const { error: e } = await supabase.storage.from(BUCKET).remove(lote);
		if (e) error(500, `Falha ao apagar: ${e.message}`);
	}
	return json({ ok: true, arquivos: objetos.length, publicados: plano.arquivos.length, apagados: soltos.length });
};
