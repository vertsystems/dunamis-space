// ARQx — Juntar PDF: une vários PDFs num só, na ordem recebida (30/11/2026).
//
// Roda no navegador com o pdf-lib, que mexe na estrutura do PDF sem redesenhar nada: cada
// página entra como veio. O texto continua texto, a imagem não perde qualidade e o tamanho e a
// rotação são os do original. Nada sobe para o servidor.
//
// Além das páginas, vem junto:
// - links para site e links internos (o sumário que leva ao capítulo), inclusive os "com nome"
//   que o Chrome, o Word e o InDesign gravam e que o copyPages do pdf-lib deixaria sem destino;
// - campos de formulário, que continuam preenchíveis (o copyPages traz só o desenho deles);
// - camadas do Illustrator e do InDesign: a que estava oculta continua oculta;
// - marcadores (bookmarks), os de um arquivo depois os do outro.
//
// Fica para trás, de propósito ou porque não há como juntar:
// - assinatura digital. Ela vale para o arquivo original byte a byte e, no arquivo juntado, o
//   Acrobat acusaria "assinatura inválida". O desenho dela continua na página; o campo deixa
//   de ser campo;
// - formulário XFA (o dinâmico do LiveCycle), scripts e a ordem de cálculo dos campos;
// - a estrutura de acessibilidade (PDF marcado), os rótulos de página (i, ii, iii…), os anexos
//   do documento e o jeito de abrir do primeiro arquivo (zoom, painel lateral).
//
// PDF com senha ou com proteção contra edição não entra: o pdf-lib não decifra, e a página
// copiada sairia ilegível. A pessoa recebe o caminho para tirar a proteção.

import {
	ParseSpeeds,
	PDFArray,
	PDFBool,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFNumber,
	PDFObjectCopier,
	PDFPage,
	PDFPageLeaf,
	PDFPageTree,
	PDFRef,
	PDFString,
	type PDFContext,
	type PDFObject
} from 'pdf-lib';
import { cederAVez, detectarTipo, formatarBytes, limites, nomeBase, nomeDeSaida } from './arquivos';
import { ErroArqx, type ArquivoEntrada, type ArquivoSaida, type OpcoesJuntar } from './tipos';

const N = (nome: string) => PDFName.of(nome);

/** Trava contra laço em arquivo malformado (árvore que aponta para si mesma). */
const PROFUNDIDADE_MAX = 64;

/** O que cada arquivo deixa para o fim, quando o catálogo do PDF juntado é montado. */
type Acumulado = {
	campos: PDFRef[];
	nomesDeCampo: Set<string>;
	aparenciaPadrao?: PDFObject;
	recursosDoFormulario?: PDFDict;
	precisaAparencia: boolean;
	camadas: {
		grupos: PDFObject[];
		ocultas: PDFObject[];
		ordem: PDFObject[];
		travadas: PDFObject[];
		radios: PDFObject[];
		automaticas: PDFObject[];
	};
	marcadores: PDFRef[];
};

/**
 * Junta os PDFs na ordem recebida.
 *
 * Progresso: `onProgresso(i, total, 'Juntando "<nome>"')` antes de cada arquivo e
 * `onProgresso(total, total, 'Gerando o PDF final')` antes de gravar. Entre um arquivo e outro a
 * função cede a vez ao navegador, para a tela não congelar.
 */
export async function juntarPdfs(
	arquivos: ArquivoEntrada[],
	opcoes: OpcoesJuntar = {}
): Promise<ArquivoSaida> {
	const { onProgresso } = opcoes;
	conferirEntrada(arquivos);

	// updateMetadata: false, senão o pdf-lib carimba "pdf-lib" como Producer e Creator.
	const destino = await PDFDocument.create({ updateMetadata: false });
	const acumulado: Acumulado = {
		campos: [],
		nomesDeCampo: new Set(),
		precisaAparencia: false,
		camadas: { grupos: [], ocultas: [], ordem: [], travadas: [], radios: [], automaticas: [] },
		marcadores: []
	};

	const total = arquivos.length;
	const nomeFinal = nomeDeSaida(arquivos[0].nome, 'juntado', 'pdf');
	for (let i = 0; i < total; i++) {
		onProgresso?.(i, total, `Juntando "${arquivos[i].nome}"`);
		// A barra de progresso só anda e a aba só responde se o navegador tiver a vez.
		await cederAVez();
		await juntarUm(arquivos[i], destino, acumulado);
		// O que foi copiado tem bytes próprios no destino: o original já pode sair da memória. Com
		// 400 MB de entrada, isso tira uns 400 MB do pico (medido: 1,27 GB → 0,84 GB).
		arquivos[i] = { nome: arquivos[i].nome, bytes: new Uint8Array(0) };
	}

	onProgresso?.(total, total, 'Gerando o PDF final');
	await cederAVez();
	tentar('formulário', () => fecharFormulario(destino, acumulado));
	tentar('camadas', () => fecharCamadas(destino, acumulado));
	tentar('marcadores', () => fecharMarcadores(destino, acumulado));

	const agora = new Date();
	destino.setProducer('Dunamis Space');
	destino.setCreator('ARQx');
	destino.setCreationDate(agora);
	destino.setModificationDate(agora);

	let bytes: Uint8Array;
	try {
		bytes = await destino.save({
			useObjectStreams: true,
			addDefaultPage: false,
			// true faria o pdf-lib redesenhar os campos de formulário com a fonte dele, trocando a
			// aparência que veio do Acrobat.
			updateFieldAppearances: false,
			// Sem as pausas do pdf-lib: elas são setTimeout, que o navegador segura por 1 s cada
			// numa aba em segundo plano (20 PDFs levaram 26 s em vez de 0,5 s). Gravar de uma vez
			// leva uns 0,2 s com 140 MB, e a etapa "Gerando o PDF final" já está na tela.
			objectsPerTick: Infinity
		});
	} catch (e) {
		if (faltouMemoria(e)) throw erroDeMemoria();
		throw new ErroArqx('Não consegui montar o PDF final. Tente de novo; se continuar, junte menos arquivos por vez.');
	}

	return { nome: nomeFinal, bytes, tipo: 'application/pdf' };
}

// ---- Entrada --------------------------------------------------------------------------------

function conferirEntrada(arquivos: ArquivoEntrada[]): void {
	if (!Array.isArray(arquivos) || arquivos.length < 2) {
		throw new ErroArqx('Escolha pelo menos 2 PDFs para juntar.');
	}
	// A tela já confere os limites; aqui é a última barreira antes de a aba ficar sem memória.
	const lim = limites();
	if (arquivos.length > lim.arquivos) {
		throw new ErroArqx(`Dá para juntar até ${lim.arquivos} arquivos de uma vez.`);
	}
	const soma = arquivos.reduce((s, a) => s + (a.bytes?.length ?? 0), 0);
	if (soma > lim.total) {
		throw new ErroArqx(
			`Os arquivos somam ${formatarBytes(soma)}. O máximo de uma vez é ${formatarBytes(lim.total)}.`
		);
	}
}

/**
 * Lê um arquivo, copia as páginas e o que vem com elas para o destino e solta a origem. A origem
 * e o copiador vivem só dentro desta função: ao sair dela, o navegador pode liberar a memória do
 * arquivo lido antes de abrir o próximo (o que foi copiado tem bytes próprios no destino).
 */
async function juntarUm(arquivo: ArquivoEntrada, destino: PDFDocument, acumulado: Acumulado) {
	const { nome } = arquivo;
	const origem = await abrir(arquivo);
	try {
		prepararArvore(origem, nome);
		if (origem.getPageCount() === 0) throw new ErroArqx(`"${nome}" não tem nenhuma página.`, nome);
		// Antes de copiar: o link com nome passa a apontar direto para a página.
		tentar('links com nome', () => resolverDestinosComNome(origem));
		const copiador = PDFObjectCopier.for(origem.context, destino.context);
		copiarPaginas(origem, destino, copiador);
		// Os extras não podem derrubar a junção: o que importa é a página. Se um deles falhar num
		// arquivo malformado, ele fica de fora e o resto segue.
		tentar('formulário', () => levarFormulario(origem, destino, copiador, acumulado));
		tentar('camadas', () => levarCamadas(origem, nome, destino, copiador, acumulado));
		tentar('marcadores', () => levarMarcadores(origem, destino, copiador, acumulado));
	} catch (e) {
		if (ehErroArqx(e)) throw e;
		if (faltouMemoria(e)) throw erroDeMemoria();
		throw ilegivel(nome);
	}
}

async function abrir({ nome, bytes }: ArquivoEntrada): Promise<PDFDocument> {
	if (!bytes || bytes.length === 0) throw new ErroArqx(`"${nome}" está vazio.`, nome);
	if (detectarTipo(bytes) !== 'pdf') throw new ErroArqx(`"${nome}" não é um arquivo PDF.`, nome);
	let doc: PDFDocument;
	try {
		// ignoreEncryption: a proteção é conferida logo abaixo, pelo isEncrypted. O erro que o
		// pdf-lib lançaria (EncryptedPDFError) não passa no instanceof (a classe é compilada para
		// ES5) e só se reconhece pela mensagem em inglês.
		doc = await PDFDocument.load(bytes, {
			ignoreEncryption: true,
			updateMetadata: false,
			// Sem as pausas do pdf-lib (setTimeout, seguradas em aba de fundo; ver o save). Ler de
			// uma vez é rápido: 0,6 s num PDF de 84 mil objetos, e a vez é cedida entre um arquivo
			// e outro (cederAVez).
			parseSpeed: ParseSpeeds.Fastest
		});
	} catch (e) {
		if (faltouMemoria(e)) throw erroDeMemoria();
		if (temMarcaDeProtecao(bytes)) throw protegido(nome);
		throw ilegivel(nome);
	}
	if (doc.isEncrypted) throw protegido(nome);
	return doc;
}

/**
 * Confere a árvore de páginas antes de copiar. O pdf-lib só enxerga a página marcada com
 * /Type /Page (e o galho marcado com /Type /Pages): a que vem sem a marca sumiria do resultado
 * sem aviso, então é marcada aqui. Já a página (ou o conteúdo dela) que aponta para um objeto que
 * não existe, como num arquivo cortado no meio do download, vira erro: ninguém pode receber um
 * PDF com página faltando ou em branco achando que está tudo certo.
 */
function prepararArvore(origem: PDFDocument, nome: string): void {
	const ctx = origem.context;
	const vistos = new Set<PDFDict>();
	let faltando = 0;

	const visitar = (item: PDFObject | undefined, nivel: number): void => {
		const no = item instanceof PDFRef ? ctx.lookup(item) : item;
		if (!(no instanceof PDFDict)) {
			faltando++;
			return;
		}
		if (vistos.has(no) || nivel > PROFUNDIDADE_MAX) return;
		vistos.add(no);

		const filhos = no.lookup(N('Kids'));
		const ehGalho = no instanceof PDFPageTree || (!(no instanceof PDFPageLeaf) && filhos instanceof PDFArray);
		if (ehGalho) {
			if (!(no instanceof PDFPageTree) && item instanceof PDFRef) {
				no.set(N('Type'), N('Pages'));
				ctx.assign(item, PDFPageTree.fromMapWithContext(new Map(no.entries()), ctx));
			}
			if (filhos instanceof PDFArray) {
				for (let i = 0; i < filhos.size(); i++) visitar(filhos.get(i), nivel + 1);
			}
			return;
		}

		if (!(no instanceof PDFPageLeaf) && item instanceof PDFRef) {
			no.set(N('Type'), N('Page'));
			ctx.assign(item, PDFPageLeaf.fromMapWithContext(new Map(no.entries()), ctx));
		}
		const conteudo = no.get(N('Contents'));
		const partes = conteudo instanceof PDFRef ? [conteudo] : conteudo instanceof PDFArray ? conteudo.asArray() : [];
		for (const parte of partes) if (parte instanceof PDFRef && !ctx.lookup(parte)) faltando++;
	};

	visitar(origem.catalog.get(N('Pages')), 0);
	if (faltando > 0) {
		throw new ErroArqx(
			`"${nome}" está incompleto (falta parte das páginas). Baixe ou exporte o arquivo de novo e tente outra vez.`,
			nome
		);
	}
}

// ---- Páginas --------------------------------------------------------------------------------

/**
 * Copia as páginas como o copyPages do pdf-lib (tamanho, rotação e recursos herdados do galho
 * entram na própria página), com uma diferença: copia pela referência, não pelo objeto. Assim o
 * copiador anota "a página 3 da origem é a página 7 do destino", e o link interno ou o campo de
 * formulário que aponta para outra página do mesmo arquivo continua apontando para ela. Pelo
 * objeto, o link levaria a uma cópia solta da página, fora do documento e pesando no arquivo.
 */
function copiarPaginas(origem: PDFDocument, destino: PDFDocument, copiador: PDFObjectCopier): void {
	const usadas = new Set<PDFRef>();
	for (const pagina of origem.getPages()) {
		const copia: PDFObject = copiador.copy(pagina.ref as PDFObject);
		let ref = copia instanceof PDFRef ? copia : destino.context.register(copia);
		if (usadas.has(ref)) {
			// A mesma página duas vezes na árvore (raro, mas acontece): a segunda vira cópia
			// própria, senão um mesmo objeto ficaria em dois lugares do documento.
			ref = destino.context.register(copiador.copy(pagina.node));
		}
		usadas.add(ref);
		const folha = destino.context.lookup(ref);
		// Não acontece (o copiador sempre devolve página para página); se acontecer, vira o erro
		// de arquivo ilegível em juntarUm.
		if (!(folha instanceof PDFPageLeaf)) throw new Error('A cópia da página não é uma página.');
		destino.addPage(PDFPage.of(folha, ref, destino));
	}
}

// ---- Links com nome -------------------------------------------------------------------------

/**
 * O link "com nome" diz "vá para 'capitulo-2'", e é o catálogo do PDF que diz onde fica
 * 'capitulo-2'. O catálogo não vem com as páginas, então o link chegaria ao arquivo juntado sem
 * destino. Aqui, ainda na origem, cada link e marcador com nome passa a apontar direto para a
 * página; na cópia, o copiador troca a página da origem pela do destino.
 */
function resolverDestinosComNome(origem: PDFDocument): void {
	const ctx = origem.context;
	// Dois jeitos de guardar os nomes: o antigo (/Dests no catálogo, chave é nome) e o atual
	// (árvore /Names /Dests, chave é texto).
	const porNome = origem.catalog.lookup(N('Dests'));
	const nomes = origem.catalog.lookup(N('Names'));
	let porTexto: Map<string, PDFObject> | null = null;

	const explicito = (valor: PDFObject | undefined): PDFObject | undefined => {
		const v = valor instanceof PDFRef ? ctx.lookup(valor) : valor;
		if (v instanceof PDFArray) return v;
		// Também vale { D: [página, …] }.
		if (v instanceof PDFDict) {
			const d = v.lookup(N('D'));
			if (d instanceof PDFArray) return d;
		}
		return undefined;
	};
	const procurar = (alvo: PDFObject | undefined): PDFObject | undefined => {
		if (alvo instanceof PDFName) return porNome instanceof PDFDict ? explicito(porNome.lookup(alvo)) : undefined;
		if (alvo instanceof PDFString || alvo instanceof PDFHexString) {
			porTexto ??= lerArvoreDeNomes(nomes instanceof PDFDict ? nomes.lookup(N('Dests')) : undefined, ctx);
			return explicito(porTexto.get(alvo.decodeText()));
		}
		return undefined;
	};
	const consertar = (dono: PDFObject | undefined) => {
		const d = dono instanceof PDFRef ? ctx.lookup(dono) : dono;
		if (!(d instanceof PDFDict)) return;
		const direto = procurar(d.lookup(N('Dest')));
		if (direto) d.set(N('Dest'), direto);
		const acao = d.lookup(N('A'));
		if (acao instanceof PDFDict && acao.lookup(N('S')) === N('GoTo')) {
			const alvo = procurar(acao.lookup(N('D')));
			if (alvo) acao.set(N('D'), alvo);
		}
	};

	if (!(porNome instanceof PDFDict) && !(nomes instanceof PDFDict)) return;
	for (const pagina of origem.getPages()) {
		const anotacoes = pagina.node.lookup(N('Annots'));
		if (!(anotacoes instanceof PDFArray)) continue;
		for (let i = 0; i < anotacoes.size(); i++) consertar(anotacoes.get(i));
	}
	cadaMarcador(origem, (item) => consertar(item));
}

/** Lê a árvore de nomes inteira (folhas em /Names, galhos em /Kids). */
function lerArvoreDeNomes(raiz: PDFObject | undefined, ctx: PDFContext): Map<string, PDFObject> {
	const mapa = new Map<string, PDFObject>();
	const vistos = new Set<PDFDict>();
	const visitar = (item: PDFObject | undefined, nivel: number) => {
		const no = item instanceof PDFRef ? ctx.lookup(item) : item;
		if (!(no instanceof PDFDict) || vistos.has(no) || nivel > PROFUNDIDADE_MAX) return;
		vistos.add(no);
		const pares = no.lookup(N('Names'));
		if (pares instanceof PDFArray) {
			for (let i = 0; i + 1 < pares.size(); i += 2) {
				const chave = pares.lookup(i);
				if (chave instanceof PDFString || chave instanceof PDFHexString) mapa.set(chave.decodeText(), pares.get(i + 1));
			}
		}
		const filhos = no.lookup(N('Kids'));
		if (filhos instanceof PDFArray) for (let i = 0; i < filhos.size(); i++) visitar(filhos.get(i), nivel + 1);
	};
	visitar(raiz, 0);
	return mapa;
}

// ---- Formulário -----------------------------------------------------------------------------

/**
 * O desenho do campo vem com a página, mas a lista de campos mora no catálogo (/AcroForm), que o
 * copyPages não leva. Sem ela, o valor preenchido continua visível, mas o campo deixa de ser
 * editável. Aqui os campos de cada arquivo entram na lista do PDF juntado.
 */
function levarFormulario(origem: PDFDocument, destino: PDFDocument, copiador: PDFObjectCopier, acc: Acumulado) {
	const formulario = origem.catalog.lookup(N('AcroForm'));
	if (!(formulario instanceof PDFDict)) return;
	const campos = formulario.lookup(N('Fields'));
	if (!(campos instanceof PDFArray) || campos.size() === 0) return;

	const novos: PDFRef[] = [];
	for (let i = 0; i < campos.size(); i++) {
		if (!(campos.lookup(i) instanceof PDFDict)) continue;
		// Os campos com desenho na página já vieram com ela, e o copiador devolve a mesma cópia.
		const copia: PDFObject = copiador.copy(campos.get(i));
		const ref = copia instanceof PDFRef ? copia : destino.context.register(copia);
		// O mesmo campo duas vezes na lista (arquivo malformado) entra uma vez só.
		if (novos.includes(ref)) continue;
		const campo = destino.context.lookup(ref);
		if (!(campo instanceof PDFDict)) continue;
		// Assinatura digital: tira o valor (a assinatura em si) e não entra na lista. O desenho
		// fica na página; o Acrobat não tem o que conferir e não acusa "assinatura inválida".
		if (tirarAssinaturas(campo, undefined, 0)) continue;
		novos.push(ref);
	}

	// Dois arquivos com um campo "nome" (o mesmo formulário preenchido duas vezes, por exemplo):
	// com o mesmo nome, o leitor de PDF trata os dois como um só e o valor de um aparece no
	// outro. O segundo vira "nome (2)".
	for (const ref of novos) {
		const campo = destino.context.lookup(ref, PDFDict);
		const nome = textoDe(campo.lookup(N('T')));
		if (nome === undefined) continue;
		let livre = nome;
		for (let k = 2; acc.nomesDeCampo.has(livre); k++) livre = `${nome} (${k})`;
		if (livre !== nome) campo.set(N('T'), PDFHexString.fromText(livre));
		acc.nomesDeCampo.add(livre);
	}
	acc.campos.push(...novos);

	// Fonte e tamanho padrão dos campos: vale o do primeiro arquivo que tiver. As fontes (/DR)
	// somam; se dois arquivos usam o mesmo apelido de fonte, fica a do primeiro. Isso só pesa se
	// alguém editar o campo depois: o desenho que veio continua o mesmo.
	const da = formulario.lookup(N('DA'));
	if (da && !acc.aparenciaPadrao) acc.aparenciaPadrao = copiador.copy(da);
	const recursos = formulario.lookup(N('DR'));
	if (recursos instanceof PDFDict) {
		acc.recursosDoFormulario ??= destino.context.obj({});
		for (const [categoria] of recursos.entries()) {
			const itens = recursos.lookup(categoria);
			if (!(itens instanceof PDFDict)) continue;
			const atual = acc.recursosDoFormulario.lookup(categoria);
			const alvo = atual instanceof PDFDict ? atual : destino.context.obj({});
			if (alvo !== atual) acc.recursosDoFormulario.set(categoria, alvo);
			for (const [chave, valor] of itens.entries()) {
				if (!alvo.has(chave)) alvo.set(chave, copiador.copy(valor));
			}
		}
	}
	const precisa = formulario.lookup(N('NeedAppearances'));
	if (precisa instanceof PDFBool && precisa.asBoolean()) acc.precisaAparencia = true;
}

/**
 * Tira o valor dos campos de assinatura (o tipo /FT é herdado do pai). Devolve true se o próprio
 * campo é de assinatura.
 */
function tirarAssinaturas(campo: PDFDict, tipoDoPai: PDFObject | undefined, nivel: number): boolean {
	if (nivel > PROFUNDIDADE_MAX) return false;
	const tipo = campo.lookup(N('FT')) ?? tipoDoPai;
	const ehAssinatura = tipo === N('Sig');
	if (ehAssinatura) campo.delete(N('V'));
	const filhos = campo.lookup(N('Kids'));
	if (filhos instanceof PDFArray) {
		for (let i = 0; i < filhos.size(); i++) {
			const filho = filhos.lookup(i);
			if (filho instanceof PDFDict) tirarAssinaturas(filho, tipo, nivel + 1);
		}
	}
	return ehAssinatura;
}

function fecharFormulario(destino: PDFDocument, acc: Acumulado): void {
	if (acc.campos.length === 0) return;
	const formulario = destino.context.obj({ Fields: acc.campos });
	if (acc.aparenciaPadrao) formulario.set(N('DA'), acc.aparenciaPadrao);
	if (acc.recursosDoFormulario) formulario.set(N('DR'), acc.recursosDoFormulario);
	if (acc.precisaAparencia) formulario.set(N('NeedAppearances'), PDFBool.True);
	destino.catalog.set(N('AcroForm'), destino.context.register(formulario));
}

// ---- Camadas --------------------------------------------------------------------------------

/**
 * Camadas (Illustrator e InDesign gravam as do arquivo como "conteúdo opcional"). O desenho de
 * cada camada vem com a página, mas a lista de camadas e quais estão ocultas mora no catálogo.
 * Sem ela, uma camada oculta (rascunho, guia, observação) apareceria no PDF juntado.
 */
function levarCamadas(
	origem: PDFDocument,
	nome: string,
	destino: PDFDocument,
	copiador: PDFObjectCopier,
	acc: Acumulado
) {
	const propriedades = origem.catalog.lookup(N('OCProperties'));
	if (!(propriedades instanceof PDFDict)) return;
	const lista = propriedades.lookup(N('OCGs'));
	if (!(lista instanceof PDFArray) || lista.size() === 0) return;
	const config = propriedades.lookup(N('D'));
	const d = config instanceof PDFDict ? config : undefined;
	const copiar = (chave: string): PDFObject[] => {
		const v = d?.lookup(N(chave));
		return v instanceof PDFArray ? v.asArray().map((x) => copiador.copy(x)) : [];
	};

	// Tudo é calculado antes e só entra no acumulado no fim: se algo falhar no meio, nenhuma
	// camada fica listada sem a informação de oculta.
	const grupos = lista.asArray().map((x) => copiador.copy(x));
	let ocultas: PDFObject[];
	if (d?.lookup(N('BaseState')) === N('OFF')) {
		// Tudo começa oculto, menos o que está em /ON.
		const ligadas = new Set(copiar('ON'));
		ocultas = grupos.filter((g) => !ligadas.has(g));
	} else {
		ocultas = copiar('OFF');
	}
	const ordem = d?.lookup(N('Order')) instanceof PDFArray ? copiar('Order') : grupos;
	const travadas = copiar('Locked');
	const radios = copiar('RBGroups');
	const automaticas = copiar('AS');

	acc.camadas.grupos.push(...grupos);
	acc.camadas.ocultas.push(...ocultas);
	// No painel de camadas, as de cada arquivo ficam agrupadas sob o nome dele (dois arquivos do
	// Illustrator teriam duas "Camada 1" lado a lado).
	acc.camadas.ordem.push(destino.context.obj([PDFHexString.fromText(nomeBase(nome)), ...ordem]));
	acc.camadas.travadas.push(...travadas);
	acc.camadas.radios.push(...radios);
	acc.camadas.automaticas.push(...automaticas);
}

function fecharCamadas(destino: PDFDocument, acc: Acumulado): void {
	const c = acc.camadas;
	if (c.grupos.length === 0) return;
	const config = destino.context.obj({ Order: c.ordem, OFF: c.ocultas });
	if (c.travadas.length) config.set(N('Locked'), destino.context.obj(c.travadas));
	if (c.radios.length) config.set(N('RBGroups'), destino.context.obj(c.radios));
	if (c.automaticas.length) config.set(N('AS'), destino.context.obj(c.automaticas));
	destino.catalog.set(N('OCProperties'), destino.context.obj({ OCGs: c.grupos, D: config }));
}

// ---- Marcadores -----------------------------------------------------------------------------

/** Visita cada marcador (bookmark) da origem, filhos inclusive. nivel 0 = topo da lista. */
function cadaMarcador(
	origem: PDFDocument,
	visitar: (item: PDFDict, ref: PDFObject, nivel: number) => void
): void {
	const ctx = origem.context;
	const raiz = origem.catalog.lookup(N('Outlines'));
	if (!(raiz instanceof PDFDict)) return;
	const vistos = new Set<PDFDict>();
	const irmaos = (primeiro: PDFObject | undefined, nivel: number) => {
		let atual = primeiro;
		while (atual) {
			const item = atual instanceof PDFRef ? ctx.lookup(atual) : atual;
			if (!(item instanceof PDFDict) || vistos.has(item) || nivel > PROFUNDIDADE_MAX) return;
			vistos.add(item);
			visitar(item, atual, nivel);
			irmaos(item.get(N('First')), nivel + 1);
			atual = item.get(N('Next'));
		}
	};
	irmaos(raiz.get(N('First')), 0);
}

/**
 * Os marcadores de cada arquivo entram em sequência, no topo da lista. Cada marcador do topo é
 * copiado com seus filhos; o encadeamento entre eles (anterior, próximo, pai) é refeito no fim,
 * em fecharMarcadores.
 */
function levarMarcadores(
	origem: PDFDocument,
	destino: PDFDocument,
	copiador: PDFObjectCopier,
	acc: Acumulado
): void {
	const topo: { item: PDFDict; ref: PDFObject }[] = [];
	cadaMarcador(origem, (item, ref, nivel) => {
		// /SE aponta para a estrutura de acessibilidade, que não vem; copiá-la traria uma árvore
		// inteira de objetos soltos para dentro do arquivo.
		item.delete(N('SE'));
		if (nivel === 0) topo.push({ item, ref });
	});
	for (const { item } of topo) {
		// Sem pai e sem irmãos, a cópia leva só este marcador e os filhos dele (e não a raiz da
		// origem, que ficaria solta no arquivo). O encadeamento volta em fecharMarcadores.
		item.delete(N('Parent'));
		item.delete(N('Prev'));
		item.delete(N('Next'));
	}
	const copias: PDFRef[] = [];
	for (const { ref } of topo) {
		const copia: PDFObject = copiador.copy(ref);
		copias.push(copia instanceof PDFRef ? copia : destino.context.register(copia));
	}
	acc.marcadores.push(...copias);
}

function fecharMarcadores(destino: PDFDocument, acc: Acumulado): void {
	const lista = acc.marcadores;
	if (lista.length === 0) return;
	const ctx = destino.context;
	const raiz = ctx.obj({ Type: 'Outlines' });
	const raizRef = ctx.register(raiz);
	// /Count da raiz: quantos marcadores aparecem abertos. Cada um do topo conta 1 e, se estiver
	// aberto (/Count positivo), soma os filhos visíveis.
	let visiveis = 0;
	lista.forEach((ref, k) => {
		const item = ctx.lookup(ref, PDFDict);
		item.set(N('Parent'), raizRef);
		if (k > 0) item.set(N('Prev'), lista[k - 1]);
		else item.delete(N('Prev'));
		if (k < lista.length - 1) item.set(N('Next'), lista[k + 1]);
		else item.delete(N('Next'));
		const n = item.lookup(N('Count'));
		visiveis += 1 + (n instanceof PDFNumber && n.asNumber() > 0 ? n.asNumber() : 0);
	});
	raiz.set(N('First'), lista[0]);
	raiz.set(N('Last'), lista[lista.length - 1]);
	raiz.set(N('Count'), PDFNumber.of(visiveis));
	destino.catalog.set(N('Outlines'), raizRef);
}

// ---- Erros e utilidades ---------------------------------------------------------------------

function tentar(oque: string, fazer: () => void): void {
	try {
		fazer();
	} catch (e) {
		console.warn(`[ARQx] Juntar: ${oque} ficou de fora deste arquivo.`, e);
	}
}

function textoDe(v: PDFObject | undefined): string | undefined {
	return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : undefined;
}

function ehErroArqx(e: unknown): e is ErroArqx {
	return e instanceof Error && e.name === 'ErroArqx';
}

/**
 * Falta de memória no navegador. Cada um diz de um jeito: "Array buffer allocation failed"
 * (Chrome), "allocation size overflow" (Firefox), "Out of memory" (Safari). Estouro de pilha
 * ("Maximum call stack size exceeded") não entra: é arquivo malformado, não falta de memória.
 */
function faltouMemoria(e: unknown): boolean {
	return e instanceof Error && /out of memory|allocation/i.test(e.message);
}

function erroDeMemoria(): ErroArqx {
	return new ErroArqx(
		'Os arquivos são grandes demais para juntar de uma vez neste aparelho. Junte menos arquivos por vez ou use um computador.'
	);
}

function protegido(nome: string): ErroArqx {
	return new ErroArqx(
		`"${nome}" tem proteção contra edição. Abra o arquivo e salve uma cópia sem proteção (ou use Imprimir > Salvar como PDF) e tente de novo.`,
		nome
	);
}

function ilegivel(nome: string): ErroArqx {
	return new ErroArqx(
		`Não consegui ler "${nome}". O arquivo pode estar corrompido ou incompleto: abra no computador, salve de novo como PDF e tente outra vez.`,
		nome
	);
}

/**
 * Se o pdf-lib não conseguiu nem ler o arquivo, procura a marca /Encrypt nos bytes para dar a
 * mensagem certa (proteção) em vez de "corrompido". Só roda quando a leitura já falhou.
 */
function temMarcaDeProtecao(bytes: Uint8Array): boolean {
	const marca = [0x2f, 0x45, 0x6e, 0x63, 0x72, 0x79, 0x70, 0x74]; // "/Encrypt"
	for (let i = bytes.indexOf(0x2f); i >= 0 && i <= bytes.length - marca.length; i = bytes.indexOf(0x2f, i + 1)) {
		let k = 1;
		while (k < marca.length && bytes[i + k] === marca[k]) k++;
		if (k === marca.length) return true;
	}
	return false;
}
