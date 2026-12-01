import { describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { ErroArqx, type ArquivoEntrada, type NivelCompressao, type Progresso } from '$lib/arqx/tipos';
import { comprimirVarios, type Compressor } from './comprimirVarios';

const enc = new TextEncoder();
const entrada = (nome: string, texto: string): ArquivoEntrada => ({ nome, bytes: enc.encode(texto) });

/**
 * Compressor de mentira: "comprime" para a metade, avisa o andamento em duas etapas e devolve o
 * nome como o motor de verdade ("<base>-comprimido.pdf"). Nome com "enxuto" volta sem ganho, com
 * "assinado" traz o aviso, com "extrema" perde o texto.
 */
const falso: Compressor = async (arquivo, _nivel, { onProgresso }) => {
	onProgresso?.(0, 2, 'Lendo o PDF');
	onProgresso?.(1, 2, 'Reduzindo as imagens');
	const semGanho = arquivo.nome.includes('enxuto');
	const bytes = semGanho ? arquivo.bytes : arquivo.bytes.slice(0, Math.ceil(arquivo.bytes.length / 2));
	return {
		nome: arquivo.nome.replace(/\.pdf$/i, '-comprimido.pdf'),
		bytes,
		tipo: 'application/pdf',
		original: arquivo.bytes.length,
		final: bytes.length,
		semGanho,
		textoPreservado: !arquivo.nome.includes('extrema'),
		...(arquivo.nome.includes('assinado') ? { aviso: 'Tinha assinatura digital.' } : {})
	};
};

describe('comprimirVarios', () => {
	it('com um PDF, devolve o próprio PDF, com o andamento do motor direto na tela', async () => {
		const passos: string[] = [];
		const r = await comprimirVarios([entrada('contrato-assinado.pdf', 'x'.repeat(100))], 'recomendada', falso, {
			onProgresso: (f, t, e) => passos.push(`${f}/${t} ${e}`)
		});
		expect(r.tipo).toBe('application/pdf');
		expect(r.nome).toBe('contrato-assinado-comprimido.pdf');
		expect(r.bytes.length).toBe(50);
		expect(r).toMatchObject({ original: 100, final: 50, semGanho: false, textoPreservado: true, aviso: 'Tinha assinatura digital.' });
		expect(r.detalhes).toHaveLength(1);
		expect(passos).toEqual(['0/2 Lendo o PDF', '1/2 Reduzindo as imagens']);
	});

	it('com vários, um por vez na ordem da lista, e o ZIP com os totais', async () => {
		const ordem: string[] = [];
		const espiao: Compressor = async (a, n, o) => {
			ordem.push(a.nome);
			return falso(a, n, o);
		};
		const r = await comprimirVarios(
			[entrada('b.pdf', 'b'.repeat(200)), entrada('a.pdf', 'a'.repeat(100)), entrada('enxuto.pdf', 'e'.repeat(40))],
			'leve',
			espiao
		);
		expect(ordem).toEqual(['b.pdf', 'a.pdf', 'enxuto.pdf']);
		expect(r.tipo).toBe('application/zip');
		expect(r.nome).toBe('b-comprimidos.zip');
		expect(r).toMatchObject({ original: 340, final: 100 + 50 + 40, semGanho: false, textoPreservado: true });
		expect(r.aviso).toBeUndefined();
		expect(r.detalhes.map((d) => [d.nome, d.original, d.final, d.semGanho])).toEqual([
			['b.pdf', 200, 100, false],
			['a.pdf', 100, 50, false],
			['enxuto.pdf', 40, 40, true]
		]);
		expect(r.bytes.length).toBe(0); // o ZIP vem em blob, feito de pedaços
		const zip = unzipSync(new Uint8Array(await r.blob!.arrayBuffer()));
		expect(Object.keys(zip)).toEqual(['b-comprimido.pdf', 'a-comprimido.pdf', 'enxuto-comprimido.pdf']);
		expect(strFromU8(zip['a-comprimido.pdf'])).toBe('a'.repeat(50));
	});

	it('dois PDFs com o mesmo nome não se sobrescrevem no ZIP', async () => {
		const r = await comprimirVarios([entrada('tabloide.pdf', '1111'), entrada('tabloide.pdf', '2222')], 'recomendada', falso);
		expect(Object.keys(unzipSync(new Uint8Array(await r.blob!.arrayBuffer())))).toEqual(['tabloide-comprimido.pdf', 'tabloide-comprimido (2).pdf']);
	});

	it('sem ganho em nenhum, o lote é sem ganho; texto preservado só se todos preservaram', async () => {
		const todosEnxutos = await comprimirVarios([entrada('enxuto1.pdf', 'aaaa'), entrada('enxuto2.pdf', 'bb')], 'leve', falso);
		expect(todosEnxutos.semGanho).toBe(true);
		const umEmImagem = await comprimirVarios([entrada('a.pdf', 'aaaa'), entrada('b-extrema.pdf', 'bbbb')], 'extrema', falso);
		expect(umEmImagem.semGanho).toBe(false);
		expect(umEmImagem.textoPreservado).toBe(false);
	});

	it('o aviso de cada PDF fica no detalhe dele', async () => {
		const r = await comprimirVarios([entrada('a.pdf', 'aaaa'), entrada('b-assinado.pdf', 'bbbb')], 'recomendada', falso);
		expect(r.detalhes.map((d) => d.aviso)).toEqual([null, 'Tinha assinatura digital.']);
	});

	it('a barra anda por fatias (uma por arquivo) e a etapa diz qual arquivo', async () => {
		const passos: [number, number, string | undefined][] = [];
		await comprimirVarios([entrada('a.pdf', 'aaaa'), entrada('b.pdf', 'bbbb')], 'recomendada', falso, {
			onProgresso: (f, t, e) => passos.push([f, t, e])
		});
		expect(passos).toEqual([
			[0, 2, 'Arquivo 1 de 2 · Lendo o PDF'],
			[0.5, 2, 'Arquivo 1 de 2 · Reduzindo as imagens'],
			[1, 2, 'Arquivo 2 de 2 · Lendo o PDF'],
			[1.5, 2, 'Arquivo 2 de 2 · Reduzindo as imagens'],
			[2, 2, 'Preparando o download']
		]);
	});

	it('solta cada original assim que termina', async () => {
		const entradas = [entrada('a.pdf', 'aaaa'), entrada('b.pdf', 'bbbb')];
		const vistos: number[] = [];
		const espiao: Compressor = async (a, n, o) => {
			vistos.push(entradas[0].bytes.length);
			return falso(a, n, o);
		};
		await comprimirVarios(entradas, 'leve', espiao);
		expect(vistos).toEqual([4, 0]); // no segundo, o primeiro já foi solto
		expect(entradas.map((e) => [e.nome, e.bytes.length])).toEqual([
			['a.pdf', 0],
			['b.pdf', 0]
		]);
	});

	it('o Cancelar (erro lançado pelo onProgresso) para na hora e não é engolido', async () => {
		const motor = vi.fn(falso);
		class Cancelado extends Error {
			name = 'CanceladoArqx';
		}
		const onProgresso: Progresso = (_f, _t, e) => {
			if (e?.startsWith('Arquivo 2')) throw new Cancelado('Cancelado');
		};
		await expect(
			comprimirVarios([entrada('a.pdf', 'a'), entrada('b.pdf', 'b'), entrada('c.pdf', 'c')], 'leve', motor, { onProgresso })
		).rejects.toMatchObject({ name: 'CanceladoArqx' });
		expect(motor).toHaveBeenCalledTimes(2);
	});

	it('o sinal abortado para entre um arquivo e outro', async () => {
		const controle = new AbortController();
		const motor = vi.fn<Compressor>(async (a, n, o) => {
			const r = await falso(a, n, o);
			controle.abort();
			return r;
		});
		await expect(
			comprimirVarios([entrada('a.pdf', 'a'), entrada('b.pdf', 'b')], 'leve', motor, { sinal: controle.signal })
		).rejects.toMatchObject({ name: 'AbortError' });
		expect(motor).toHaveBeenCalledTimes(1);
	});

	it('erro de um PDF sai como veio do motor (com o nome do arquivo)', async () => {
		const motor: Compressor = async (a, n: NivelCompressao, o) => {
			if (a.nome === 'b.pdf') throw new ErroArqx('"b.pdf" pede senha para abrir.', 'b.pdf');
			return falso(a, n, o);
		};
		await expect(comprimirVarios([entrada('a.pdf', 'a'), entrada('b.pdf', 'b')], 'leve', motor)).rejects.toMatchObject({
			name: 'ErroArqx',
			arquivo: 'b.pdf'
		});
	});

	it('lista vazia é erro com mensagem pronta', async () => {
		await expect(comprimirVarios([], 'leve', falso)).rejects.toMatchObject({ name: 'ErroArqx', message: 'Escolha pelo menos um PDF.' });
	});
});
