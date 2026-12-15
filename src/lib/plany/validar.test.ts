import { describe, expect, it } from 'vitest';
import {
	infoDaMidia,
	problemasDaAcao,
	problemasDaAcaoNoEnvio,
	problemasDasDatas,
	problemasDoEnvio,
	problemasDoPost,
	type EnvioParaConferir,
	type PostParaConferir
} from './validar';
import type { InfoMidia } from './regras';

const foto = (largura = 1080, altura = 1350): InfoMidia => ({ nome: 'a.jpg', tipo: 'imagem', formato: 'image/jpeg', tamanhoBytes: 500_000, largura, altura });
const conta = { cliente_id: 'c1', usuario: 'loja', status: 'simulada' as const };
const base: PostParaConferir = { cliente_id: 'c1', conta_id: 'k1', tipo: 'feed_foto', legenda: 'Oi', colaboradores: [], texto_alternativo: null, midias: [foto()] };
const agora = new Date('2026-12-02T15:00:00Z');

describe('conferência do post', () => {
	it('post certo passa', () => {
		expect(problemasDoPost(base, conta)).toEqual([]);
	});
	it('pega conta de outro cliente, mídia faltando e legenda grande', () => {
		const p = problemasDoPost({ ...base, midias: [], legenda: 'a'.repeat(2201) }, { ...conta, cliente_id: 'c2' });
		expect(p).toContain('A conta escolhida não é desse cliente.');
		expect(p).toContain('Adicione a mídia do post.');
		expect(p.some((x) => x.includes('2.201 caracteres'))).toBe(true);
	});
	it('31 hashtags bloqueiam', () => {
		const legenda = Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' ');
		expect(problemasDoPost({ ...base, legenda }, conta)).toContain('São 31 hashtags. O Instagram aceita até 30.');
	});
	it('foto 9:16 no feed bloqueia, com o número da mídia', () => {
		expect(problemasDoPost({ ...base, midias: [foto(1080, 1920)] }, conta)[0]).toMatch(/^Mídia 1: Foto em 9:16 não entra no feed/);
	});
	it('carrossel com 11 itens bloqueia', () => {
		const p = problemasDoPost({ ...base, tipo: 'carrossel', midias: Array.from({ length: 11 }, () => foto()) }, conta);
		expect(p).toContain('São 11 itens. O carrossel aceita até 10: tire 1.');
	});
	it('story de vídeo com 70 s bloqueia', () => {
		const video: InfoMidia = { nome: 'v.mp4', tipo: 'video', formato: 'video/mp4', tamanhoBytes: 10_000_000, largura: 1080, altura: 1920, duracaoSeg: 70 };
		expect(problemasDoPost({ ...base, tipo: 'story_video', legenda: '', midias: [video] }, conta)).toContain('Mídia 1: O vídeo tem 1 min 10 s. Story aceita até 1 min.');
	});
	it('vídeo acima de 50 MB não cabe no armazenamento, mesmo dentro do limite do Instagram', () => {
		const video: InfoMidia = { nome: 'v.mp4', tipo: 'video', formato: 'video/mp4', tamanhoBytes: 80 * 1024 * 1024, largura: 1080, altura: 1920, duracaoSeg: 30 };
		const p = problemasDoPost({ ...base, tipo: 'reels', midias: [video] }, conta);
		expect(p).toEqual(['Mídia 1: O arquivo tem 80 MB, e o armazenamento do dspace aceita até 50 MB por arquivo. Exporte uma versão mais leve.']);
	});
	it('conta desconectada não agenda', () => {
		expect(problemasDoPost(base, { ...conta, status: 'desconectada' })).toContain('@loja está desconectada: reconecte antes de agendar.');
	});
});

describe('conferência por ação', () => {
	it('rascunho grava incompleto, mas pede cliente e conta', () => {
		expect(problemasDaAcao('rascunho', { ...base, midias: [], legenda: 'a'.repeat(3000) }, conta, null, agora)).toEqual([]);
		expect(problemasDaAcao('rascunho', { ...base, cliente_id: '' }, conta, null, agora)).toEqual(['Escolha o cliente.']);
	});
	it('agendar confere o horário; publicar agora, não', () => {
		const daqui3 = new Date(agora.getTime() + 3 * 60_000);
		expect(problemasDaAcao('agendar', base, conta, daqui3, agora)[0]).toMatch(/pelo menos 5 minutos/);
		expect(problemasDaAcao('agendar', base, conta, new Date(agora.getTime() - 60_000), agora)).toEqual(['Esse horário já passou.']);
		expect(problemasDaAcao('agendar', base, conta, new Date(agora.getTime() + 6 * 60_000), agora)).toEqual([]);
		expect(problemasDaAcao('publicar', base, conta, null, agora)).toEqual([]);
	});
	it('mídia gravada vira a informação que a regra lê', () => {
		expect(
			infoDaMidia({ tipo: 'imagem', formato: 'image/jpeg', tamanho_bytes: 10, largura: 1080, altura: 1350, duracao_seg: null, caminho_arquivo: 'x.jpg' })
		).toEqual({ nome: 'x.jpg', tipo: 'imagem', formato: 'image/jpeg', tamanhoBytes: 10, largura: 1080, altura: 1350, duracaoSeg: null });
	});
});

describe('conferência do envio do editor (formato, várias mídias, várias datas)', () => {
	const envio: EnvioParaConferir = { cliente_id: 'c1', conta_id: 'k1', formato: 'feed', legenda: 'Oi', colaboradores: [], texto_alternativo: null, midias: [foto()] };
	const video = (duracaoSeg: number): InfoMidia => ({ nome: 'v.mp4', tipo: 'video', formato: 'video/mp4', tamanhoBytes: 10_000_000, largura: 1080, altura: 1920, duracaoSeg });
	const em = (minutos: number) => new Date(agora.getTime() + minutos * 60_000);

	it('Feed com 1 foto e Feed com várias mídias passam', () => {
		expect(problemasDoEnvio(envio, conta)).toEqual([]);
		expect(problemasDoEnvio({ ...envio, midias: [foto(), video(30), foto()] }, conta)).toEqual([]);
	});
	it('Story mistura foto e vídeo, e cada um é conferido pela regra dele', () => {
		const story = { ...envio, formato: 'story' as const, legenda: '', midias: [foto(1080, 1920), video(30), video(70)] };
		expect(problemasDoEnvio(story, conta)).toEqual(['Mídia 3: O vídeo tem 1 min 10 s. Story aceita até 1 min.']);
	});
	it('foto vertical que passa no Story é bloqueada no Feed', () => {
		expect(problemasDoEnvio({ ...envio, midias: [foto(), foto(1080, 1920)] }, conta)[0]).toMatch(/^Mídia 2: Foto em 9:16 não entra no feed/);
	});
	it('Story não tem legenda nem colaboradores', () => {
		const story = { ...envio, formato: 'story' as const, legenda: 'a'.repeat(3000), colaboradores: ['@parceiro'], midias: [foto(1080, 1920)] };
		expect(problemasDoEnvio(story, conta)).toEqual(['Stories não aceitam colaboradores.']);
	});

	it('datas: ao menos uma, nenhuma no passado, em cima da hora ou repetida', () => {
		expect(problemasDasDatas([], agora)).toEqual(['Escolha a data e a hora da publicação.']);
		expect(problemasDasDatas([em(60)], agora)).toEqual([]);
		expect(problemasDasDatas([em(-10)], agora)).toEqual(['Esse horário já passou.']);
		expect(problemasDasDatas([em(60), em(-10), em(60), null], agora)).toEqual([
			'Data 2: Esse horário já passou.',
			'A data 3 repete a data 1.',
			'Data 4: Escolha a data e a hora da publicação.'
		]);
		expect(problemasDasDatas(Array.from({ length: 21 }, (_, i) => em(60 + i)), agora)[0]).toContain('até 20 de uma vez');
	});

	it('agendar confere todas as datas; publicar agora não olha nenhuma; rascunho grava incompleto', () => {
		expect(problemasDaAcaoNoEnvio('agendar', envio, conta, [em(60), em(24 * 60)], agora)).toEqual([]);
		expect(problemasDaAcaoNoEnvio('agendar', envio, conta, [em(60), em(2)], agora)[0]).toMatch(/^Data 2: Agende com pelo menos 5 minutos/);
		expect(problemasDaAcaoNoEnvio('publicar', envio, conta, [], agora)).toEqual([]);
		expect(problemasDaAcaoNoEnvio('rascunho', { ...envio, midias: [] }, conta, [], agora)).toEqual([]);
		expect(problemasDaAcaoNoEnvio('rascunho', { ...envio, conta_id: '' }, conta, [], agora)).toEqual(['Escolha a conta do Instagram.']);
	});
});
