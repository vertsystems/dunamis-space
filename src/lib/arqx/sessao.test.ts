import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITES } from './arquivos';
import { ErroArqx, type ArquivoEntrada, type ArquivoSaida, type Progresso } from './tipos';
import { miniaturaDoPdf } from './pdfjs';
import {
	economia,
	listarNomes,
	MENSAGEM_GENERICA,
	MENSAGEM_LEITURA,
	MENSAGEM_MEMORIA,
	mensagemDoErro,
	SessaoArqx
} from './sessao.svelte';

// O pdf.js precisa de canvas e worker, que o node não tem. A prévia de mentira lê as páginas do
// nome ("tabloide-12p.pdf" tem 12) e "senha" no nome faz o PDF pedir senha, como o abrirPdf faz.
vi.mock('./pdfjs', async () => {
	const { ErroArqx } = await import('./tipos');
	return {
		liberarCanvas: vi.fn(),
		encerrarPdfjs: vi.fn(),
		miniaturaDoPdf: vi.fn(async (_bytes: Uint8Array, _largura?: number, nome = 'O PDF') => {
			if (nome.includes('senha')) throw new ErroArqx(`"${nome}" pede senha para abrir. Tire a senha e tente de novo.`, nome);
			const paginas = Number(nome.match(/(\d+)p\b/)?.[1] ?? 1);
			return { url: URL.createObjectURL(new Blob(['previa'])), paginas };
		})
	};
});

const pdf = (nome: string, conteudo = 'conteudo') => new File([`%PDF-1.7\n${conteudo}`], nome, { type: 'application/pdf' });
const jpg = (nome: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])], nome, { type: 'image/jpeg' });
/** Arquivo que diz ter `mb` MB sem ocupar a memória do teste. */
const grande = (arquivo: File, mb: number) => Object.defineProperty(arquivo, 'size', { value: mb * 1024 * 1024 });

const saida = (texto: string, extra: Partial<ArquivoSaida> & Record<string, unknown> = {}): ArquivoSaida => ({
	nome: 'final.pdf',
	bytes: new TextEncoder().encode(texto),
	tipo: 'application/pdf',
	...extra
});

function adiado<T>() {
	let ok!: (v: T) => void;
	let falha!: (e: unknown) => void;
	const promessa = new Promise<T>((a, b) => ((ok = a), (falha = b)));
	return { promessa, ok, falha };
}

let revogadas: string[] = [];
const previaPadrao = vi.mocked(miniaturaDoPdf).getMockImplementation()!;
beforeEach(() => {
	revogadas = [];
	vi.mocked(miniaturaDoPdf).mockClear();
	vi.mocked(miniaturaDoPdf).mockImplementation(previaPadrao);
	const original = URL.revokeObjectURL.bind(URL);
	vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url: string) => {
		revogadas.push(url);
		original(url);
	});
});
afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('SessaoArqx — escolher arquivos', () => {
	it('confere o tipo pelos bytes e gera a prévia com as páginas', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('tabloide-12p.pdf'), pdf('encarte-4p.pdf')]);
		expect(s.itens.map((i) => [i.nome, i.tipo, i.problema])).toEqual([
			['tabloide-12p.pdf', 'pdf', null],
			['encarte-4p.pdf', 'pdf', null]
		]);
		expect(s.gerandoMiniaturas).toBe(true);
		await s.miniaturasProntas();
		expect(s.itens.every((i) => i.miniatura?.startsWith('blob:') && !i.carregando)).toBe(true);
		expect(s.paginasTotal).toBe(16);
		expect(s.paginasConhecidas).toBe(true);
		expect(s.motivoBloqueio).toBeNull();
		expect(s.podeProcessar).toBe(true);
	});

	it('lê só o começo do arquivo para conferir o tipo', async () => {
		const arquivo = pdf('a.pdf', 'x'.repeat(5000));
		const fatia = vi.spyOn(arquivo, 'slice');
		const s = new SessaoArqx('pdf-para-jpg');
		await s.adicionar([arquivo]);
		expect(fatia).toHaveBeenCalledWith(0, 1024);
		s.destruir();
	});

	it('a prévia sai uma de cada vez', async () => {
		const mock = vi.mocked(miniaturaDoPdf);
		let abertas = 0;
		let maximo = 0;
		mock.mockImplementation(async () => {
			maximo = Math.max(maximo, ++abertas);
			await new Promise((r) => setTimeout(r, 2));
			abertas--;
			return { url: URL.createObjectURL(new Blob(['p'])), paginas: 1 };
		});
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('1.pdf'), pdf('2.pdf'), pdf('3.pdf'), pdf('4.pdf')]);
		await s.miniaturasProntas();
		expect(maximo).toBe(1);
		expect(mock).toHaveBeenCalledTimes(4);
	});

	it('imagem com nome de PDF entra marcada, e o botão fica travado até tirar', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf'), pdf('b.pdf'), jpg('disfarçado.pdf')]);
		const ruim = s.itens[2];
		expect(ruim.tipo).toBe('jpg');
		expect(ruim.problema).toBe('"disfarçado.pdf" é JPG. Aqui entra só PDF.');
		expect(ruim.carregando).toBe(false);
		expect(s.comProblema).toBe(1);
		expect(s.motivoBloqueio).toBe('Tire o arquivo marcado em vermelho para continuar.');
		expect(s.podeProcessar).toBe(false);
		s.removerComProblema();
		expect(s.itens).toHaveLength(2);
		expect(s.podeProcessar).toBe(true);
	});

	it('PDF com senha aparece em vermelho assim que a prévia tenta abrir', async () => {
		const s = new SessaoArqx('comprimir');
		await s.adicionar([pdf('contrato-senha.pdf')]);
		await s.miniaturasProntas();
		expect(s.itens[0].problema).toContain('pede senha');
		expect(s.itens[0].miniatura).toBeNull();
		expect(s.podeProcessar).toBe(false);
	});

	it('arquivo vazio e arquivo que não dá para ler', async () => {
		const ilegivel = pdf('nuvem.pdf');
		vi.spyOn(ilegivel, 'slice').mockReturnValue({
			arrayBuffer: () => Promise.reject(new DOMException('x', 'NotReadableError'))
		} as unknown as Blob);
		const s = new SessaoArqx('pdf-para-jpg');
		await s.adicionar([new File([], 'vazio.pdf'), ilegivel]);
		expect(s.itens[0].problema).toBe('"vazio.pdf" está vazio.');
		expect(s.itens[1].problema).toContain('Não consegui ler "nuvem.pdf"');
		expect(s.motivoBloqueio).toBe('Tire os 2 arquivos marcados em vermelho para continuar.');
	});

	it('Juntar pede pelo menos 2 PDFs', async () => {
		const s = new SessaoArqx('juntar');
		expect(s.motivoBloqueio).toBe('Escolha os arquivos para começar.');
		await s.adicionar([pdf('so-um.pdf')]);
		expect(s.motivoBloqueio).toBe('Para juntar, escolha pelo menos 2 PDFs.');
	});

	it('Comprimir aceita vários PDFs de uma vez, e os seguintes entram junto', async () => {
		const s = new SessaoArqx('comprimir');
		const aviso = await s.adicionar([pdf('primeiro.pdf'), pdf('segundo.pdf')]);
		expect(aviso).toBeNull();
		expect(await s.adicionar([pdf('terceiro.pdf')])).toBeNull();
		expect(s.itens.map((i) => i.nome)).toEqual(['primeiro.pdf', 'segundo.pdf', 'terceiro.pdf']);
		expect(s.motivoBloqueio).toBeNull();
		await s.miniaturasProntas();
		expect(revogadas).toEqual([]);
	});

	it('acima do limite de quantidade, o que sobra fica de fora com aviso', async () => {
		const s = new SessaoArqx('jpg-para-pdf');
		await s.adicionar(Array.from({ length: LIMITES.arquivos - 1 }, (_, i) => jpg(`f${i}.jpg`)));
		const aviso = await s.adicionar([jpg('cabe.jpg'), jpg('sobra1.jpg'), jpg('sobra2.jpg')]);
		expect(s.itens).toHaveLength(LIMITES.arquivos);
		expect(s.itens.at(-1)?.nome).toBe('cabe.jpg');
		expect(aviso).toBe(`Cabem ${LIMITES.arquivos} arquivos de uma vez. Ficaram de fora 2: "sobra1.jpg" e "sobra2.jpg".`);
		expect(s.aviso).toBe(aviso);
		s.destruir();
	});

	it('acima da soma total, o que não cabe fica de fora com aviso', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([
			grande(pdf('a.pdf'), 150),
			grande(pdf('b.pdf'), 150),
			grande(pdf('c.pdf'), 150),
			grande(pdf('d.pdf'), 150)
		]);
		expect(s.itens.map((i) => i.nome)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
		expect(s.aviso).toBe('Somando tudo, o máximo de uma vez é 500 MB. Ficou de fora: "d.pdf".');
		// PDF acima de 100 MB fica sem prévia (pesaria demais no celular), mas entra.
		await s.miniaturasProntas();
		expect(s.itens.every((i) => i.miniatura === null && !i.carregando && !i.problema)).toBe(true);
	});

	it('no celular os limites são menores, e a mensagem diz isso', async () => {
		vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148' });
		const s = new SessaoArqx('juntar');
		await s.adicionar([grande(pdf('a.pdf'), 60), grande(pdf('b.pdf'), 30), grande(pdf('c.pdf'), 30), grande(pdf('lona.pdf'), 90)]);
		expect(s.itens.map((i) => i.nome)).toEqual(['a.pdf', 'b.pdf', 'lona.pdf']);
		expect(s.itens[2].problema).toBe('"lona.pdf" tem 90 MB. O máximo por arquivo no celular é 80 MB. No computador ele entra.');
		expect(s.aviso).toBe('Somando tudo, o máximo de uma vez no celular é 100 MB. Ficou de fora: "c.pdf".');
		s.destruir();
	});

	it('PNG grande demais fica em vermelho já na lista, sem prévia (a prévia abriria a imagem inteira)', async () => {
		// Só o cabeçalho: assinatura e IHDR de 10.000 × 10.000 (100 megapixels).
		const cabecalho = new Uint8Array(33);
		cabecalho.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
		new DataView(cabecalho.buffer).setUint32(16, 10_000);
		new DataView(cabecalho.buffer).setUint32(20, 10_000);
		const s = new SessaoArqx('jpg-para-pdf');
		await s.adicionar([new File([cabecalho], 'lona.png', { type: 'image/png' })]);
		expect(s.itens[0].problema).toBe(
			'"lona.png" é grande demais: 10000 x 10000 pixels. Para PNG, o máximo é 50 megapixels. Diminua a imagem ou salve como JPG.'
		);
		expect(s.itens[0].carregando).toBe(false);
		expect(s.podeProcessar).toBe(false);
	});

	it('o File não fica no estado da lista (Finalizado solta o arquivo de verdade)', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf'), pdf('b.pdf')]);
		expect(s.itens.every((i) => !('file' in i))).toBe(true);
		let lidos = 0;
		await s.processar(async (entradas) => {
			lidos = entradas.length;
			return saida('ok');
		});
		expect(lidos).toBe(2);
		s.finalizar();
		// Sem arquivo na lista, não há o que processar de novo.
		expect(await s.processar(async () => saida('x'))).toBe(false);
	});

	it('PDF para JPG avisa quando passa do limite de páginas', async () => {
		const s = new SessaoArqx('pdf-para-jpg');
		await s.adicionar([pdf('a-200p.pdf'), pdf('b-150p.pdf')]);
		await s.miniaturasProntas();
		expect(s.paginasTotal).toBe(350);
		expect(s.motivoBloqueio).toContain(`350 páginas, e o máximo de uma vez é ${LIMITES.paginasParaJpg}`);
	});

	it('remover tira da lista e revoga a prévia', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf')]);
		await s.miniaturasProntas();
		const [, b] = s.itens;
		const url = b.miniatura!;
		s.remover(b.id);
		expect(s.itens.map((i) => i.nome)).toEqual(['a.pdf', 'c.pdf']);
		expect(revogadas).toEqual([url]);
	});

	it('remover no meio da prévia não deixa URL órfã', async () => {
		const mock = vi.mocked(miniaturaDoPdf);
		const espera = adiado<{ url: string; paginas: number }>();
		mock.mockImplementationOnce(() => espera.promessa);
		const s = new SessaoArqx('comprimir');
		await s.adicionar([pdf('lento.pdf')]);
		s.remover(s.itens[0].id);
		const url = URL.createObjectURL(new Blob(['tarde']));
		espera.ok({ url, paginas: 3 });
		await s.miniaturasProntas();
		expect(s.itens).toHaveLength(0);
		expect(revogadas).toContain(url);
	});
});

describe('SessaoArqx — ordem', () => {
	it('mover leva de uma posição para outra e não passa das pontas', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf'), pdf('d.pdf')]);
		s.mover(0, 2);
		expect(s.itens.map((i) => i.nome)).toEqual(['b.pdf', 'c.pdf', 'a.pdf', 'd.pdf']);
		s.mover(3, 0);
		expect(s.itens.map((i) => i.nome)).toEqual(['d.pdf', 'b.pdf', 'c.pdf', 'a.pdf']);
		s.mover(1, 99);
		expect(s.itens.map((i) => i.nome)).toEqual(['d.pdf', 'c.pdf', 'a.pdf', 'b.pdf']);
		s.mover(9, 0); // de fora da lista: nada
		expect(s.itens.map((i) => i.nome)).toEqual(['d.pdf', 'c.pdf', 'a.pdf', 'b.pdf']);
	});

	it('ordenar por nome põe "pagina 2" antes de "pagina 10", sem ligar para maiúscula e acento', async () => {
		const s = new SessaoArqx('jpg-para-pdf');
		await s.adicionar([jpg('pagina 10.jpg'), jpg('Pagina 2.jpg'), jpg('pagina 1.jpg'), jpg('Água.jpg'), jpg('abacaxi.jpg')]);
		s.ordenarPorNome();
		expect(s.itens.map((i) => i.nome)).toEqual(['abacaxi.jpg', 'Água.jpg', 'pagina 1.jpg', 'Pagina 2.jpg', 'pagina 10.jpg']);
	});
});

describe('SessaoArqx — processar', () => {
	it('lê os bytes só agora, na ordem da lista, e guarda o resultado como Blob', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf', 'AAA'), pdf('b.pdf', 'BBB')]);
		s.mover(1, 0);
		const etapas: string[] = [];
		const ok = await s.processar(async (entradas: ArquivoEntrada[], onProgresso: Progresso) => {
			expect(s.status).toBe('processando');
			expect(entradas.map((e) => e.nome)).toEqual(['b.pdf', 'a.pdf']);
			expect(new TextDecoder().decode(entradas[0].bytes)).toBe('%PDF-1.7\nBBB');
			onProgresso(1, 2, 'Juntando');
			etapas.push(`${s.progresso.feito}/${s.progresso.total} ${s.progresso.etapa} ${s.porcentagem}%`);
			onProgresso(2, 2);
			etapas.push(`${s.progresso.feito}/${s.progresso.total} ${s.progresso.etapa} ${s.porcentagem}%`);
			return saida('PDF FINAL', { nome: 'juntado.pdf' });
		});
		expect(ok).toBe(true);
		expect(etapas).toEqual(['1/2 Juntando 50%', '2/2 Juntando 100%']);
		expect(s.status).toBe('pronto');
		const r = s.resultado!;
		expect(r.nome).toBe('juntado.pdf');
		expect(r.tipo).toBe('application/pdf');
		expect(r.tamanho).toBe(9);
		expect(await r.blob.text()).toBe('PDF FINAL');
		expect(r.url.startsWith('blob:')).toBe(true);
		expect(r.baixado).toBe(false);
		expect(r.compressao).toBeNull();
	});

	it('não processa com o botão travado', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('so-um.pdf')]);
		const fn = vi.fn();
		expect(await s.processar(fn)).toBe(false);
		expect(fn).not.toHaveBeenCalled();
		expect(s.status).toBe('escolhendo');
	});

	it('guarda os números do Comprimir', async () => {
		const s = new SessaoArqx('comprimir');
		await s.adicionar([pdf('pesado.pdf')]);
		await s.processar(async () => saida('menor', { original: 1000, final: 250, semGanho: false, textoPreservado: true }));
		expect(s.resultado?.compressao).toEqual({ original: 1000, final: 250, semGanho: false, textoPreservado: true });
		expect(s.resultado?.aviso).toBeNull();
	});

	it('leva o aviso do motor até o resultado (assinatura digital no Comprimir)', async () => {
		const s = new SessaoArqx('comprimir');
		await s.adicionar([pdf('contrato-assinado.pdf')]);
		const aviso = 'Este PDF tem assinatura digital, que não vale na versão comprimida. Guarde também o original.';
		await s.processar(async () => saida('menor', { original: 1000, final: 600, semGanho: false, textoPreservado: true, aviso }));
		expect(s.resultado?.aviso).toBe(aviso);
		s.voltar();
		await s.processar(async () => saida('menor', { original: 1000, final: 600, semGanho: false, textoPreservado: true, aviso: '  ' }));
		expect(s.resultado?.aviso).toBeNull(); // aviso em branco não vira caixa vazia na tela
	});

	it('erro do ARQx mostra a mensagem dele; mexer na lista volta para a escolha', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf'), pdf('b.pdf')]);
		await s.processar(async () => {
			throw new ErroArqx('"b.pdf" pede senha para abrir. Tire a senha e tente de novo.', 'b.pdf');
		});
		expect(s.status).toBe('erro');
		expect(s.erro).toBe('"b.pdf" pede senha para abrir. Tire a senha e tente de novo.');
		expect(s.podeProcessar).toBe(true); // dá para tentar de novo direto
		s.remover(s.itens[1].id);
		expect(s.status).toBe('escolhendo');
		expect(s.erro).toBeNull();
	});

	it('erro desconhecido vira frase em português e vai para o console', async () => {
		const noConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
		const s = new SessaoArqx('comprimir');
		await s.adicionar([pdf('a.pdf')]);
		const bug = new TypeError("Cannot read properties of undefined (reading 'x')");
		await s.processar(async () => {
			throw bug;
		});
		expect(s.erro).toBe(MENSAGEM_GENERICA);
		expect(noConsole).toHaveBeenCalledWith('[ARQx]', bug);
	});

	it('Cancelar volta para a lista na hora, para o motor e joga fora o que ele devolver', async () => {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf'), pdf('b.pdf')]);
		const espera = adiado<void>();
		let parouNoProgresso = false;
		const rodando = s.processar(async (_entradas, onProgresso) => {
			await espera.promessa;
			try {
				onProgresso(1, 2);
			} catch (e) {
				parouNoProgresso = (e as Error).name === 'CanceladoArqx';
				throw e;
			}
			return saida('não deveria aparecer');
		});
		await vi.waitFor(() => expect(s.progresso.etapa).toBe('Começando'));
		s.cancelar();
		expect(s.status).toBe('escolhendo');
		espera.ok();
		expect(await rodando).toBe(false);
		expect(parouNoProgresso).toBe(true);
		expect(s.resultado).toBeNull();
		expect(s.erro).toBeNull();
		expect(s.itens).toHaveLength(2);
	});

	it('motor que ignora o Cancelar e devolve mesmo assim: o resultado é descartado', async () => {
		const s = new SessaoArqx('comprimir');
		await s.adicionar([pdf('a.pdf')]);
		const espera = adiado<void>();
		const rodando = s.processar(async () => {
			await espera.promessa;
			return saida('tarde demais');
		});
		await vi.waitFor(() => expect(s.progresso.etapa).toBe('Começando'));
		s.cancelar();
		espera.ok();
		expect(await rodando).toBe(false);
		expect(s.resultado).toBeNull();
		expect(s.status).toBe('escolhendo');
	});
});

describe('SessaoArqx — baixar, voltar, finalizar', () => {
	async function pronta() {
		const s = new SessaoArqx('juntar');
		await s.adicionar([pdf('a.pdf'), pdf('b.pdf')]);
		await s.miniaturasProntas();
		await s.processar(async () => saida('FINAL', { nome: 'juntado.pdf' }));
		return s;
	}

	it('Baixar usa uma âncora com download e marca como baixado', async () => {
		const s = await pronta();
		const a = { href: '', download: '', rel: '', style: {} as Record<string, string>, click: vi.fn(), remove: vi.fn() };
		vi.stubGlobal('document', { createElement: () => a, body: { appendChild: vi.fn() } });
		s.baixar();
		expect(a.href).toBe(s.resultado!.url);
		expect(a.download).toBe('juntado.pdf');
		expect(a.click).toHaveBeenCalledOnce();
		expect(a.remove).toHaveBeenCalledOnce();
		expect(s.resultado!.baixado).toBe(true);
	});

	it('Voltar e ajustar descarta só o resultado', async () => {
		const s = await pronta();
		const url = s.resultado!.url;
		s.voltar();
		expect(s.status).toBe('escolhendo');
		expect(s.resultado).toBeNull();
		expect(revogadas).toEqual([url]);
		expect(s.itens).toHaveLength(2);
		expect(s.itens.every((i) => i.miniatura)).toBe(true);
	});

	it('Finalizado revoga todas as URLs (prévias e resultado) e zera a tela', async () => {
		const s = await pronta();
		const urls = [...s.itens.map((i) => i.miniatura!), s.resultado!.url];
		s.finalizar();
		expect(new Set(revogadas)).toEqual(new Set(urls));
		expect(s.itens).toEqual([]);
		expect(s.resultado).toBeNull();
		expect(s.status).toBe('escolhendo');
		expect(s.erro).toBeNull();
		expect(s.aviso).toBeNull();
		expect(s.progresso).toEqual({ feito: 0, total: 0, etapa: '' });
		// A tela continua de pé para a próxima rodada.
		await s.adicionar([pdf('de-novo.pdf'), pdf('outro.pdf')]);
		expect(s.itens).toHaveLength(2);
	});

	it('destruir no meio de uma prévia revoga a URL que chega depois e não aceita mais nada', async () => {
		const mock = vi.mocked(miniaturaDoPdf);
		const espera = adiado<{ url: string; paginas: number }>();
		mock.mockImplementationOnce(() => espera.promessa);
		const s = new SessaoArqx('comprimir');
		await s.adicionar([pdf('lento.pdf')]);
		s.destruir();
		const url = URL.createObjectURL(new Blob(['tarde']));
		espera.ok({ url, paginas: 1 });
		await s.miniaturasProntas();
		expect(revogadas).toContain(url);
		expect(await s.adicionar([pdf('depois.pdf')])).toBeNull();
		expect(s.itens).toHaveLength(0);
	});

	it('escolher arquivo novo com o resultado na tela descarta o resultado', async () => {
		const s = await pronta();
		const url = s.resultado!.url;
		await s.adicionar([pdf('mais.pdf')]);
		expect(s.status).toBe('escolhendo');
		expect(s.resultado).toBeNull();
		expect(revogadas).toContain(url);
		expect(s.itens).toHaveLength(3);
	});
});

describe('ARQx — textos', () => {
	it('mensagemDoErro reconhece o ErroArqx pelo nome e traduz o resto', () => {
		const silencio = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(mensagemDoErro(new ErroArqx('Mensagem pronta.'))).toBe('Mensagem pronta.');
		expect(mensagemDoErro(Object.assign(new Error('x'), { name: 'ErroArqx' }))).toBe('x');
		expect(mensagemDoErro(new RangeError('Array buffer allocation failed'))).toBe(MENSAGEM_MEMORIA);
		expect(mensagemDoErro(new Error('Out of memory'))).toBe(MENSAGEM_MEMORIA);
		expect(mensagemDoErro(new DOMException('x', 'NotReadableError'))).toBe(MENSAGEM_LEITURA);
		expect(mensagemDoErro('texto solto')).toBe(MENSAGEM_GENERICA);
		expect(mensagemDoErro(undefined)).toBe(MENSAGEM_GENERICA);
		expect(silencio).toHaveBeenCalledTimes(5);
	});

	it('economia: quanto diminuiu, sem prometer o que não houve', () => {
		expect(economia({ original: 1000, final: 250, semGanho: false })).toEqual({ porcentagem: 75, rotulo: '75% menor' });
		expect(economia({ original: 1000, final: 1000, semGanho: true })).toEqual({ porcentagem: 0, rotulo: 'Mesmo tamanho' });
		expect(economia({ original: 1000, final: 1200, semGanho: false }).rotulo).toBe('Mesmo tamanho');
		expect(economia({ original: 1000, final: 995, semGanho: false }).rotulo).toBe('Menos de 1% menor');
		expect(economia({ original: 1000, final: 1, semGanho: false }).rotulo).toBe('99% menor');
		expect(economia({ original: 0, final: 0, semGanho: false }).rotulo).toBe('Mesmo tamanho');
	});

	it('listarNomes junta com vírgula e "e", e resume a partir do quarto', () => {
		expect(listarNomes([])).toBe('');
		expect(listarNomes(['a.pdf'])).toBe('"a.pdf"');
		expect(listarNomes(['a.pdf', 'b.pdf'])).toBe('"a.pdf" e "b.pdf"');
		expect(listarNomes(['a', 'b', 'c'])).toBe('"a", "b" e "c"');
		expect(listarNomes(['a', 'b', 'c', 'd', 'e'])).toBe('"a", "b", "c" e mais 2');
	});
});
