import { describe, expect, it } from 'vitest';
import {
	degrees,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	PDFPageLeaf,
	PDFRef,
	PDFString,
	type PDFObject
} from 'pdf-lib';
import { juntarPdfs } from './juntar';
import type { ArquivoEntrada } from './tipos';

const N = (nome: string) => PDFName.of(nome);
const texto = (s: string) => PDFHexString.fromText(s);
const arq = (nome: string, bytes: Uint8Array): ArquivoEntrada => ({ nome, bytes });

/** PDF com páginas de tamanhos (e rotação) dados: o tamanho identifica a página no resultado. */
async function pdf(paginas: { w: number; h: number; rot?: number }[]): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	for (const p of paginas) {
		const pagina = doc.addPage([p.w, p.h]);
		if (p.rot) pagina.setRotation(degrees(p.rot));
	}
	return doc.save();
}

const abrir = (bytes: Uint8Array) => PDFDocument.load(bytes, { updateMetadata: false });

/** [largura, altura, rotação] de cada página. */
function medidas(doc: PDFDocument): number[][] {
	return doc.getPages().map((p) => {
		const { width, height } = p.getSize();
		return [width, height, p.getRotation().angle];
	});
}

type Erro = { name: string; message: string; arquivo?: string };
async function erroDe(promessa: Promise<unknown>): Promise<Erro> {
	try {
		await promessa;
	} catch (e) {
		return e as Erro;
	}
	throw new Error('Era para dar erro e não deu.');
}

/** O erro é do ARQx e a mensagem não traz o inglês do pdf-lib. */
function confereErro(e: Erro) {
	expect(e.name).toBe('ErroArqx');
	expect(e.message).not.toMatch(/\b(the|failed|parse|invalid|error|undefined|encrypted)\b/i);
}

/** Lista [anotação, …] da página. */
function anotacoes(doc: PDFDocument, pagina: number): PDFDict[] {
	const lista = doc.getPages()[pagina].node.lookup(N('Annots'), PDFArray);
	return lista.asArray().map((_, i) => lista.lookup(i, PDFDict));
}

/** Índice da página do documento para onde aponta um destino explícito [página, …]. */
function paginaDoDestino(doc: PDFDocument, destino: PDFObject | undefined): number {
	const alvo = destino instanceof PDFArray ? destino.get(0) : undefined;
	return doc.getPages().findIndex((p) => p.ref === alvo);
}

describe('juntarPdfs', () => {
	it('junta na ordem recebida, com o tamanho e a rotação de cada página', async () => {
		const a = await pdf([{ w: 595, h: 842 }, { w: 300, h: 400, rot: 90 }]);
		const b = await pdf([{ w: 842, h: 595 }]);
		const c = await pdf([{ w: 200, h: 200, rot: 270 }]);
		const r = await juntarPdfs([arq('Tabloide A.pdf', a), arq('b.pdf', b), arq('c.pdf', c)]);

		expect(r.nome).toBe('Tabloide A-juntado.pdf');
		expect(r.tipo).toBe('application/pdf');
		const doc = await abrir(r.bytes);
		expect(medidas(doc)).toEqual([
			[595, 842, 0],
			[300, 400, 90],
			[842, 595, 0],
			[200, 200, 270]
		]);
		// Sem nada para levar, o catálogo não ganha formulário, camadas nem marcadores vazios.
		expect(doc.catalog.get(N('AcroForm'))).toBeUndefined();
		expect(doc.catalog.get(N('OCProperties'))).toBeUndefined();
		expect(doc.catalog.get(N('Outlines'))).toBeUndefined();
	});

	it('a ordem é a da lista, não a do nome do arquivo', async () => {
		const a = await pdf([{ w: 100, h: 100 }]);
		const b = await pdf([{ w: 200, h: 200 }]);
		const r = await juntarPdfs([arq('b.pdf', b), arq('a.pdf', a)]);
		expect(r.nome).toBe('b-juntado.pdf');
		expect(medidas(await abrir(r.bytes)).map(([w]) => w)).toEqual([200, 100]);
	});

	it('mantém o tamanho e a rotação que a página herda do galho da árvore', async () => {
		const doc = await PDFDocument.create();
		doc.addPage([100, 100]);
		doc.addPage([100, 100]);
		const raiz = doc.catalog.Pages();
		raiz.set(N('Rotate'), PDFNumber.of(180));
		raiz.set(N('MediaBox'), doc.context.obj([0, 0, 612, 792]));
		for (const p of doc.getPages()) {
			p.node.delete(N('MediaBox'));
			p.node.delete(N('Rotate'));
		}
		const herdado = await doc.save();
		const r = await juntarPdfs([arq('herdado.pdf', herdado), arq('b.pdf', await pdf([{ w: 10, h: 20 }]))]);
		expect(medidas(await abrir(r.bytes))).toEqual([
			[612, 792, 180],
			[612, 792, 180],
			[10, 20, 0]
		]);
	});

	it('avisa o progresso por arquivo e cede a vez ao navegador entre um e outro', async () => {
		const bytes = await pdf([{ w: 100, h: 100 }]);
		const eventos: string[] = [];
		// O cederAVez usa o scheduler.yield do navegador. Aqui ele vira um setTimeout, que roda
		// depois do setTimeout marcado no onProgresso: a ordem prova que a vez foi cedida.
		const g = globalThis as { scheduler?: unknown };
		const antes = g.scheduler;
		g.scheduler = { yield: () => new Promise<void>((ok) => setTimeout(ok, 0)) };
		try {
			await juntarPdfs([arq('um.pdf', bytes), arq('dois.pdf', bytes), arq('tres.pdf', bytes)], {
				onProgresso: (feito, total, etapa) => {
					eventos.push(`${feito}/${total} ${etapa}`);
					// Só roda se a função devolver a vez ao laço de eventos antes de seguir.
					setTimeout(() => eventos.push(`vez ${feito}`), 0);
				}
			});
		} finally {
			g.scheduler = antes;
		}
		expect(eventos).toEqual([
			'0/3 Juntando "um.pdf"',
			'vez 0',
			'1/3 Juntando "dois.pdf"',
			'vez 1',
			'2/3 Juntando "tres.pdf"',
			'vez 2',
			'3/3 Gerando o PDF final',
			'vez 3'
		]);
	});

	it('grava com Producer e Creator neutros e com streams de objetos', async () => {
		const bytes = await pdf([{ w: 100, h: 100 }]);
		const r = await juntarPdfs([arq('a.pdf', bytes), arq('b.pdf', bytes)]);
		const doc = await abrir(r.bytes);
		expect(doc.getProducer()).toBe('Dunamis Space');
		expect(doc.getCreator()).toBe('ARQx');
		expect(doc.getCreationDate()).toBeInstanceOf(Date);
		expect(doc.getTitle()).toBeUndefined();
		expect(Buffer.from(r.bytes).toString('latin1')).toContain('/ObjStm');
	});

	it('conserta a página sem /Type /Page, que o pdf-lib sozinho deixaria para trás', async () => {
		const doc = await PDFDocument.create();
		doc.addPage([100, 100]);
		doc.addPage([300, 300]).node.delete(N('Type'));
		const semTipo = await doc.save();
		// A prova de que o problema existe: lido direto, o pdf-lib só vê uma página.
		expect((await abrir(semTipo)).getPageCount()).toBe(1);

		const r = await juntarPdfs([arq('sem-tipo.pdf', semTipo), arq('b.pdf', await pdf([{ w: 50, h: 50 }]))]);
		expect(medidas(await abrir(r.bytes)).map(([w]) => w)).toEqual([100, 300, 50]);
	});

	it('a mesma página listada duas vezes na árvore vira duas páginas próprias', async () => {
		const doc = await PDFDocument.create();
		const primeira = doc.addPage([100, 100]);
		doc.addPage([200, 200]);
		const raiz = doc.catalog.Pages();
		raiz.Kids().push(primeira.ref);
		raiz.set(N('Count'), PDFNumber.of(3));
		const repetida = await doc.save();

		const r = await juntarPdfs([arq('repetida.pdf', repetida), arq('b.pdf', await pdf([{ w: 50, h: 50 }]))]);
		const out = await abrir(r.bytes);
		expect(medidas(out).map(([w]) => w)).toEqual([100, 200, 100, 50]);
		expect(new Set(out.getPages().map((p) => p.ref)).size).toBe(4);
	});
});

describe('links', () => {
	it('link interno leva à página certa, e o link para site continua', async () => {
		const doc = await PDFDocument.create();
		const ctx = doc.context;
		const p1 = doc.addPage([100, 100]);
		doc.addPage([200, 200]);
		const p3 = doc.addPage([300, 300]);
		const interno = ctx.register(
			ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], Dest: [p3.ref, 'Fit'] })
		);
		const site = ctx.register(
			ctx.obj({
				Type: 'Annot',
				Subtype: 'Link',
				Rect: [0, 50, 50, 100],
				A: { S: 'URI', URI: PDFString.of('https://dspace.verts.me') }
			})
		);
		p1.node.set(N('Annots'), ctx.obj([interno, site]));
		const comLinks = await doc.save();

		const r = await juntarPdfs([arq('capa.pdf', await pdf([{ w: 50, h: 50 }])), arq('links.pdf', comLinks)]);
		const out = await abrir(r.bytes);
		const [link, paraSite] = anotacoes(out, 1);
		// A página 3 do links.pdf é a 4ª do resultado (índice 3), depois da capa.
		expect(paginaDoDestino(out, link.lookup(N('Dest')))).toBe(3);
		const uri = paraSite.lookup(N('A'), PDFDict).lookup(N('URI'));
		expect(uri instanceof PDFString && uri.decodeText()).toBe('https://dspace.verts.me');
		// Nenhuma cópia solta de página: os objetos de página são exatamente os quatro da árvore.
		const folhas = out.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFPageLeaf);
		expect(folhas).toHaveLength(4);
	});

	it('link com nome (o que o Chrome, o Word e o InDesign gravam) passa a apontar direto para a página', async () => {
		const doc = await PDFDocument.create();
		const ctx = doc.context;
		const p1 = doc.addPage([100, 100]);
		const p2 = doc.addPage([200, 200]);
		const p3 = doc.addPage([300, 300]);
		// Jeito atual: árvore /Names /Dests (com um galho no meio), chave em texto.
		const folha = ctx.register(ctx.obj({ Names: [texto('cap2'), [p2.ref, 'XYZ', 0, 200, 0]] }));
		doc.catalog.set(N('Names'), ctx.obj({ Dests: ctx.register(ctx.obj({ Kids: [folha] })) }));
		// Jeito antigo: /Dests no catálogo, chave em nome, valor no formato { D: [...] }.
		doc.catalog.set(N('Dests'), ctx.obj({ cap3: { D: [p3.ref, 'Fit'] } }));
		const links = [
			{ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], Dest: PDFString.of('cap2') },
			{ Type: 'Annot', Subtype: 'Link', Rect: [0, 10, 10, 20], A: { S: 'GoTo', D: texto('cap2') } },
			{ Type: 'Annot', Subtype: 'Link', Rect: [0, 20, 10, 30], Dest: 'cap3' }
		].map((l) => ctx.register(ctx.obj(l)));
		p1.node.set(N('Annots'), ctx.obj(links));
		const ebook = await doc.save();

		const r = await juntarPdfs([arq('capa.pdf', await pdf([{ w: 50, h: 50 }])), arq('ebook.pdf', ebook)]);
		const out = await abrir(r.bytes);
		const [texto1, acao, antigo] = anotacoes(out, 1);
		expect(paginaDoDestino(out, texto1.lookup(N('Dest')))).toBe(2);
		expect(paginaDoDestino(out, acao.lookup(N('A'), PDFDict).lookup(N('D')))).toBe(2);
		expect(paginaDoDestino(out, antigo.lookup(N('Dest')))).toBe(3);
	});
});

describe('formulário', () => {
	async function ficha(valor: string): Promise<Uint8Array> {
		const doc = await PDFDocument.create();
		const pagina = doc.addPage([300, 200]);
		const campo = doc.getForm().createTextField('nome');
		campo.setText(valor);
		campo.addToPage(pagina, { x: 10, y: 10, width: 200, height: 30 });
		return doc.save();
	}

	it('os campos continuam preenchíveis, e o nome repetido ganha "(2)"', async () => {
		const r = await juntarPdfs([arq('ficha-ana.pdf', await ficha('Ana')), arq('ficha-bia.pdf', await ficha('Bia'))]);
		const out = await abrir(r.bytes);
		const form = out.getForm();
		expect(form.getFields().map((f) => f.getName())).toEqual(['nome', 'nome (2)']);
		expect(form.getTextField('nome').getText()).toBe('Ana');
		expect(form.getTextField('nome (2)').getText()).toBe('Bia');
		// O campo da lista é o mesmo que está desenhado na página 2, não uma cópia solta.
		const [widget] = anotacoes(out, 1);
		expect(widget.get(N('Parent'))).toBe(form.getTextField('nome (2)').ref);
	});

	it('assinatura digital deixa de ser campo (o Acrobat acusaria inválida), mas o desenho fica', async () => {
		const doc = await PDFDocument.create();
		const ctx = doc.context;
		const pagina = doc.addPage([300, 200]);
		const assinatura = ctx.register(
			ctx.obj({ Type: 'Sig', Filter: 'Adobe.PPKLite', Contents: PDFHexString.of('00ff') })
		);
		const desenho = ctx.register(
			ctx.stream('0 0 1 rg 0 0 100 30 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 100, 30] })
		);
		const campo = ctx.register(
			ctx.obj({
				Type: 'Annot',
				Subtype: 'Widget',
				FT: 'Sig',
				T: texto('Assinatura1'),
				V: assinatura,
				Rect: [10, 10, 110, 40],
				P: pagina.ref,
				AP: { N: desenho }
			})
		);
		pagina.node.set(N('Annots'), ctx.obj([campo]));
		doc.catalog.set(N('AcroForm'), ctx.obj({ Fields: [campo], SigFlags: 3 }));
		const assinado = await doc.save({ updateFieldAppearances: false });

		const r = await juntarPdfs([arq('contrato.pdf', assinado), arq('anexo.pdf', await ficha('Ana'))]);
		const out = await abrir(r.bytes);
		expect(out.getForm().getFields().map((f) => f.getName())).toEqual(['nome']);
		const [widget] = anotacoes(out, 0);
		expect(widget.get(N('V'))).toBeUndefined();
		expect(widget.lookup(N('AP'), PDFDict).get(N('N'))).toBeInstanceOf(PDFRef);
		expect(out.catalog.lookup(N('AcroForm'), PDFDict).get(N('SigFlags'))).toBeUndefined();
	});
});

describe('camadas', () => {
	/** Uma página com duas camadas: "Rascunho" (oculta) e "Arte" (visível). */
	async function arte(baseOff = false): Promise<Uint8Array> {
		const doc = await PDFDocument.create();
		const ctx = doc.context;
		const pagina = doc.addPage([300, 200]);
		const rascunho = ctx.register(ctx.obj({ Type: 'OCG', Name: texto('Rascunho') }));
		const arteFinal = ctx.register(ctx.obj({ Type: 'OCG', Name: texto('Arte') }));
		pagina.node.Resources()!.set(N('Properties'), ctx.obj({ MC0: rascunho, MC1: arteFinal }));
		// Dois jeitos de dizer a mesma coisa: "Rascunho desligada" ou "tudo desligado, menos a Arte".
		const d = baseOff
			? { BaseState: 'OFF', ON: [arteFinal] }
			: { Order: [arteFinal, rascunho], OFF: [rascunho] };
		doc.catalog.set(N('OCProperties'), ctx.obj({ OCGs: [rascunho, arteFinal], D: d }));
		return doc.save();
	}

	it('com "tudo oculto menos…" (BaseState /OFF), a oculta também continua oculta', async () => {
		const r = await juntarPdfs([arq('a.pdf', await arte(true)), arq('b.pdf', await pdf([{ w: 1, h: 1 }]))]);
		const out = await abrir(r.bytes);
		const d = out.catalog.lookup(N('OCProperties'), PDFDict).lookup(N('D'), PDFDict);
		const rascunho = out.getPages()[0].node.Resources()!.lookup(N('Properties'), PDFDict).get(N('MC0'));
		expect(d.lookup(N('OFF'), PDFArray).asArray()).toEqual([rascunho]);
		// Sem /Order na origem, o painel lista as camadas na ordem da lista, sob o nome do arquivo.
		expect(d.lookup(N('Order'), PDFArray).lookup(0, PDFArray).size()).toBe(3);
	});

	it('a camada oculta continua oculta, e as de cada arquivo ficam sob o nome dele', async () => {
		const r = await juntarPdfs([arq('arte-1.pdf', await arte()), arq('arte-2.pdf', await arte())]);
		const out = await abrir(r.bytes);
		const props = out.catalog.lookup(N('OCProperties'), PDFDict);
		const d = props.lookup(N('D'), PDFDict);
		const usadas = (chave: string) =>
			out.getPages().map((p) => p.node.Resources()!.lookup(N('Properties'), PDFDict).get(N(chave)));
		const rascunhos = usadas('MC0');
		const artes = usadas('MC1');

		// As camadas da lista são as mesmas que as páginas usam (e não cópias soltas).
		expect(new Set(props.lookup(N('OCGs'), PDFArray).asArray())).toEqual(new Set([...rascunhos, ...artes]));
		expect(d.lookup(N('OFF'), PDFArray).asArray()).toEqual(rascunhos);
		const ordem = d.lookup(N('Order'), PDFArray);
		const rotulos = [0, 1].map((i) => (ordem.lookup(i, PDFArray).lookup(0) as PDFHexString).decodeText());
		expect(rotulos).toEqual(['arte-1', 'arte-2']);
	});
});

describe('marcadores', () => {
	async function livro(): Promise<Uint8Array> {
		const doc = await PDFDocument.create();
		const ctx = doc.context;
		const [p1, p2, p3] = [doc.addPage([100, 100]), doc.addPage([200, 200]), doc.addPage([300, 300])];
		const [raiz, cap1, cap2, secao] = [ctx.nextRef(), ctx.nextRef(), ctx.nextRef(), ctx.nextRef()];
		ctx.assign(raiz, ctx.obj({ Type: 'Outlines', First: cap1, Last: cap2, Count: 3 }));
		ctx.assign(cap1, ctx.obj({ Title: texto('Capítulo 1'), Parent: raiz, Next: cap2, Dest: [p1.ref, 'Fit'] }));
		ctx.assign(
			cap2,
			ctx.obj({
				Title: texto('Capítulo 2'),
				Parent: raiz,
				Prev: cap1,
				First: secao,
				Last: secao,
				Count: 1,
				Dest: [p2.ref, 'Fit']
			})
		);
		ctx.assign(secao, ctx.obj({ Title: texto('Seção 2.1'), Parent: cap2, Dest: [p3.ref, 'XYZ', 0, 300, 0] }));
		doc.catalog.set(N('Outlines'), raiz);
		return doc.save();
	}

	/** Uma página, um marcador que usa destino com nome. */
	async function anexo(): Promise<Uint8Array> {
		const doc = await PDFDocument.create();
		const ctx = doc.context;
		const p1 = doc.addPage([400, 400]);
		doc.catalog.set(N('Names'), ctx.obj({ Dests: { Names: [texto('inicio'), [p1.ref, 'Fit']] } }));
		const [raiz, item] = [ctx.nextRef(), ctx.nextRef()];
		ctx.assign(raiz, ctx.obj({ Type: 'Outlines', First: item, Last: item, Count: 1 }));
		ctx.assign(item, ctx.obj({ Title: texto('Anexo'), Parent: raiz, Dest: PDFString.of('inicio') }));
		doc.catalog.set(N('Outlines'), raiz);
		return doc.save();
	}

	it('os de cada arquivo entram em sequência, apontando para as páginas certas', async () => {
		const r = await juntarPdfs([arq('livro.pdf', await livro()), arq('anexo.pdf', await anexo())]);
		const out = await abrir(r.bytes);
		const raizRef = out.catalog.get(N('Outlines'));
		const raiz = out.catalog.lookup(N('Outlines'), PDFDict);

		const topo: { ref: PDFObject; item: PDFDict }[] = [];
		for (let ref = raiz.get(N('First')); ref; ) {
			const item = out.context.lookup(ref, PDFDict);
			topo.push({ ref, item });
			ref = item.get(N('Next'));
		}
		const titulo = (item: PDFDict) => (item.lookup(N('Title')) as PDFHexString).decodeText();
		expect(topo.map(({ item }) => titulo(item))).toEqual(['Capítulo 1', 'Capítulo 2', 'Anexo']);
		expect(topo.map(({ item }) => paginaDoDestino(out, item.lookup(N('Dest'))))).toEqual([0, 1, 3]);

		// Encadeamento refeito: pai, anterior e último.
		for (const [k, { item }] of topo.entries()) {
			expect(item.get(N('Parent'))).toBe(raizRef);
			expect(item.get(N('Prev'))).toBe(k > 0 ? topo[k - 1].ref : undefined);
		}
		expect(raiz.get(N('Last'))).toBe(topo[2].ref);
		// Três no topo, mais a seção 2.1, visível porque o Capítulo 2 está aberto.
		expect(raiz.lookup(N('Count'), PDFNumber).asNumber()).toBe(4);

		const secao = out.context.lookup(topo[1].item.get(N('First')), PDFDict);
		expect(titulo(secao)).toBe('Seção 2.1');
		expect(paginaDoDestino(out, secao.lookup(N('Dest')))).toBe(2);
		expect(secao.get(N('Parent'))).toBe(topo[1].ref);
	});
});

describe('erros', () => {
	it('pede pelo menos 2 arquivos', async () => {
		const bytes = await pdf([{ w: 100, h: 100 }]);
		for (const lista of [[], [arq('so.pdf', bytes)]]) {
			const e = await erroDe(juntarPdfs(lista));
			confereErro(e);
			expect(e.message).toBe('Escolha pelo menos 2 PDFs para juntar.');
		}
	});

	it('recusa mais arquivos que o limite', async () => {
		const bytes = await pdf([{ w: 100, h: 100 }]);
		const e = await erroDe(juntarPdfs(Array.from({ length: 101 }, (_, i) => arq(`${i}.pdf`, bytes))));
		confereErro(e);
		expect(e.message).toBe('Dá para juntar até 100 arquivos de uma vez.');
	});

	it('recusa o que não é PDF e o arquivo vazio, dizendo qual é', async () => {
		const bom = await pdf([{ w: 100, h: 100 }]);
		const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
		const e = await erroDe(juntarPdfs([arq('ok.pdf', bom), arq('foto.pdf', png)]));
		confereErro(e);
		expect(e.arquivo).toBe('foto.pdf');
		expect(e.message).toBe('"foto.pdf" não é um arquivo PDF.');

		const vazio = await erroDe(juntarPdfs([arq('vazio.pdf', new Uint8Array()), arq('ok.pdf', bom)]));
		confereErro(vazio);
		expect(vazio.message).toBe('"vazio.pdf" está vazio.');
	});

	it('PDF protegido: diz o nome e o que fazer (trailer comum e trailer em stream)', async () => {
		const bom = await pdf([{ w: 100, h: 100 }]);
		const doc = await PDFDocument.create();
		doc.addPage();
		// Simula a proteção: /Encrypt no trailer é o que todo leitor de PDF confere.
		doc.context.trailerInfo.Encrypt = doc.context.obj({});
		for (const useObjectStreams of [false, true]) {
			const protegido = await doc.save({ useObjectStreams });
			const e = await erroDe(juntarPdfs([arq('ok.pdf', bom), arq('contrato.pdf', protegido)]));
			confereErro(e);
			expect(e.arquivo).toBe('contrato.pdf');
			expect(e.message).toBe(
				'"contrato.pdf" tem proteção contra edição. Abra o arquivo e salve uma cópia sem proteção (ou use Imprimir > Salvar como PDF) e tente de novo.'
			);
		}
	});

	it('PDF corrompido: diz o nome, em português', async () => {
		const bom = await pdf([{ w: 100, h: 100 }]);
		const lixo = new TextEncoder().encode('%PDF-1.4\nisto não é um PDF de verdade\n%%EOF');
		const e = await erroDe(juntarPdfs([arq('ok.pdf', bom), arq('estragado.pdf', lixo)]));
		confereErro(e);
		expect(e.arquivo).toBe('estragado.pdf');
		expect(e.message).toMatch(/^Não consegui ler "estragado.pdf"\. O arquivo pode estar corrompido/);
	});

	it('PDF cortado no meio (download incompleto) dá erro com o nome', async () => {
		const grande = await pdf([{ w: 100, h: 100 }, { w: 200, h: 200 }, { w: 300, h: 300 }]);
		const cortado = grande.slice(0, Math.floor(grande.length / 2));
		const e = await erroDe(juntarPdfs([arq('ok.pdf', grande), arq('cortado.pdf', cortado)]));
		confereErro(e);
		expect(e.arquivo).toBe('cortado.pdf');
		expect(e.message).toContain('"cortado.pdf"');
	});

	it('página que aponta para objeto inexistente vira erro, não página sumida', async () => {
		const doc = await PDFDocument.create();
		doc.addPage([100, 100]);
		const segunda = doc.addPage([200, 200]);
		doc.context.delete(segunda.ref);
		const furado = await doc.save();
		const e = await erroDe(juntarPdfs([arq('furado.pdf', furado), arq('ok.pdf', await pdf([{ w: 1, h: 1 }]))]));
		confereErro(e);
		expect(e.message).toBe(
			'"furado.pdf" está incompleto (falta parte das páginas). Baixe ou exporte o arquivo de novo e tente outra vez.'
		);
	});

	it('conteúdo da página que não existe vira erro, não página em branco', async () => {
		const doc = await PDFDocument.create();
		const pagina = doc.addPage([100, 100]);
		pagina.drawRectangle({ x: 10, y: 10, width: 20, height: 20 });
		const conteudo = pagina.node.get(N('Contents'));
		const ref = conteudo instanceof PDFArray ? conteudo.get(0) : conteudo;
		doc.context.delete(ref as PDFRef);
		const semConteudo = await doc.save();
		const e = await erroDe(juntarPdfs([arq('ok.pdf', await pdf([{ w: 1, h: 1 }])), arq('branco.pdf', semConteudo)]));
		confereErro(e);
		expect(e.message).toMatch(/^"branco\.pdf" está incompleto/);
	});

	it('PDF sem nenhuma página', async () => {
		const doc = await PDFDocument.create();
		const semPaginas = await doc.save({ addDefaultPage: false });
		const e = await erroDe(juntarPdfs([arq('ok.pdf', await pdf([{ w: 1, h: 1 }])), arq('nada.pdf', semPaginas)]));
		confereErro(e);
		expect(e.message).toBe('"nada.pdf" não tem nenhuma página.');
	});
});
