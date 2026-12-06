import { describe, expect, it } from 'vitest';
import { classificarErro, linkDoPost, mensagemDoRetorno, montarContainers, urlDeLogin, type PostParaMontar } from './instagram';

const base: PostParaMontar = {
	tipo: 'feed_foto',
	legenda: 'Oferta da semana #promo',
	colaboradores: [],
	texto_alternativo: null,
	capa_url: null,
	capa_momento_ms: null,
	mostrar_no_feed: true
};
const foto = (ordem: number, url = `https://x.supabase.co/storage/v1/object/public/plany-midias/${ordem}.jpg`) => ({ tipo: 'imagem' as const, url_publica: url, ordem });
const video = (ordem: number) => ({ tipo: 'video' as const, url_publica: `https://x.supabase.co/v/${ordem}.mp4`, ordem });

describe('login unificado', () => {
	it('monta o endereço da Meta com config_id e sem scope', () => {
		const u = new URL(urlDeLogin({ appId: '123', configId: '456', redirectUri: 'https://dspace.verts.me/dtools/plany/contas/instagram/retorno', estado: 'abc' }));
		expect(u.origin + u.pathname).toBe('https://www.facebook.com/dialog/oauth');
		expect(Object.fromEntries(u.searchParams)).toEqual({
			client_id: '123',
			config_id: '456',
			redirect_uri: 'https://dspace.verts.me/dtools/plany/contas/instagram/retorno',
			response_type: 'code',
			override_default_response_type: 'true',
			state: 'abc'
		});
	});

	it('traduz o código da volta em mensagem, e ignora código desconhecido', () => {
		expect(mensagemDoRetorno(new URLSearchParams('instagram=conectada&usuario=digitaldunamis'))).toEqual({
			ok: true,
			texto: '@digitaldunamis está conectada. Os posts dela passam a sair no Instagram de verdade.'
		});
		expect(mensagemDoRetorno(new URLSearchParams('instagram=varias&contas=@a, @b'))?.texto).toContain('@a, @b');
		expect(mensagemDoRetorno(new URLSearchParams('instagram=toString'))).toBeNull();
		expect(mensagemDoRetorno(new URLSearchParams('x=1'))).toBeNull();
	});
});

describe('montarContainers', () => {
	it('foto no feed: imagem, legenda, texto alternativo e colaboradores sem @', () => {
		const r = montarContainers({ ...base, texto_alternativo: ' Caneca azul ', colaboradores: ['@loja.mari', 'rede_bazzar', ' '] }, [foto(1)]);
		expect(r.filhos).toEqual([]);
		expect(r.principal).toEqual({
			image_url: foto(1).url_publica,
			caption: 'Oferta da semana #promo',
			alt_text: 'Caneca azul',
			collaborators: '["loja.mari","rede_bazzar"]'
		});
	});

	it('carrossel: um filho por mídia, na ordem, e o principal sem children (vem depois)', () => {
		const r = montarContainers({ ...base, tipo: 'carrossel', texto_alternativo: 'Fotos' }, [video(2), foto(1)]);
		expect(r.filhos).toEqual([
			{ is_carousel_item: 'true', image_url: foto(1).url_publica, alt_text: 'Fotos' },
			{ is_carousel_item: 'true', media_type: 'VIDEO', video_url: video(2).url_publica }
		]);
		expect(r.principal).toEqual({ media_type: 'CAROUSEL', caption: 'Oferta da semana #promo' });
	});

	it('reels: capa por arquivo tem prioridade; sem ela, o momento do vídeo', () => {
		const comCapa = montarContainers({ ...base, tipo: 'reels', capa_url: 'https://x/capa.jpg', capa_momento_ms: 1500, mostrar_no_feed: false }, [video(1)]);
		expect(comCapa.principal).toMatchObject({ media_type: 'REELS', share_to_feed: 'false', cover_url: 'https://x/capa.jpg' });
		expect(comCapa.principal).not.toHaveProperty('thumb_offset');
		const comMomento = montarContainers({ ...base, tipo: 'reels', capa_momento_ms: 1500 }, [video(1)]);
		expect(comMomento.principal).toMatchObject({ thumb_offset: '1500', share_to_feed: 'true' });
	});

	it('stories: só a mídia, sem legenda nem colaboradores', () => {
		expect(montarContainers({ ...base, tipo: 'story_foto', colaboradores: ['a'] }, [foto(1)]).principal).toEqual({ media_type: 'STORIES', image_url: foto(1).url_publica });
		expect(montarContainers({ ...base, tipo: 'story_video' }, [video(1)]).principal).toEqual({ media_type: 'STORIES', video_url: video(1).url_publica });
	});

	it('legenda vazia não vai', () => {
		expect(montarContainers({ ...base, legenda: '' }, [foto(1)]).principal).not.toHaveProperty('caption');
	});
});

describe('classificarErro', () => {
	it('chave inválida ou sem permissão: definitivo e perde a conexão', () => {
		expect(classificarErro({ code: 190, message: 'Error validating access token' }, 400, 'loja')).toMatchObject({ tipo: 'definitivo', perdeuConexao: true });
		expect(classificarErro({ code: 10 }, 403, 'loja')).toMatchObject({ tipo: 'definitivo', perdeuConexao: true });
		expect(classificarErro({ code: 200 }, 403, 'loja').mensagem).toContain('@loja');
	});
	it('limite de chamadas, rede caída e erro passageiro: temporário', () => {
		expect(classificarErro({ code: 4 }, 400, 'a').tipo).toBe('temporario');
		expect(classificarErro(null, null, 'a').tipo).toBe('temporario');
		expect(classificarErro({ code: 2, is_transient: true }, 500, 'a').tipo).toBe('temporario');
		expect(classificarErro(null, 502, 'a').tipo).toBe('temporario');
	});
	it('mídia que o Instagram não baixa ou recusa: definitivo, sem mexer na conta', () => {
		expect(classificarErro({ code: 9004 }, 400, 'a')).toMatchObject({ tipo: 'definitivo', perdeuConexao: false });
		expect(classificarErro({ code: 36003 }, 400, 'a').mensagem).toContain('recusou a mídia');
		expect(classificarErro({ code: 100, error_subcode: 2207026 }, 400, 'a').mensagem).toContain('recusou a mídia');
	});
	it('o detalhe técnico leva o código, a mensagem e o fbtrace', () => {
		const t = classificarErro({ code: 100, error_subcode: 33, message: 'Invalid parameter', fbtrace_id: 'Abc' }, 400, 'a').tecnico;
		expect(t).toBe('HTTP 400 · código 100/33 · Invalid parameter · fbtrace Abc');
	});
});

it('linkDoPost: só aceita link do instagram.com; sem ele, o perfil', () => {
	expect(linkDoPost('https://www.instagram.com/p/Cx1/', 'loja')).toBe('https://www.instagram.com/p/Cx1/');
	expect(linkDoPost('https://evil.example/p', 'loja')).toBe('https://www.instagram.com/loja/');
	expect(linkDoPost(null, 'loja')).toBe('https://www.instagram.com/loja/');
});
