import { describe, expect, it, vi } from 'vitest';
import { GRAPH } from '$lib/plany/instagram';
import type { ContaSocial, Post, PostMidia } from '$lib/plany/tipos';
import { PublicadorInstagram } from './publicadorInstagram';

type Rota = (corpo: URLSearchParams, url: URL) => { status?: number; json: unknown } | Promise<{ status?: number; json: unknown }>;

/** Uma Graph API de mentira: responde por "MÉTODO caminho" e guarda cada chamada. */
function graphFalsa(rotas: Record<string, Rota | Rota[]>) {
	const chamadas: { metodo: string; caminho: string; corpo: URLSearchParams; url: string; auth: string | null }[] = [];
	const busca = vi.fn(async (entrada: string | URL | Request, init?: RequestInit) => {
		const url = new URL(String(entrada));
		const metodo = init?.method ?? 'GET';
		const caminho = url.pathname.replace(new URL(GRAPH).pathname + '/', '');
		const corpo = new URLSearchParams(typeof init?.body === 'string' ? init.body : '');
		const auth = new Headers(init?.headers).get('authorization');
		chamadas.push({ metodo, caminho, corpo, url: url.toString(), auth });
		const chave = `${metodo} ${caminho}`;
		const r = rotas[chave];
		if (!r) return new Response(JSON.stringify({ error: { message: `sem rota ${chave}`, code: 100 } }), { status: 400 });
		const resp = await (Array.isArray(r) ? (r.length > 1 ? r.shift()! : r[0]) : r)(corpo, url);
		return new Response(JSON.stringify(resp.json), { status: resp.status ?? 200 });
	});
	return { busca: busca as unknown as typeof fetch, chamadas };
}

const conta = { id: 'conta-1', usuario: 'digitaldunamis', modo: 'real', ig_user_id: '1784', status: 'conectada' } as ContaSocial;
const midia = (ordem: number, tipo: 'imagem' | 'video' = 'imagem') =>
	({ ordem, tipo, url_publica: `https://x.supabase.co/storage/v1/object/public/plany-midias/${ordem}.${tipo === 'video' ? 'mp4' : 'jpg'}` }) as PostMidia;
const post = (extra: Partial<Post> = {}) =>
	({
		id: 'post-1',
		tipo: 'feed_foto',
		legenda: 'Oi',
		colaboradores: [],
		texto_alternativo: null,
		capa_url: null,
		capa_momento_ms: null,
		mostrar_no_feed: true,
		ig_container_id: null,
		...extra
	}) as Post;

function montar(rotas: Record<string, Rota | Rota[]>, chave: string | null = 'CHAVE-TESTE') {
	const g = graphFalsa(rotas);
	let relogio = 0;
	const guardados: (string | null)[] = [];
	const semConexao: string[] = [];
	const pub = new PublicadorInstagram({
		busca: g.busca,
		lerChave: async () => chave,
		guardarContainer: async (_p, c) => void guardados.push(c),
		perdeuConexao: async (_c, m) => void semConexao.push(m),
		agora: () => relogio,
		esperar: async (ms) => void (relogio += ms),
		prazoMs: 10_000,
		intervaloMs: 3_000
	});
	return { pub, ...g, guardados, semConexao };
}

const pronto: Rota = () => ({ json: { status_code: 'FINISHED' } });

describe('Publicador Instagram', () => {
	it('foto no feed: cria, espera, publica e devolve o permalink; a chave vai só no cabeçalho', async () => {
		const t = montar({
			'POST 1784/media': (c) => ({ json: { id: c.get('image_url')?.endsWith('1.jpg') ? 'c1' : 'errado' } }),
			'GET c1': pronto,
			'POST 1784/media_publish': (c) => ({ json: { id: c.get('creation_id') === 'c1' ? 'm1' : 'errado' } }),
			'GET m1': () => ({ json: { permalink: 'https://www.instagram.com/p/ABC/' } })
		});
		const r = await t.pub.publicar(post(), [midia(1)], conta);
		expect(r).toEqual({ ok: true, mediaId: 'm1', link: 'https://www.instagram.com/p/ABC/' });
		expect(t.guardados).toEqual(['c1']);
		expect(t.chamadas.every((c) => c.auth === 'Bearer CHAVE-TESTE' && !c.url.includes('CHAVE-TESTE'))).toBe(true);
	});

	it('carrossel: filhos na ordem, e o principal recebe os IDs juntos', async () => {
		let n = 0;
		const t = montar({
			'POST 1784/media': (c) => ({ json: { id: c.get('media_type') === 'CAROUSEL' ? `pai:${c.get('children')}` : `f${++n}` } }),
			'GET f1': pronto,
			'GET f2': pronto,
			'GET pai:f1,f2': pronto,
			'POST 1784/media_publish': () => ({ json: { id: 'm9' } }),
			'GET m9': () => ({ json: {} })
		});
		const r = await t.pub.publicar(post({ tipo: 'carrossel' }), [midia(2, 'video'), midia(1)], conta);
		expect(r).toEqual({ ok: true, mediaId: 'm9', link: 'https://www.instagram.com/digitaldunamis/' });
		const criados = t.chamadas.filter((c) => c.caminho === '1784/media');
		expect(criados.map((c) => c.corpo.get('image_url') ?? c.corpo.get('video_url') ?? c.corpo.get('children'))).toEqual([
			midia(1).url_publica,
			midia(2, 'video').url_publica,
			'f1,f2'
		]);
	});

	it('vídeo que não fica pronto no prazo: falha temporária e guarda o container; a próxima tentativa reaproveita', async () => {
		const t = montar({
			'POST 1784/media': () => ({ json: { id: 'cv' } }),
			'GET cv': () => ({ json: { status_code: 'IN_PROGRESS' } })
		});
		const r = await t.pub.publicar(post({ tipo: 'reels' }), [midia(1, 'video')], conta);
		expect(r).toMatchObject({ ok: false, tipo: 'temporario' });
		expect(t.guardados).toEqual(['cv']);

		const t2 = montar({
			'GET cv': pronto,
			'POST 1784/media_publish': () => ({ json: { id: 'm2' } }),
			'GET m2': () => ({ json: { permalink: 'https://www.instagram.com/reel/X/' } })
		});
		const r2 = await t2.pub.publicar(post({ tipo: 'reels', ig_container_id: 'cv' }), [midia(1, 'video')], conta);
		expect(r2).toMatchObject({ ok: true, mediaId: 'm2' });
		expect(t2.chamadas.some((c) => c.caminho === '1784/media')).toBe(false);
	});

	it('container anterior já publicado: não publica de novo', async () => {
		const t = montar({ 'GET cx': () => ({ json: { status_code: 'PUBLISHED' } }) });
		const r = await t.pub.publicar(post({ ig_container_id: 'cx' }), [midia(1)], conta);
		expect(r).toMatchObject({ ok: true, mediaId: 'cx' });
		expect(t.chamadas.map((c) => c.caminho)).toEqual(['cx']);
	});

	it('sem resposta sobre o container anterior: tenta depois, sem criar outro (evita post duplicado)', async () => {
		const t = montar({ 'GET cx': () => ({ status: 503, json: {} }) });
		const r = await t.pub.publicar(post({ ig_container_id: 'cx' }), [midia(1)], conta);
		expect(r).toMatchObject({ ok: false, tipo: 'temporario' });
		expect(t.chamadas.some((c) => c.caminho === '1784/media')).toBe(false);
	});

	it('container anterior vencido: limpa e cria outro', async () => {
		const t = montar({
			'GET velho': () => ({ json: { status_code: 'EXPIRED' } }),
			'POST 1784/media': () => ({ json: { id: 'novo' } }),
			'GET novo': pronto,
			'POST 1784/media_publish': () => ({ json: { id: 'm3' } }),
			'GET m3': () => ({ json: {} })
		});
		const r = await t.pub.publicar(post({ ig_container_id: 'velho' }), [midia(1)], conta);
		expect(r).toMatchObject({ ok: true, mediaId: 'm3' });
		expect(t.guardados).toEqual([null, 'novo']);
	});

	it('chave inválida (190): definitivo e a conta perde a conexão', async () => {
		const t = montar({ 'POST 1784/media': () => ({ status: 400, json: { error: { code: 190, message: 'Error validating access token' } } }) });
		const r = await t.pub.publicar(post(), [midia(1)], conta);
		expect(r).toMatchObject({ ok: false, tipo: 'definitivo' });
		expect(t.semConexao).toHaveLength(1);
		expect(t.semConexao[0]).toContain('@digitaldunamis');
	});

	it('mídia recusada no processamento (ERROR): definitivo e limpa o container', async () => {
		const t = montar({
			'POST 1784/media': () => ({ json: { id: 'ce' } }),
			'GET ce': () => ({ json: { status_code: 'ERROR', status: 'Error: 2207026' } })
		});
		const r = await t.pub.publicar(post(), [midia(1)], conta);
		expect(r).toMatchObject({ ok: false, tipo: 'definitivo' });
		expect(r.ok === false && r.tecnico).toContain('2207026');
		expect(t.guardados).toEqual(['ce', null]);
		expect(t.semConexao).toHaveLength(0);
	});

	it('sem chave guardada ou conta simulada: definitivo, sem chamar a Meta', async () => {
		const t = montar({}, null);
		expect(await t.pub.publicar(post(), [midia(1)], conta)).toMatchObject({ ok: false, tipo: 'definitivo' });
		expect(t.semConexao).toHaveLength(1);
		expect(await t.pub.publicar(post(), [midia(1)], { ...conta, modo: 'simulada' })).toMatchObject({ ok: false, tipo: 'definitivo' });
		expect(t.chamadas).toHaveLength(0);
	});
});
