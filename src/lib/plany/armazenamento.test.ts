import { describe, expect, it } from 'vitest';
import { caminhoDaCapa, caminhoDaMiniatura, caminhoValido, medidasDaFoto, problemaDoTeto, urlPublica } from './armazenamento';

const ID = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b';

describe('nomes no armazenamento', () => {
	it('aceita só o nome que a tela gera', () => {
		expect(caminhoValido(`${ID}.jpg`)).toBe(true);
		expect(caminhoValido(`${ID}.mp4`)).toBe(true);
		expect(caminhoValido(`${ID}.mov`)).toBe(true);
		expect(caminhoValido(caminhoDaMiniatura(ID))).toBe(true);
		expect(caminhoValido(caminhoDaCapa(ID))).toBe(true);
		expect(caminhoValido('Promoção Natal (1).png')).toBe(false);
		expect(caminhoValido(`../${ID}.jpg`)).toBe(false);
		expect(caminhoValido(`pasta/${ID}.jpg`)).toBe(false);
		expect(caminhoValido(`${ID}.png`)).toBe(false);
		expect(caminhoValido(null)).toBe(false);
	});
	it('monta o link público do bucket', () => {
		expect(urlPublica('https://abc.supabase.co/', `${ID}.jpg`)).toBe(`https://abc.supabase.co/storage/v1/object/public/plany-midias/${ID}.jpg`);
	});
});

describe('teto do armazenamento', () => {
	it('até 50 MB passa; acima, explica', () => {
		expect(problemaDoTeto(50 * 1024 * 1024)).toBeNull();
		expect(problemaDoTeto(null)).toBeNull();
		expect(problemaDoTeto(60 * 1024 * 1024)).toBe('O arquivo tem 60 MB, e o armazenamento do dspace aceita até 50 MB por arquivo. Exporte uma versão mais leve.');
	});
});

describe('medidas da foto', () => {
	it('feed: reduz até 1440 de largura, sem cortar', () => {
		expect(medidasDaFoto(3000, 3750, 'feed_foto').saida).toEqual({ largura: 1440, altura: 1800 });
		expect(medidasDaFoto(1080, 1350, 'feed_foto').saida).toEqual({ largura: 1080, altura: 1350 });
	});
	it('9:16 no feed, recortada em 4:5 pelo centro', () => {
		const m = medidasDaFoto(1080, 1920, 'feed_foto', 4 / 5);
		expect(m.corte).toEqual({ x: 0, y: 285, largura: 1080, altura: 1350 });
		expect(m.saida).toEqual({ largura: 1080, altura: 1350 });
	});
	it('horizontal larga recortada em 1:1 pelo centro', () => {
		const m = medidasDaFoto(4000, 2000, 'carrossel', 1);
		expect(m.corte).toEqual({ x: 1000, y: 0, largura: 2000, altura: 2000 });
		expect(m.saida).toEqual({ largura: 1440, altura: 1440 });
	});
	it('story e capa: cabem em 1080 x 1920', () => {
		expect(medidasDaFoto(2160, 3840, 'story_foto').saida).toEqual({ largura: 1080, altura: 1920 });
		expect(medidasDaFoto(3000, 3000, 'capa').saida).toEqual({ largura: 1080, altura: 1080 });
	});
	it('nunca amplia', () => {
		expect(medidasDaFoto(300, 300, 'feed_foto').saida).toEqual({ largura: 300, altura: 300 });
	});
});
