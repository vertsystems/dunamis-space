import { describe, expect, it } from 'vitest';
import { planoDeLimpeza, podeDuplicar, type MidiaGuardada, type PostGuardado } from './limpeza';

const agora = new Date('2026-12-20T12:00:00Z');
const ha = (horas: number) => new Date(agora.getTime() - horas * 3_600_000).toISOString();
const post = (id: string, status: PostGuardado['status'], publicado_em: string | null = null, capa_caminho: string | null = null): PostGuardado => ({ id, status, publicado_em, capa_caminho });
const midia = (id: string, post_id: string, arquivo: string, extra: Partial<MidiaGuardada> = {}): MidiaGuardada => ({
	id,
	post_id,
	caminho_arquivo: arquivo,
	miniatura_caminho: arquivo.replace(/\.\w+$/, '-mini.jpg'),
	arquivo_apagado_em: null,
	...extra
});

describe('limpeza das mídias publicadas', () => {
	it('publicado há mais de 1 dia: o arquivo sai e a mídia é marcada; a miniatura não entra na lista', () => {
		const plano = planoDeLimpeza([midia('m1', 'p1', 'a.mp4')], [post('p1', 'publicado', ha(25))], agora);
		expect(plano).toEqual({ arquivos: ['a.mp4'], midias: ['m1'], capas: [] });
	});

	it('publicado há menos de 1 dia fica', () => {
		expect(planoDeLimpeza([midia('m1', 'p1', 'a.mp4')], [post('p1', 'publicado', ha(23))], agora).arquivos).toEqual([]);
	});

	it('rascunho, agendado, publicando, erro e cancelado nunca são apagados', () => {
		for (const status of ['rascunho', 'agendado', 'publicando', 'erro', 'cancelado'] as const) {
			expect(planoDeLimpeza([midia('m1', 'p1', 'a.jpg')], [post('p1', status, ha(100))], agora).arquivos).toEqual([]);
		}
	});

	it('arquivo dividido entre datas só sai quando a última publicação passou de 1 dia', () => {
		const midias = [midia('m1', 'p1', 'a.jpg'), midia('m2', 'p2', 'a.jpg'), midia('m3', 'p3', 'a.jpg')];
		const antes = planoDeLimpeza(midias, [post('p1', 'publicado', ha(72)), post('p2', 'publicado', ha(30)), post('p3', 'agendado')], agora);
		expect(antes.arquivos).toEqual([]);
		const depois = planoDeLimpeza(midias, [post('p1', 'publicado', ha(72)), post('p2', 'publicado', ha(30)), post('p3', 'publicado', ha(25))], agora);
		expect(depois).toEqual({ arquivos: ['a.jpg'], midias: ['m1', 'm2', 'm3'], capas: [] });
	});

	it('foto sem miniatura (enviada antes de 15/12/2026) fica: sem ela o post some do calendário', () => {
		const plano = planoDeLimpeza([midia('m1', 'p1', 'a.jpg', { miniatura_caminho: null })], [post('p1', 'publicado', ha(100))], agora);
		expect(plano.arquivos).toEqual([]);
	});

	it('o que já foi apagado não entra de novo', () => {
		const plano = planoDeLimpeza([midia('m1', 'p1', 'a.jpg', { arquivo_apagado_em: ha(2) })], [post('p1', 'publicado', ha(100))], agora);
		expect(plano).toEqual({ arquivos: [], midias: [], capas: [] });
	});

	it('a capa própria do Reels sai junto, com a mesma regra', () => {
		const posts = [post('p1', 'publicado', ha(30), 'c-capa.jpg'), post('p2', 'publicado', ha(2), 'd-capa.jpg')];
		const plano = planoDeLimpeza([midia('m1', 'p1', 'a.mp4'), midia('m2', 'p2', 'b.mp4')], posts, agora);
		expect(plano).toEqual({ arquivos: ['a.mp4', 'c-capa.jpg'], midias: ['m1'], capas: ['p1'] });
	});

	it('data ilegível e mídia de post que não veio na leitura não apagam nada', () => {
		expect(planoDeLimpeza([midia('m1', 'p1', 'a.jpg')], [post('p1', 'publicado', 'ontem')], agora).arquivos).toEqual([]);
		expect(planoDeLimpeza([midia('m1', 'p9', 'a.jpg')], [], agora).arquivos).toEqual([]);
	});

	it('sem os arquivos o post não pode mais ser duplicado', () => {
		expect(podeDuplicar({ midias: [{ arquivo_apagado_em: null }] })).toBe(true);
		expect(podeDuplicar({ midias: [{ arquivo_apagado_em: null }, { arquivo_apagado_em: ha(1) }] })).toBe(false);
	});
});
