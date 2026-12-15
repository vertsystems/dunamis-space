import { describe, expect, it } from 'vitest';
import { alvoDoVideo } from './comprimirVideo';

const MB = 1024 * 1024;
const video = (largura: number, altura: number, duracaoSeg: number, mb: number) => ({ largura, altura, duracaoSeg, tamanhoBytes: mb * MB });

describe('alvo da compressão do vídeo', () => {
	it('Reels de 60 s em 1080 x 1920 com 120 MB: sai no mesmo quadro, a 5 Mbps, com uns 38 MB', () => {
		const a = alvoDoVideo(video(1080, 1920, 60, 120));
		expect(a).toMatchObject({ comprimir: true, largura: 1080, altura: 1920, bitrate: 5_000_000 });
		if (a.comprimir) expect(Math.round(a.estimativa / MB)).toBe(37);
	});

	it('vídeo em 4K é reduzido para caber em 1080 x 1920, em pé ou deitado', () => {
		expect(alvoDoVideo(video(2160, 3840, 20, 150))).toMatchObject({ comprimir: true, largura: 1080, altura: 1920 });
		expect(alvoDoVideo(video(3840, 2160, 20, 150))).toMatchObject({ comprimir: true, largura: 1920, altura: 1080 });
	});

	it('quadro menor pesa menos, na proporção dos pixels, e nunca é ampliado', () => {
		const a = alvoDoVideo(video(720, 1280, 30, 60));
		expect(a).toMatchObject({ comprimir: true, largura: 720, altura: 1280 });
		if (a.comprimir) expect(a.bitrate).toBeCloseTo(5_000_000 * (720 * 1280) / (1080 * 1920), -3);
	});

	it('medidas ímpares saem pares (o H.264 exige)', () => {
		expect(alvoDoVideo(video(1079, 1919, 20, 100))).toMatchObject({ largura: 1080, altura: 1920 });
		expect(alvoDoVideo(video(607, 1081, 20, 100))).toMatchObject({ largura: 608, altura: 1082 });
	});

	it('vídeo que já está leve não é regravado', () => {
		// 30 s a 5 Mbps dariam uns 19 MB: um arquivo de 18 MB já pesa isso
		expect(alvoDoVideo(video(1080, 1920, 30, 18))).toEqual({ comprimir: false, motivo: 'leve' });
		expect(alvoDoVideo(video(1080, 1920, 30, 25))).toMatchObject({ comprimir: true });
	});

	it('leve mas grande demais no quadro ainda é reduzido', () => {
		expect(alvoDoVideo(video(2160, 3840, 30, 18))).toMatchObject({ comprimir: true, largura: 1080, altura: 1920 });
	});

	it('vídeo longo aperta o peso para caber nos 50 MB', () => {
		// 90 s: a 5 Mbps daria 58 MB; aperta para o que cabe
		const a = alvoDoVideo(video(1080, 1920, 90, 200));
		expect(a).toMatchObject({ comprimir: true, largura: 1080, altura: 1920 });
		if (a.comprimir) {
			expect(a.bitrate).toBeLessThan(5_000_000);
			expect(a.bitrate).toBeGreaterThan(3_500_000);
			expect(a.estimativa).toBeLessThanOrEqual(50 * MB * 0.92 + 1);
		}
	});

	it('mais longo ainda desce para 720p em vez de deixar o 1080p ruim', () => {
		// 3 min: cabem uns 1,9 Mbps
		const a = alvoDoVideo(video(1080, 1920, 180, 300));
		expect(a).toMatchObject({ comprimir: true, largura: 720, altura: 1280 });
		if (a.comprimir) expect(a.estimativa).toBeLessThanOrEqual(50 * MB * 0.92 + 1);
	});

	it('longo demais para o teto, mesmo em 720p: não comprime e a tela avisa', () => {
		expect(alvoDoVideo(video(1080, 1920, 8 * 60, 400))).toEqual({ comprimir: false, motivo: 'nao-cabe' });
	});

	it('sem medidas (o navegador não abriu o vídeo) não tenta', () => {
		expect(alvoDoVideo(video(0, 0, 0, 30))).toEqual({ comprimir: false, motivo: 'leve' });
	});
});
