import { describe, expect, it, vi } from 'vitest';
import { LIMITES_CELULAR } from '$lib/arqx/arquivos';
import {
	ferramentaDaRota,
	ferramentaSugerida,
	motivoParaSair,
	plural,
	resumoDaSaida,
	sobDemanda,
	textoDoResultado,
	textosDaEntrada,
	tituloDoAndamento
} from './comum';

const conta = (arquivos: number, paginas = 0, paginasConhecidas = true) => ({ arquivos, paginas, paginasConhecidas });

describe('ferramentaDaRota', () => {
	const base = '/dtools/arqx';
	it('acha a ferramenta pelo pedaço da URL, com ou sem barra no fim', () => {
		expect(ferramentaDaRota('/dtools/arqx/juntar', base)).toBe('juntar');
		expect(ferramentaDaRota('/dtools/arqx/comprimir/', base)).toBe('comprimir');
		expect(ferramentaDaRota('/dtools/arqx/pdf-para-jpg', base)).toBe('pdf-para-jpg');
		expect(ferramentaDaRota('/dtools/arqx/jpg-para-pdf', `${base}/`)).toBe('jpg-para-pdf');
	});

	it('a raiz, um caminho desconhecido ou de fora é o Início', () => {
		expect(ferramentaDaRota('/dtools/arqx', base)).toBe('inicio');
		expect(ferramentaDaRota('/dtools/arqx/', base)).toBe('inicio');
		expect(ferramentaDaRota('/dtools/arqx/nao-existe', base)).toBe('inicio');
		expect(ferramentaDaRota('/dtools/arqxjuntar', base)).toBe('inicio');
		expect(ferramentaDaRota('/dtools/plany', base)).toBe('inicio');
	});

	it('funciona com outra base (a prévia)', () => {
		expect(ferramentaDaRota('/pagamentos/zz-prev-arqx/juntar', '/pagamentos/zz-prev-arqx')).toBe('juntar');
	});
});

describe('textos', () => {
	it('plural com separador de milhar', () => {
		expect(plural(1, 'página', 'páginas')).toBe('1 página');
		expect(plural(0, 'página', 'páginas')).toBe('0 páginas');
		expect(plural(1200, 'página', 'páginas')).toBe('1.200 páginas');
	});

	it('a área de escolher diz o que entra e o limite de cada ferramenta', () => {
		expect(textosDaEntrada('juntar').dica).toBe('Dois ou mais PDFs, até 200 MB cada.');
		expect(textosDaEntrada('pdf-para-jpg').dica).toContain('até 300 páginas');
		// No celular, o limite de lá.
		expect(textosDaEntrada('juntar', LIMITES_CELULAR).dica).toBe('Dois ou mais PDFs, até 80 MB cada.');
		expect(textosDaEntrada('pdf-para-jpg', LIMITES_CELULAR).dica).toBe('PDF até 80 MB, com até 100 páginas de uma vez.');
		expect(textosDaEntrada('jpg-para-pdf').botao).toBe('Escolher imagens');
		expect(textosDaEntrada('jpg-para-pdf').dica).toContain('JPG ou PNG');
		// Só onde a ordem vira a ordem do arquivo final há texto sobre ela.
		expect(textosDaEntrada('juntar').ordem).toContain('ordem');
		expect(textosDaEntrada('comprimir').ordem).toBe('');
	});

	it('título do andamento, no singular e no plural', () => {
		expect(tituloDoAndamento('comprimir', 1)).toBe('Comprimindo o PDF');
		expect(tituloDoAndamento('comprimir', 3)).toBe('Comprimindo os PDFs');
		expect(tituloDoAndamento('juntar', 2)).toBe('Juntando os PDFs');
		for (const id of ['juntar', 'comprimir', 'pdf-para-jpg', 'jpg-para-pdf'] as const) {
			expect(tituloDoAndamento(id, 2).endsWith('…')).toBe(false); // o Andamento põe as reticências
		}
	});
});

describe('resumoDaSaida', () => {
	it('lista vazia não diz nada', () => {
		expect(resumoDaSaida('juntar', conta(0))).toBe('');
		expect(resumoDaSaida('comprimir', conta(0))).toBe('');
	});

	it('Juntar: só a partir de 2, e com as páginas quando todas são conhecidas', () => {
		expect(resumoDaSaida('juntar', conta(1, 4))).toBe('');
		expect(resumoDaSaida('juntar', conta(3, 24))).toBe('Sai 1 PDF com 24 páginas, na ordem da lista.');
		expect(resumoDaSaida('juntar', conta(3, 20, false))).toBe('Sai 1 PDF, com os arquivos na ordem da lista.');
	});

	it('Comprimir: vários saem num ZIP', () => {
		expect(resumoDaSaida('comprimir', conta(1))).toBe('Sai 1 PDF mais leve.');
		expect(resumoDaSaida('comprimir', conta(4))).toBe('Saem 4 PDFs mais leves, juntos num arquivo ZIP.');
	});

	it('PDF para JPG: avisa do ZIP antes, para ele não parecer erro', () => {
		expect(resumoDaSaida('pdf-para-jpg', conta(1, 1))).toBe('Sai 1 imagem JPG.');
		expect(resumoDaSaida('pdf-para-jpg', conta(2, 12))).toBe('Saem 12 imagens JPG, uma por página, juntas num arquivo ZIP.');
		// Página ainda não contada (prévia na fila, PDF grande sem prévia): não chuta número.
		expect(resumoDaSaida('pdf-para-jpg', conta(1, 0, false))).toContain('Mais de uma vêm juntas num arquivo ZIP');
	});

	it('JPG para PDF: uma página por imagem', () => {
		expect(resumoDaSaida('jpg-para-pdf', conta(1))).toBe('Sai 1 PDF com 1 página, uma imagem por página.');
		expect(resumoDaSaida('jpg-para-pdf', conta(30))).toBe('Sai 1 PDF com 30 páginas, uma imagem por página.');
	});
});

describe('textoDoResultado', () => {
	it('Juntar conta arquivos e páginas', () => {
		expect(textoDoResultado('juntar', conta(3, 24), 'application/pdf')).toEqual({
			titulo: 'Os PDFs viraram um só',
			descricao: '3 PDFs juntados, 24 páginas no total.'
		});
		expect(textoDoResultado('juntar', conta(2, 0, false), 'application/pdf').descricao).toBe('2 PDFs juntados.');
	});

	it('Comprimir: um PDF ou o ZIP', () => {
		expect(textoDoResultado('comprimir', conta(1), 'application/pdf')).toEqual({ titulo: 'O PDF ficou mais leve', descricao: '' });
		expect(textoDoResultado('comprimir', conta(3), 'application/zip')).toEqual({
			titulo: 'Os PDFs ficaram mais leves',
			descricao: '3 PDFs comprimidos, juntos num arquivo ZIP.'
		});
	});

	it('PDF para JPG segue o que saiu (JPG solto ou ZIP)', () => {
		expect(textoDoResultado('pdf-para-jpg', conta(1, 1), 'image/jpeg').titulo).toBe('A página virou JPG');
		expect(textoDoResultado('pdf-para-jpg', conta(1, 8), 'application/zip')).toEqual({
			titulo: 'As páginas viraram JPG',
			descricao: '8 imagens, uma por página, juntas num arquivo ZIP.'
		});
	});

	it('JPG para PDF, no singular e no plural', () => {
		expect(textoDoResultado('jpg-para-pdf', conta(1), 'application/pdf')).toEqual({
			titulo: 'A imagem virou PDF',
			descricao: '1 página, uma imagem por página.'
		});
		expect(textoDoResultado('jpg-para-pdf', conta(5), 'application/pdf').titulo).toBe('As imagens viraram PDF');
	});
});

describe('ferramentaSugerida', () => {
	it('foto nas ferramentas de PDF sugere o JPG para PDF', () => {
		expect(ferramentaSugerida('juntar', ['jpg'])?.id).toBe('jpg-para-pdf');
		expect(ferramentaSugerida('pdf-para-jpg', ['png', 'outro'])?.id).toBe('jpg-para-pdf');
	});

	it('PDF no JPG para PDF sugere o caminho inverso', () => {
		expect(ferramentaSugerida('jpg-para-pdf', ['pdf'])).toEqual({ id: 'pdf-para-jpg', pergunta: 'Quer transformar o PDF em imagem?' });
	});

	it('sem sugestão no Comprimir, para HEIC, arquivo desconhecido ou lista sem recusa', () => {
		expect(ferramentaSugerida('comprimir', ['jpg'])).toBeNull();
		expect(ferramentaSugerida('jpg-para-pdf', ['heic'])).toBeNull();
		expect(ferramentaSugerida('juntar', ['outro'])).toBeNull();
		expect(ferramentaSugerida('juntar', [])).toBeNull();
	});
});

describe('motivoParaSair', () => {
	it('pergunta só quando sair perde trabalho', () => {
		expect(motivoParaSair('processando', false)).toContain('cancelado');
		expect(motivoParaSair('pronto', false)).toContain('ainda não foi baixado');
		expect(motivoParaSair('pronto', true)).toBeNull();
		expect(motivoParaSair('escolhendo', false)).toBeNull();
		expect(motivoParaSair('erro', false)).toBeNull();
	});
});

describe('sobDemanda', () => {
	it('carrega uma vez só, mesmo com chamadas ao mesmo tempo', async () => {
		const importar = vi.fn(async () => ({ motor: 1 }));
		const carregar = sobDemanda(importar);
		const [a, b] = await Promise.all([carregar(), carregar()]);
		expect(a).toBe(b);
		await carregar();
		expect(importar).toHaveBeenCalledTimes(1);
	});

	it('depois de uma falha, a próxima chamada tenta de novo', async () => {
		const importar = vi
			.fn<() => Promise<string>>()
			.mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'))
			.mockResolvedValueOnce('ok');
		const carregar = sobDemanda(importar);
		await expect(carregar()).rejects.toThrow('Failed to fetch');
		await expect(carregar()).resolves.toBe('ok');
		await expect(carregar()).resolves.toBe('ok');
		expect(importar).toHaveBeenCalledTimes(2);
	});
});
