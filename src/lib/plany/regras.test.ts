import { describe, expect, it } from 'vitest';
import {
	conferirMidia,
	contarLegenda,
	deBrasilia,
	diaEmBrasilia,
	diasParaVencer,
	formatoDoTipo,
	horaEmBrasilia,
	inicioDaSemana,
	nomeDaProporcao,
	nomeDoArquivo,
	podeEditar,
	problemaDoHorario,
	problemasDaLegenda,
	problemasDaQuantidade,
	problemasDoConjunto,
	problemasDosColaboradores,
	semanasDoMes,
	tipoDaMidia,
	tipoDoFormato,
	type InfoMidia
} from './regras';

const foto = (largura: number, altura: number, extra: Partial<InfoMidia> = {}): InfoMidia => ({
	nome: 'foto.jpg',
	tipo: 'imagem',
	formato: 'image/jpeg',
	tamanhoBytes: 2 * 1024 * 1024,
	largura,
	altura,
	...extra
});
const video = (duracaoSeg: number, extra: Partial<InfoMidia> = {}): InfoMidia => ({
	nome: 'video.mp4',
	tipo: 'video',
	formato: 'video/mp4',
	tamanhoBytes: 40 * 1024 * 1024,
	largura: 1080,
	altura: 1920,
	duracaoSeg,
	...extra
});

describe('legenda', () => {
	it('conta caracteres (emoji é um só), hashtags e menções', () => {
		expect(contarLegenda('Oi 👋 #promo #natal @loja e contato@email.com')).toEqual({ caracteres: 44, hashtags: 2, mencoes: 1 });
	});
	it('31 hashtags é bloqueado', () => {
		const texto = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' ');
		expect(problemasDaLegenda(texto)).toEqual(['São 31 hashtags. O Instagram aceita até 30.']);
		expect(problemasDaLegenda(texto.replace(' #tag30', ''))).toEqual([]);
	});
	it('2.201 caracteres é bloqueado, 2.200 passa', () => {
		expect(problemasDaLegenda('a'.repeat(2201))[0]).toContain('2.201 caracteres');
		expect(problemasDaLegenda('a'.repeat(2200))).toEqual([]);
	});
	it('21 menções é bloqueado', () => {
		const texto = Array.from({ length: 21 }, (_, i) => `@conta${i}`).join(' ');
		expect(problemasDaLegenda(texto)).toEqual(['São 21 menções (@). O Instagram aceita até 20.']);
	});
});

describe('colaboradores', () => {
	it('até 3, fora de Stories', () => {
		expect(problemasDosColaboradores(['@a', '@b', '@c'], 'feed_foto')).toEqual([]);
		expect(problemasDosColaboradores(['@a', '@b', '@c', '@d'], 'reels')).toEqual(['Até 3 colaboradores por post.']);
		expect(problemasDosColaboradores(['@a'], 'story_foto')).toEqual(['Stories não aceitam colaboradores.']);
		expect(problemasDosColaboradores(['@com espaço'], 'carrossel')[0]).toContain('Confira o @');
	});
});

describe('horário', () => {
	const agora = new Date('2026-12-01T15:00:00Z');
	it('não aceita passado nem menos de 5 minutos', () => {
		expect(problemaDoHorario(new Date('2026-12-01T14:59:00Z'), agora)).toBe('Esse horário já passou.');
		expect(problemaDoHorario(new Date('2026-12-01T15:04:00Z'), agora)).toContain('5 minutos');
		expect(problemaDoHorario(new Date('2026-12-01T15:06:00Z'), agora)).toBeNull();
		expect(problemaDoHorario(null, agora)).toContain('Escolha');
	});
	it('Brasília ida e volta (UTC−3)', () => {
		const d = deBrasilia('2026-12-01', '14:30')!;
		expect(d.toISOString()).toBe('2026-12-01T17:30:00.000Z');
		expect(diaEmBrasilia(d)).toBe('2026-12-01');
		expect(horaEmBrasilia(d)).toBe('14:30');
		// 23h em Brasília já é o dia seguinte em UTC
		expect(diaEmBrasilia('2026-12-02T02:00:00Z')).toBe('2026-12-01');
	});
	it('validade da chave em dias', () => {
		expect(diasParaVencer('2026-12-08T15:00:00Z', agora)).toBe(7);
		expect(diasParaVencer(null, agora)).toBeNull();
	});
});

describe('mídias', () => {
	it('foto vertical 9:16 no feed é bloqueada e oferece recorte', () => {
		const c = conferirMidia(foto(1080, 1920), 'feed_foto');
		expect(c.bloqueios[0]).toContain('9:16');
		expect(c.recortar).toBe(true);
	});
	it('4:5, 1:1 e 1,91:1 passam no feed', () => {
		for (const [l, a] of [[1080, 1350], [1080, 1080], [1080, 566]]) expect(conferirMidia(foto(l, a), 'feed_foto').bloqueios).toEqual([]);
	});
	it('foto estreita demais é bloqueada', () => {
		expect(conferirMidia(foto(300, 300), 'feed_foto').bloqueios[0]).toContain('320 px');
	});
	it('PNG é aceito (vira JPEG no upload); GIF não', () => {
		expect(conferirMidia(foto(1080, 1080, { formato: 'image/png', tamanhoBytes: 20 * 1024 * 1024 }), 'feed_foto').bloqueios).toEqual([]);
		expect(conferirMidia(foto(1080, 1080, { formato: 'image/gif' }), 'feed_foto').bloqueios[0]).toContain('JPEG, PNG, WebP ou HEIC');
	});
	it('Story fora de 9:16 só avisa', () => {
		const c = conferirMidia(foto(1080, 1080), 'story_foto');
		expect(c.bloqueios).toEqual([]);
		expect(c.avisos[0]).toContain('9:16');
	});
	it('Story de vídeo com 70 s é bloqueado; 60 s passa', () => {
		expect(conferirMidia(video(70), 'story_video').bloqueios[0]).toContain('até 1 min');
		expect(conferirMidia(video(60), 'story_video').bloqueios).toEqual([]);
	});
	it('Reels: 3 s a 15 min, até 300 MB, MP4 ou MOV', () => {
		expect(conferirMidia(video(2), 'reels').bloqueios[0]).toContain('pelo menos 3 s');
		expect(conferirMidia(video(16 * 60), 'reels').bloqueios[0]).toContain('até 15 min');
		expect(conferirMidia(video(30, { tamanhoBytes: 301 * 1024 * 1024 }), 'reels').bloqueios[0]).toContain('300 MB');
		expect(conferirMidia(video(30, { formato: 'video/webm' }), 'reels').bloqueios[0]).toContain('MP4 ou MOV');
	});
	it('foto em Reels e vídeo em foto de feed são recusados', () => {
		expect(conferirMidia(foto(1080, 1920), 'reels').bloqueios[0]).toContain('só com vídeo');
		expect(conferirMidia(video(10), 'feed_foto').bloqueios[0]).toContain('só com foto');
	});
	it('carrossel: 2 a 10 itens', () => {
		expect(problemasDoConjunto(11, 'carrossel')[0]).toContain('até 10');
		expect(problemasDoConjunto(1, 'carrossel')[0]).toContain('pelo menos 2');
		expect(problemasDoConjunto(10, 'carrossel')).toEqual([]);
		expect(problemasDoConjunto(2, 'feed_foto')[0]).toContain('uma mídia só');
		expect(problemasDoConjunto(0, 'reels')[0]).toContain('Adicione');
	});
	it('nome simples no armazenamento', () => {
		expect(nomeDoArquivo('3f2a-9c', 'image/png')).toBe('3f2a-9c.jpg');
		expect(nomeDoArquivo('3f2a', 'video/quicktime')).toBe('3f2a.mov');
	});
	it('nome da proporção', () => {
		expect(nomeDaProporcao(1080, 1350)).toBe('4:5');
		expect(nomeDaProporcao(1080, 1920)).toBe('9:16');
		expect(nomeDaProporcao(1080, 566)).toBe('1,91:1');
	});
});

describe('formatos (Feed, Reels e Story)', () => {
	it('Feed: 1 foto é post único; 2 ou mais mídias viram carrossel', () => {
		expect(tipoDoFormato('feed', ['imagem'])).toBe('feed_foto');
		expect(tipoDoFormato('feed', ['imagem', 'imagem'])).toBe('carrossel');
		expect(tipoDoFormato('feed', ['imagem', 'video', 'imagem'])).toBe('carrossel');
		expect(tipoDoFormato('feed', [])).toBe('feed_foto');
	});
	it('Feed com um vídeo sozinho manda usar Reels', () => {
		expect(problemasDaQuantidade(['video'], 'feed')[0]).toContain('sai como Reels');
		expect(problemasDaQuantidade(['video', 'imagem'], 'feed')).toEqual([]);
		// o vídeo é conferido como vídeo de carrossel, sem a mensagem de "só com foto"
		expect(conferirMidia(video(30), tipoDaMidia('feed', 'video', ['video'])).bloqueios).toEqual([]);
	});
	it('Story: cada mídia tem o tipo dela, foto ou vídeo', () => {
		const todas = ['imagem', 'video', 'imagem'] as const;
		expect(todas.map((m) => tipoDaMidia('story', m, [...todas]))).toEqual(['story_foto', 'story_video', 'story_foto']);
		expect(tipoDoFormato('story', ['video', 'imagem'])).toBe('story_video');
	});
	it('quantidade: Feed e Story até 10, Reels um só', () => {
		const n = (q: number) => Array.from({ length: q }, () => 'imagem' as const);
		expect(problemasDaQuantidade(n(10), 'feed')).toEqual([]);
		expect(problemasDaQuantidade(n(11), 'feed')[0]).toContain('até 10 por post: tire 1');
		expect(problemasDaQuantidade(n(10), 'story')).toEqual([]);
		expect(problemasDaQuantidade(n(12), 'story')[0]).toContain('até 10 por vez: tire 2');
		expect(problemasDaQuantidade(['video', 'video'], 'reels')).toEqual(['Reels leva um vídeo só.']);
		expect(problemasDaQuantidade([], 'story')).toEqual(['Adicione a mídia do post.']);
	});
	it('o post gravado volta para o formato certo ao editar', () => {
		expect((['feed_foto', 'carrossel', 'reels', 'story_foto', 'story_video'] as const).map(formatoDoTipo)).toEqual(['feed', 'feed', 'reels', 'story', 'story']);
	});
});

describe('status e calendário', () => {
	it('em Publicando não se edita', () => {
		expect(podeEditar('agendado')).toBe(true);
		expect(podeEditar('publicando')).toBe(false);
		expect(podeEditar('publicado')).toBe(false);
	});
	it('dezembro de 2026 começa na segunda 30/11 e tem 5 semanas', () => {
		const s = semanasDoMes('2026-12-15');
		expect(s[0][0]).toBe('2026-11-30');
		expect(s.length).toBe(5);
		expect(s.at(-1)!.at(-1)).toBe('2027-01-03');
		expect(inicioDaSemana('2026-12-06')).toBe('2026-11-30');
	});
});
