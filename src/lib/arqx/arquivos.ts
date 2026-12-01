// ARQx — o que vale para as quatro ferramentas: reconhecer o arquivo pelos primeiros bytes (a
// extensão e o tipo que o navegador informa mentem), os limites e os nomes de download.

import { formatarBytes as formatarComoOPagsUp } from '$lib/pagsup/documentos';

export type TipoArquivo = 'pdf' | 'jpg' | 'png' | 'heic' | 'webp' | 'gif' | 'outro';

/**
 * Tamanho para a tela, no formato do resto do dspace ("2 KB", "1,5 MB"), sem o ",0" de número
 * redondo: "até 200 MB cada" e não "até 200,0 MB cada".
 */
export function formatarBytes(n: number): string {
	return formatarComoOPagsUp(n).replace(/,0 MB$/, ' MB');
}

export type Limites = {
	/** Tamanho máximo de um arquivo. */
	porArquivo: number;
	/** Soma de todos os arquivos de uma vez. */
	total: number;
	/** Quantidade de arquivos de uma vez. */
	arquivos: number;
	/** Páginas convertidas em JPG de uma vez (somando todos os PDFs). */
	paginasParaJpg: number;
};

/**
 * Limites de entrada no computador. Tudo é feito na memória da aba, e o trabalho pede de 2,5 a 8
 * vezes o tamanho da entrada (medido no Chrome em 01/12/2026: Juntar 4,6x, Comprimir CMYK 8,4x).
 * 500 MB de entrada passam de 2 GB no pico: cabe num computador de 8 GB, e não mais que isso.
 */
export const LIMITES: Limites = {
	porArquivo: 200 * 1024 * 1024,
	total: 500 * 1024 * 1024,
	arquivos: 100,
	paginasParaJpg: 300
};

/**
 * No celular a aba é fechada sem aviso entre 500 MB e 1 GB (iPhone e Android de 3 ou 4 GB). Com o
 * multiplicador acima, 100 MB de entrada ficam perto de 500 MB no pior caso. Não foi medido num
 * iPhone de verdade: se a aba fechar com um lote dentro destes limites, é aqui que se baixa.
 */
export const LIMITES_CELULAR: Limites = {
	porArquivo: 80 * 1024 * 1024,
	total: 100 * 1024 * 1024,
	arquivos: 100,
	paginasParaJpg: 100
};

type Navegador = { userAgent?: string; maxTouchPoints?: number; userAgentData?: { mobile?: boolean } };

/**
 * Celular ou tablet, pelo navegador. Tela pequena não serve de critério (janela estreita no
 * computador tem a memória do computador). O iPad recente se apresenta como Mac: o que entrega é a
 * tela de toque.
 */
export function ehCelular(nav: Navegador | undefined = (globalThis as { navigator?: Navegador }).navigator): boolean {
	if (!nav) return false;
	if (nav.userAgentData?.mobile) return true;
	const ua = nav.userAgent ?? '';
	if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
	return /Macintosh/.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
}

/** Os limites que valem neste aparelho. */
export function limites(nav?: Navegador): Limites {
	return ehCelular(nav) ? LIMITES_CELULAR : LIMITES;
}

/**
 * Devolve a vez ao navegador, para a barra de progresso andar e a tela responder entre um pedaço
 * do trabalho e outro. Não usa setTimeout quando há alternativa: com a aba em segundo plano (a
 * pessoa foi ver o WhatsApp), o Chrome segura cada setTimeout por 1 s ou mais, e 30 arquivos
 * levariam meio minuto à toa (medido: Juntar de 20 PDFs, 0,5 s na frente e 26 s em segundo plano).
 * scheduler.yield no Chrome e no Firefox; MessageChannel no Safari, que não tem o yield.
 */
export function cederAVez(): Promise<void> {
	const agendador = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
	if (typeof agendador?.yield === 'function') return agendador.yield();
	if (typeof MessageChannel === 'function') {
		return new Promise((ok) => {
			const canal = new MessageChannel();
			canal.port1.onmessage = () => {
				canal.port1.close();
				ok();
			};
			canal.port2.postMessage(null);
		});
	}
	return new Promise((ok) => setTimeout(ok, 0));
}

function texto(bytes: Uint8Array, ini: number, fim: number): string {
	let s = '';
	for (let i = ini; i < Math.min(fim, bytes.length); i++) s += String.fromCharCode(bytes[i]);
	return s;
}

/** Tipo real do arquivo, pelos primeiros bytes. */
export function detectarTipo(bytes: Uint8Array): TipoArquivo {
	if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
	if (texto(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
	if (texto(bytes, 0, 4) === 'RIFF' && texto(bytes, 8, 12) === 'WEBP') return 'webp';
	if (texto(bytes, 0, 4) === 'GIF8') return 'gif';
	if (texto(bytes, 4, 8) === 'ftyp') {
		const marca = texto(bytes, 8, 12);
		if (['heic', 'heix', 'hevc', 'heim', 'heis', 'hevx', 'mif1', 'msf1', 'avif'].includes(marca)) return 'heic';
	}
	// A especificação do PDF aceita lixo antes do cabeçalho; os leitores procuram nos primeiros
	// 1024 bytes, então aqui também.
	if (texto(bytes, 0, 1024).includes('%PDF-')) return 'pdf';
	return 'outro';
}

const NOME_DO_TIPO: Record<TipoArquivo, string> = {
	pdf: 'PDF',
	jpg: 'JPG',
	png: 'PNG',
	heic: 'HEIC',
	webp: 'WEBP',
	gif: 'GIF',
	outro: 'desconhecido'
};

/**
 * Confere se o arquivo pode entrar nesta ferramenta. Devolve a mensagem do problema, pronta
 * para a tela, ou null se estiver tudo certo.
 */
export function problemaDoArquivo(
	nome: string,
	tamanho: number,
	tipo: TipoArquivo,
	aceitos: readonly TipoArquivo[],
	lim: Limites = limites()
): string | null {
	if (tamanho === 0) return `"${nome}" está vazio.`;
	if (tamanho > lim.porArquivo) {
		const celular = lim.porArquivo < LIMITES.porArquivo;
		// No celular o teto é menor: vale dizer que no computador o arquivo entra.
		const noComputador = celular && tamanho <= LIMITES.porArquivo ? ' No computador ele entra.' : '';
		return `"${nome}" tem ${formatarBytes(tamanho)}. O máximo por arquivo${celular ? ' no celular' : ''} é ${formatarBytes(lim.porArquivo)}.${noComputador}`;
	}
	if (aceitos.includes(tipo)) return null;
	const quer = aceitos.map((t) => NOME_DO_TIPO[t]).join(' ou ');
	if (tipo === 'heic' && aceitos.includes('jpg')) {
		return `"${nome}" é foto HEIC (padrão do iPhone). Abra a foto e compartilhe como JPG, ou ajuste o iPhone em Ajustes > Câmera > Formatos > Mais Compatível.`;
	}
	if (tipo === 'outro') return `"${nome}" não é um arquivo ${quer}.`;
	return `"${nome}" é ${NOME_DO_TIPO[tipo]}. Aqui entra só ${quer}.`;
}

// ---- Medidas da imagem, sem abrir a imagem --------------------------------------------------

/**
 * Teto de pixels de um PNG. O PNG precisa ser aberto pixel a pixel na memória (~10 bytes por
 * pixel no pico, entre ler e regravar); 50 megapixels já pedem ~500 MB à aba. JPEG não tem
 * teto no motor: entra sem ser aberto.
 */
export const MAX_PIXELS_PNG = 50_000_000;

/**
 * Acima disto a lista não faz prévia da imagem: para reduzir, o navegador abre a imagem inteira
 * (4 bytes por pixel), e uma lona de 100 megapixels pediria 400 MB só para a miniatura. Também
 * pega o PNG de poucos KB que declara 20.000 × 20.000 (bomba de descompressão).
 */
export const MAX_PIXELS_PREVIA = 50_000_000;

/** A mensagem do PNG grande demais (a mesma na lista e no motor), ou null se ele cabe. */
export function problemaDoPngGrande(nome: string, largura: number, altura: number): string | null {
	if (largura * altura <= MAX_PIXELS_PNG) return null;
	return `"${nome}" é grande demais: ${largura} x ${altura} pixels. Para PNG, o máximo é ${MAX_PIXELS_PNG / 1_000_000} megapixels. Diminua a imagem ou salve como JPG.`;
}

/**
 * Largura e altura de um PNG ou JPEG, lidas do cabeçalho, sem abrir a imagem. No PNG estão nos
 * primeiros 24 bytes; no JPEG, no marcador SOF, que vem depois do EXIF (até uns 64 KB). Devolve
 * null se não achar (pedaço curto demais, arquivo estranho).
 */
export function medidasDaImagem(b: Uint8Array): { largura: number; altura: number } | null {
	if (b.length >= 24 && texto(b, 0, 8) === '\x89PNG\r\n\x1a\n' && texto(b, 12, 16) === 'IHDR') {
		const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
		return { largura: v.getUint32(16), altura: v.getUint32(20) };
	}
	if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
	let i = 2;
	while (i + 4 <= b.length) {
		if (b[i] !== 0xff) return null;
		const m = b[i + 1];
		if (m === 0xff) {
			i++; // byte de preenchimento
			continue;
		}
		if (m === 0x01 || (m >= 0xd0 && m <= 0xd8)) {
			i += 2;
			continue;
		}
		if (m === 0xd9 || m === 0xda) return null;
		// SOF0 a SOF15, menos DHT (C4), JPG (C8) e DAC (CC), que dividem a faixa.
		if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
			if (i + 9 > b.length) return null;
			return { altura: (b[i + 5] << 8) | b[i + 6], largura: (b[i + 7] << 8) | b[i + 8] };
		}
		i += 2 + ((b[i + 2] << 8) | b[i + 3]);
	}
	return null;
}

/** Nomes que o Windows recusa como arquivo, com qualquer extensão ("CON.pdf"). */
const RESERVADOS_DO_WINDOWS = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** Corta em `max` letras como a pessoa vê (emoji com cor de pele, "e" + acento solto contam 1). */
function cortarLetras(s: string, max: number): string {
	const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
	if (!Segmenter) return Array.from(s).slice(0, max).join('');
	const partes: string[] = [];
	for (const { segment } of new Segmenter('pt-BR', { granularity: 'grapheme' }).segment(s)) {
		if (partes.length === max) break;
		partes.push(segment);
	}
	return partes.join('');
}

/** Nome sem extensão e sem caractere que algum sistema recuse em nome de arquivo. */
export function nomeBase(nome: string): string {
	// NFC: o Mac entrega "ç" como "c" + cedilha solta; no Windows e dentro do ZIP isso aparece
	// quebrado e conta como duas letras no corte.
	const semCaminho = (nome.split(/[/\\]/).pop() ?? nome).normalize('NFC');
	const semExtensao = semCaminho.replace(/\.[A-Za-z0-9]{1,5}$/, '');
	const limpo = semExtensao
		// Também os invisíveis que invertem a direção do texto (U+202E e parentes): com eles, um
		// nome terminado em "fdp.exe" invertido aparece no Explorer como se fosse "exe.pdf". O
		// U+200D fica: é ele que junta o emoji composto.
		.replace(/[\u0000-\u001f\u007f<>:"/\\|?*‎‏‪-‮⁦-⁩]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^\.+/, '');
	// Corta em 80 sem quebrar emoji/acentos compostos no meio. Ponto ou espaço no fim o Windows
	// apaga sozinho, e o nome final sairia diferente do que a tela mostrou.
	const cortado = cortarLetras(limpo, 80).replace(/[.\s]+$/, '').trim();
	if (!cortado) return 'arquivo';
	return RESERVADOS_DO_WINDOWS.test(cortado) ? `${cortado}-arquivo` : cortado;
}

/** Nome do arquivo final: base, sufixo opcional e extensão. */
export function nomeDeSaida(base: string, sufixo: string, extensao: string): string {
	return `${nomeBase(base)}${sufixo ? `-${sufixo}` : ''}.${extensao}`;
}

/** Nomes iguais dentro de um ZIP se sobrescrevem: o segundo vira "nome (2).jpg". */
export function nomesSemRepetir(nomes: string[]): string[] {
	const usados = new Set<string>();
	return nomes.map((nome) => {
		let candidato = nome;
		const m = nome.match(/^(.*?)(\.[^.]+)?$/);
		const raiz = m?.[1] ?? nome;
		const ext = m?.[2] ?? '';
		for (let i = 2; usados.has(candidato.toLowerCase()); i++) candidato = `${raiz} (${i})${ext}`;
		usados.add(candidato.toLowerCase());
		return candidato;
	});
}
