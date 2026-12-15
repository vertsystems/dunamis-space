import { describe, expect, it } from 'vitest';
import { desdobrar, quantosPosts } from './lote';
import type { TipoMidia } from './tipos';

const m = (id: string, tipo: TipoMidia = 'imagem') => ({ id, tipo });
const D1 = '2026-12-20T21:00:00.000Z';
const D2 = '2026-12-21T21:00:00.000Z';

describe('de um envio para os posts', () => {
	it('Feed com 1 foto é um post de foto; com 2 ou mais, um carrossel só', () => {
		expect(desdobrar('feed', [m('a')], [D1])).toEqual([{ tipo: 'feed_foto', midias: [m('a')], agendado_para: D1, atraso_min: 0 }]);
		const tres = [m('a'), m('b', 'video'), m('c')];
		expect(desdobrar('feed', tres, [D1])).toEqual([{ tipo: 'carrossel', midias: tres, agendado_para: D1, atraso_min: 0 }]);
	});

	it('Reels é sempre um post', () => {
		expect(desdobrar('reels', [m('v', 'video')], [D1]).map((p) => p.tipo)).toEqual(['reels']);
	});

	it('Story: cada mídia vira um post, do tipo dela, um minuto depois do anterior', () => {
		const posts = desdobrar('story', [m('a'), m('b', 'video'), m('c')], [D1]);
		expect(posts.map((p) => p.tipo)).toEqual(['story_foto', 'story_video', 'story_foto']);
		expect(posts.map((p) => p.midias.map((x) => x.id))).toEqual([['a'], ['b'], ['c']]);
		expect(posts.map((p) => p.agendado_para)).toEqual(['2026-12-20T21:00:00.000Z', '2026-12-20T21:01:00.000Z', '2026-12-20T21:02:00.000Z']);
		expect(posts.map((p) => p.atraso_min)).toEqual([0, 1, 2]);
	});

	it('várias datas: o mesmo conteúdo em cada uma, na ordem das datas', () => {
		const carrossel = desdobrar('feed', [m('a'), m('b')], [D1, D2]);
		expect(carrossel.map((p) => [p.tipo, p.agendado_para, p.midias.length])).toEqual([['carrossel', D1, 2], ['carrossel', D2, 2]]);

		const stories = desdobrar('story', [m('a'), m('b')], [D1, D2]);
		expect(stories.map((p) => [p.midias[0].id, p.agendado_para])).toEqual([
			['a', '2026-12-20T21:00:00.000Z'],
			['b', '2026-12-20T21:01:00.000Z'],
			['a', '2026-12-21T21:00:00.000Z'],
			['b', '2026-12-21T21:01:00.000Z']
		]);
	});

	it('sem data (rascunho ou publicar agora) é um envio só; o atraso guarda a ordem dos stories', () => {
		expect(desdobrar('feed', [m('a')], [])).toEqual([{ tipo: 'feed_foto', midias: [m('a')], agendado_para: null, atraso_min: 0 }]);
		const stories = desdobrar('story', [m('a'), m('b')], [null]);
		expect(stories.map((p) => [p.agendado_para, p.atraso_min])).toEqual([[null, 0], [null, 1]]);
	});

	it('rascunho de story sem mídia ainda é um post', () => {
		expect(desdobrar('story', [], [D1])).toEqual([{ tipo: 'story_foto', midias: [], agendado_para: D1, atraso_min: 0 }]);
	});

	it('a conta de quantos posts bate com o desdobramento', () => {
		for (const [formato, n, datas] of [['feed', 3, 2], ['story', 10, 3], ['story', 0, 1], ['reels', 1, 4], ['story', 4, 0]] as const) {
			const midias = Array.from({ length: n }, (_, i) => m(String(i)));
			const ds = Array.from({ length: datas }, (_, i) => new Date(Date.parse(D1) + i * 86_400_000).toISOString());
			expect(quantosPosts(formato, n, datas)).toBe(desdobrar(formato, midias, ds).length);
		}
	});
});
