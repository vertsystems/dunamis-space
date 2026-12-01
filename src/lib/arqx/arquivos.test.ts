import { describe, expect, it } from 'vitest';
import {
	cederAVez,
	detectarTipo,
	ehCelular,
	formatarBytes,
	limites,
	LIMITES,
	LIMITES_CELULAR,
	medidasDaImagem,
	nomeBase,
	nomeDeSaida,
	nomesSemRepetir,
	problemaDoArquivo,
	problemaDoPngGrande
} from './arquivos';

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const bytes = (...partes: (number | string | number[])[]) =>
	new Uint8Array(partes.flatMap((p) => (typeof p === 'string' ? ascii(p) : Array.isArray(p) ? p : [p])));

describe('ARQx — detectarTipo (pelos primeiros bytes)', () => {
	it('reconhece JPG (foto de câmera e de celular)', () => {
		expect(detectarTipo(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 'JFIF'))).toBe('jpg');
		expect(detectarTipo(bytes(0xff, 0xd8, 0xff, 0xe1, 0, 0x10, 'Exif'))).toBe('jpg');
	});

	it('reconhece PNG pela assinatura completa', () => {
		expect(detectarTipo(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 'IHDR'))).toBe('png');
		// Só o começo não basta.
		expect(detectarTipo(bytes(0x89, 'PNG'))).toBe('outro');
	});

	it('reconhece WEBP e GIF', () => {
		expect(detectarTipo(bytes('RIFF', 0x24, 0, 0, 0, 'WEBPVP8 '))).toBe('webp');
		expect(detectarTipo(bytes('RIFF', 0x24, 0, 0, 0, 'WAVEfmt '))).toBe('outro'); // RIFF de áudio
		expect(detectarTipo(bytes('GIF89a', 1, 0))).toBe('gif');
		expect(detectarTipo(bytes('GIF87a'))).toBe('gif');
	});

	it('reconhece a foto do iPhone (HEIC/HEIF) pelas marcas do ftyp', () => {
		expect(detectarTipo(bytes(0, 0, 0, 0x18, 'ftypheic', 0, 0, 0, 0))).toBe('heic');
		expect(detectarTipo(bytes(0, 0, 0, 0x18, 'ftypmif1'))).toBe('heic');
		expect(detectarTipo(bytes(0, 0, 0, 0x1c, 'ftypavif'))).toBe('heic');
		// Vídeo também começa com ftyp, mas é outra marca.
		expect(detectarTipo(bytes(0, 0, 0, 0x18, 'ftypmp42'))).toBe('outro');
		expect(detectarTipo(bytes(0, 0, 0, 0x14, 'ftypqt  '))).toBe('outro');
	});

	it('reconhece PDF no começo e com lixo antes do cabeçalho (até 1024 bytes)', () => {
		expect(detectarTipo(bytes('%PDF-1.7\n%âãÏÓ'))).toBe('pdf');
		expect(detectarTipo(bytes(new Array(500).fill(0x20), '%PDF-1.4'))).toBe('pdf');
		// Depois dos 1024 primeiros, nenhum leitor de PDF procura.
		expect(detectarTipo(bytes(new Array(1030).fill(0x20), '%PDF-1.4'))).toBe('outro');
	});

	it('PDF com extensão de imagem, ou imagem com extensão de PDF, vale o conteúdo', () => {
		// O nome não entra: é o mesmo detectarTipo para "foto.pdf" e "foto.jpg".
		expect(detectarTipo(bytes(0xff, 0xd8, 0xff, 0xdb))).toBe('jpg');
		expect(detectarTipo(bytes('%PDF-2.0'))).toBe('pdf');
	});

	it('o resto é "outro": vazio, texto, Word (zip), curto demais', () => {
		expect(detectarTipo(new Uint8Array())).toBe('outro');
		expect(detectarTipo(bytes('Olá, isto é um texto'))).toBe('outro');
		expect(detectarTipo(bytes('PK', 3, 4, 0x14, 0))).toBe('outro');
		expect(detectarTipo(bytes(0xff, 0xd8))).toBe('outro');
		expect(detectarTipo(bytes('%PD'))).toBe('outro');
	});
});

describe('ARQx — problemaDoArquivo', () => {
	const soPdf = ['pdf'] as const;
	const imagens = ['jpg', 'png'] as const;

	it('arquivo certo não tem problema', () => {
		expect(problemaDoArquivo('tabloide.pdf', 2_000_000, 'pdf', soPdf)).toBeNull();
		expect(problemaDoArquivo('foto.png', 900_000, 'png', imagens)).toBeNull();
		expect(problemaDoArquivo('no limite.pdf', LIMITES.porArquivo, 'pdf', soPdf)).toBeNull();
	});

	it('vazio', () => {
		expect(problemaDoArquivo('nada.pdf', 0, 'outro', soPdf)).toBe('"nada.pdf" está vazio.');
	});

	it('grande demais, com o tamanho do arquivo e o máximo', () => {
		const msg = problemaDoArquivo('enorme.pdf', LIMITES.porArquivo + 1, 'pdf', soPdf, LIMITES);
		expect(msg).toBe('"enorme.pdf" tem 200 MB. O máximo por arquivo é 200 MB.');
	});

	it('no celular o teto é menor, e a mensagem diz que no computador entra', () => {
		const tamanho = 120 * 1024 * 1024;
		expect(problemaDoArquivo('catalogo.pdf', tamanho, 'pdf', soPdf, LIMITES_CELULAR)).toBe(
			'"catalogo.pdf" tem 120 MB. O máximo por arquivo no celular é 80 MB. No computador ele entra.'
		);
		expect(problemaDoArquivo('catalogo.pdf', tamanho, 'pdf', soPdf, LIMITES)).toBeNull();
		expect(problemaDoArquivo('banner.pdf', 300 * 1024 * 1024, 'pdf', soPdf, LIMITES_CELULAR)).toBe(
			'"banner.pdf" tem 300 MB. O máximo por arquivo no celular é 80 MB.'
		);
	});

	it('tipo errado diz o que é e o que entra', () => {
		expect(problemaDoArquivo('foto.jpg', 10, 'jpg', soPdf)).toBe('"foto.jpg" é JPG. Aqui entra só PDF.');
		expect(problemaDoArquivo('doc.pdf', 10, 'pdf', imagens)).toBe('"doc.pdf" é PDF. Aqui entra só JPG ou PNG.');
		expect(problemaDoArquivo('anim.gif', 10, 'gif', imagens)).toBe('"anim.gif" é GIF. Aqui entra só JPG ou PNG.');
	});

	it('desconhecido', () => {
		expect(problemaDoArquivo('planilha.xlsx', 10, 'outro', soPdf)).toBe('"planilha.xlsx" não é um arquivo PDF.');
		expect(problemaDoArquivo('x.docx', 10, 'outro', imagens)).toBe('"x.docx" não é um arquivo JPG ou PNG.');
	});

	it('HEIC na ferramenta de imagens ensina a sair dele', () => {
		const msg = problemaDoArquivo('IMG_0001.HEIC', 10, 'heic', imagens);
		expect(msg).toContain('padrão do iPhone');
		expect(msg).toContain('Mais Compatível');
		// Na ferramenta de PDF o recado é o comum.
		expect(problemaDoArquivo('IMG_0001.HEIC', 10, 'heic', soPdf)).toBe('"IMG_0001.HEIC" é HEIC. Aqui entra só PDF.');
	});

	it('vazio vem antes do tipo (arquivo de 0 bytes é sempre "outro")', () => {
		expect(problemaDoArquivo('a.jpg', 0, 'outro', imagens)).toBe('"a.jpg" está vazio.');
	});
});

describe('ARQx — medidasDaImagem (sem abrir a imagem)', () => {
	it('PNG: largura e altura do IHDR', () => {
		const png = bytes('\x89PNG\r\n\x1a\n', [0, 0, 0, 13], 'IHDR', [0, 0, 0x45, 0x35], [0, 0, 0x17, 0x12], [8, 6, 0, 0, 0]);
		expect(medidasDaImagem(png)).toEqual({ largura: 17717, altura: 5906 });
	});

	it('JPEG: pula o EXIF e acha o SOF (progressivo também)', () => {
		const exif = [0xff, 0xe1, 0, 8, 0x45, 0x78, 0x69, 0x66, 0, 0];
		const sof = (m: number) => [0xff, m, 0, 17, 8, 0x0b, 0xb8, 0x0f, 0xa0, 3];
		expect(medidasDaImagem(bytes([0xff, 0xd8], exif, sof(0xc0)))).toEqual({ largura: 4000, altura: 3000 });
		expect(medidasDaImagem(bytes([0xff, 0xd8], exif, sof(0xc2)))).toEqual({ largura: 4000, altura: 3000 });
		// DHT (C4) fica no meio da faixa dos SOF e não é quadro.
		expect(medidasDaImagem(bytes([0xff, 0xd8], [0xff, 0xc4, 0, 3, 0], sof(0xc0)))).toEqual({ largura: 4000, altura: 3000 });
	});

	it('pedaço curto ou que não é imagem: null', () => {
		expect(medidasDaImagem(bytes([0xff, 0xd8], [0xff, 0xe1, 0x10, 0]))).toBeNull(); // SOF depois do pedaço lido
		expect(medidasDaImagem(bytes('%PDF-1.7'))).toBeNull();
		expect(medidasDaImagem(new Uint8Array())).toBeNull();
	});

	it('PNG grande demais tem mensagem pronta (a mesma do motor)', () => {
		expect(problemaDoPngGrande('lona.png', 10_000, 10_000)).toBe(
			'"lona.png" é grande demais: 10000 x 10000 pixels. Para PNG, o máximo é 50 megapixels. Diminua a imagem ou salve como JPG.'
		);
		expect(problemaDoPngGrande('ok.png', 5000, 5000)).toBeNull();
	});
});

describe('ARQx — nomeBase', () => {
	it('tira a extensão e o caminho', () => {
		expect(nomeBase('relatorio.pdf')).toBe('relatorio');
		expect(nomeBase('foto 01.JPEG')).toBe('foto 01');
		expect(nomeBase('C:\\Users\\ana\\Desktop\\tabloide.pdf')).toBe('tabloide');
		expect(nomeBase('/Users/bruno/Downloads/arte.png')).toBe('arte');
		expect(nomeBase('backup.tar.gz')).toBe('backup.tar');
	});

	it('mantém acentos, cedilha e emoji', () => {
		expect(nomeBase('Promoção de Março – Lojas Mari.pdf')).toBe('Promoção de Março – Lojas Mari');
		expect(nomeBase('Ofertas 🔥 da semana.pdf')).toBe('Ofertas 🔥 da semana');
	});

	it('junta o acento solto do Mac (NFD) na letra', () => {
		const nfd = 'Promoc\u0327a\u0303o.pdf';
		expect(nomeBase(nfd)).toBe('Promoção');
		expect(nomeBase(nfd)).toBe('Promoção'.normalize('NFC'));
	});

	it('troca o que o Windows ou o Mac recusam por espaço', () => {
		expect(nomeBase('a:b*c?d"e<f>g|h.pdf')).toBe('a b c d e f g h');
		expect(nomeBase('linha\nquebrada\ttab.pdf')).toBe('linha quebrada tab');
		expect(nomeBase('  muitos    espaços  .pdf')).toBe('muitos espaços');
	});

	it('tira os invisíveis que invertem a direção do texto (o nome não se disfarça de outro)', () => {
		expect(nomeBase('fatura‮fdp.exe.pdf')).toBe('fatura fdp.exe');
		expect(nomeBase('a‎b‏c‪d⁦e⁩.pdf')).toBe('a b c d e');
		// O "juntador" de emoji (U+200D) fica: sem ele a família vira quatro pessoas.
		expect(nomeBase('👨‍👩‍👧.pdf')).toBe('👨‍👩‍👧');
	});

	it('sem ponto no começo (arquivo oculto) nem no fim (o Windows apaga)', () => {
		expect(nomeBase('.oculto.pdf')).toBe('oculto');
		expect(nomeBase('...pdf')).toBe('arquivo');
		expect(nomeBase('versao final..pdf')).toBe('versao final');
		expect(nomeBase('tchau. .pdf')).toBe('tchau');
	});

	it('nome que sobra vazio vira "arquivo"', () => {
		expect(nomeBase('')).toBe('arquivo');
		expect(nomeBase('.pdf')).toBe('arquivo');
		expect(nomeBase('???.pdf')).toBe('arquivo');
		expect(nomeBase('pasta/')).toBe('arquivo');
	});

	it('nome reservado do Windows ganha sufixo', () => {
		expect(nomeBase('CON.pdf')).toBe('CON-arquivo');
		expect(nomeBase('nul.jpg')).toBe('nul-arquivo');
		expect(nomeBase('com1.png')).toBe('com1-arquivo');
		expect(nomeBase('Contrato.pdf')).toBe('Contrato');
	});

	it('corta em 80 letras sem quebrar emoji no meio', () => {
		expect(Array.from(nomeBase(`${'a'.repeat(120)}.pdf`))).toHaveLength(80);
		const emojis = nomeBase(`${'😀'.repeat(100)}.pdf`);
		expect(Array.from(emojis)).toHaveLength(80);
		expect(emojis).toBe('😀'.repeat(80));
		// Emoji composto (família, pele) conta como uma letra e não é partido.
		const familia = '👨‍👩‍👧';
		const cortado = nomeBase(`${'x'.repeat(79)}${familia}${familia}.pdf`);
		expect(cortado).toBe(`${'x'.repeat(79)}${familia}`);
	});

	it('extensão comprida demais não é extensão', () => {
		expect(nomeBase('arquivo.extensaolonga')).toBe('arquivo.extensaolonga');
	});
});

describe('ARQx — nomeDeSaida', () => {
	it('base + sufixo + extensão', () => {
		expect(nomeDeSaida('Tabloide Dezembro.pdf', 'comprimido', 'pdf')).toBe('Tabloide Dezembro-comprimido.pdf');
		expect(nomeDeSaida('fotos.pdf', 'pagina-1', 'jpg')).toBe('fotos-pagina-1.jpg');
	});

	it('sem sufixo, sem hífen sobrando', () => {
		expect(nomeDeSaida('juntado.pdf', '', 'pdf')).toBe('juntado.pdf');
	});

	it('limpa a base também', () => {
		expect(nomeDeSaida('C:\\a\\x:y.pdf', 'jpg', 'zip')).toBe('x y-jpg.zip');
		expect(nomeDeSaida('', '', 'pdf')).toBe('arquivo.pdf');
	});
});

describe('ARQx — nomesSemRepetir (dentro do ZIP)', () => {
	it('nomes diferentes ficam como estão', () => {
		expect(nomesSemRepetir(['a.jpg', 'b.jpg'])).toEqual(['a.jpg', 'b.jpg']);
	});

	it('o repetido ganha (2), (3)…', () => {
		expect(nomesSemRepetir(['a.jpg', 'a.jpg', 'a.jpg'])).toEqual(['a.jpg', 'a (2).jpg', 'a (3).jpg']);
	});

	it('maiúscula e minúscula contam como o mesmo (Windows e Mac não distinguem)', () => {
		expect(nomesSemRepetir(['Foto.JPG', 'foto.jpg'])).toEqual(['Foto.JPG', 'foto (2).jpg']);
	});

	it('pula o número que já existe', () => {
		expect(nomesSemRepetir(['a.jpg', 'a (2).jpg', 'a.jpg'])).toEqual(['a.jpg', 'a (2).jpg', 'a (3).jpg']);
	});

	it('nome sem extensão e com vários pontos', () => {
		expect(nomesSemRepetir(['LEIAME', 'LEIAME'])).toEqual(['LEIAME', 'LEIAME (2)']);
		expect(nomesSemRepetir(['v1.2.pdf', 'v1.2.pdf'])).toEqual(['v1.2.pdf', 'v1.2 (2).pdf']);
	});

	it('não muda o tamanho nem a ordem da lista', () => {
		const nomes = Array.from({ length: 50 }, () => 'pagina.jpg');
		const r = nomesSemRepetir(nomes);
		expect(r).toHaveLength(50);
		expect(new Set(r.map((n) => n.toLowerCase())).size).toBe(50);
		expect(r[0]).toBe('pagina.jpg');
		expect(r[49]).toBe('pagina (50).jpg');
	});
});

describe('ARQx — formatarBytes e LIMITES', () => {
	it('formata como o resto do dspace, sem o ",0" de número redondo', () => {
		expect(formatarBytes(512)).toBe('512 B');
		expect(formatarBytes(2048)).toBe('2 KB');
		expect(formatarBytes(1.5 * 1024 * 1024)).toBe('1,5 MB');
		expect(formatarBytes(200 * 1024 * 1024)).toBe('200 MB');
		expect(formatarBytes(10.04 * 1024 * 1024)).toBe('10 MB');
		expect(formatarBytes(10.4 * 1024 * 1024)).toBe('10,4 MB');
		expect(formatarBytes(100.5 * 1024 * 1024)).toBe('100,5 MB');
	});

	it('celular pelo navegador: Android, iPhone e o iPad que se diz Mac', () => {
		const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
		const android = 'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
		const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15';
		const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';
		expect(ehCelular({ userAgent: iphone })).toBe(true);
		expect(ehCelular({ userAgent: android })).toBe(true);
		expect(ehCelular({ userAgent: mac, maxTouchPoints: 5 })).toBe(true); // iPad
		expect(ehCelular({ userAgent: mac, maxTouchPoints: 0 })).toBe(false);
		expect(ehCelular({ userAgent: windows })).toBe(false);
		expect(ehCelular({ userAgent: windows, userAgentData: { mobile: true } })).toBe(true);
		expect(ehCelular(undefined)).toBe(false);
		expect(limites({ userAgent: iphone })).toBe(LIMITES_CELULAR);
		expect(limites({ userAgent: windows })).toBe(LIMITES);
	});

	it('cederAVez devolve a vez e segue, mesmo sem scheduler.yield', async () => {
		let andou = false;
		const espera = cederAVez().then(() => (andou = true));
		expect(andou).toBe(false);
		await espera;
		expect(andou).toBe(true);
	});

	it('os limites conversam entre si', () => {
		for (const l of [LIMITES, LIMITES_CELULAR]) {
			expect(l.total).toBeGreaterThanOrEqual(l.porArquivo);
			expect(l.arquivos).toBeGreaterThan(1);
			expect(l.paginasParaJpg).toBeGreaterThan(0);
		}
		// O do celular nunca passa do do computador.
		expect(LIMITES_CELULAR.porArquivo).toBeLessThan(LIMITES.porArquivo);
		expect(LIMITES_CELULAR.total).toBeLessThan(LIMITES.total);
	});
});
