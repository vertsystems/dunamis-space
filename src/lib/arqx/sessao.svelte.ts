// ARQx — o estado de uma tela (uma ferramenta): os arquivos escolhidos, o andamento do
// trabalho e o resultado. Cada tela cria a sua sessão e chama destruir() ao sair dela.
//
// Tudo mora na memória da aba, de propósito: nada vai para localStorage, IndexedDB, servidor ou
// banco. "Apagar", aqui, é soltar as referências (File, bytes, Blob), revogar todo objectURL
// criado e esvaziar a lista: o navegador devolve a memória sozinho logo depois.
//
// Uso numa tela:
//   const s = new SessaoArqx('juntar');
//   onDestroy(() => s.destruir());
//   s.adicionar(files)                              ← do <Dropzone onarquivos>
//   s.processar((entradas, onProgresso) => juntarPdfs(entradas, { onProgresso }))
//   s.baixar() · s.voltar() · s.finalizar() · s.cancelar()

import {
	detectarTipo,
	formatarBytes,
	LIMITES,
	limites,
	MAX_PIXELS_PREVIA,
	medidasDaImagem,
	problemaDoArquivo,
	problemaDoPngGrande,
	type TipoArquivo
} from './arquivos';
import { ferramenta as dadosDaFerramenta } from './ferramentas';
import { encerrarPdfjs, liberarCanvas, miniaturaDoPdf } from './pdfjs';
import { blobDaSaida, type ArquivoEntrada, type ArquivoSaida, type FerramentaId, type Progresso, type TipoDeSaida } from './tipos';

export type StatusSessao = 'escolhendo' | 'processando' | 'pronto' | 'erro';

/**
 * Um arquivo na lista da tela. O File em si não fica aqui, e sim num Map fora do estado reativo
 * (SessaoArqx.#arquivos): um $derived que perde o leitor (a tela vazia depois do Finalizado não lê
 * a lista) guarda o último valor, e com ele os File, até alguém ler de novo. Provado com o runtime
 * do Svelte 5.56 em 01/12/2026. Assim, Finalizado solta o arquivo de verdade.
 */
export type ItemArqx = {
	id: string;
	nome: string;
	tamanho: number;
	/** Tipo real, pelos primeiros bytes (não pela extensão). */
	tipo: TipoArquivo;
	/** objectURL da prévia (primeira página do PDF ou a própria imagem reduzida). */
	miniatura: string | null;
	/** Páginas do PDF, quando a prévia já foi gerada. null em imagem. */
	paginas: number | null;
	/** Mensagem pronta para a tela quando o arquivo não pode entrar (em vermelho na lista). */
	problema: string | null;
	/** A prévia ainda está na fila ou sendo gerada. */
	carregando: boolean;
};

/** O que só o Comprimir devolve (ver ResultadoCompressao em tipos.ts). */
export type ExtrasCompressao = {
	original: number;
	final: number;
	semGanho: boolean;
	textoPreservado: boolean;
};

/** O arquivo final, pronto para baixar. */
export type ResultadoArqx = {
	blob: Blob;
	nome: string;
	tamanho: number;
	tipo: TipoDeSaida;
	/** objectURL do blob. Revogado em voltar(), finalizar() e destruir(). */
	url: string;
	/** A pessoa já clicou em Baixar pelo menos uma vez. */
	baixado: boolean;
	compressao: ExtrasCompressao | null;
	/**
	 * Recado do motor sobre o arquivo pronto, quando ele manda um (campo `aviso` da saída). Hoje
	 * só o Comprimir: o PDF tinha assinatura digital, que não vale na cópia comprimida.
	 */
	aviso: string | null;
};

export type AndamentoArqx = { feito: number; total: number; etapa: string };

/**
 * Quantos arquivos cada ferramenta aceita de uma vez. Juntar um PDF só não faz sentido. O
 * Comprimir aceita vários: a tela passa um por um pelo motor e entrega um ZIP
 * (components/arqx/telas/comprimirVarios.ts).
 */
export const QUANTIDADE: Record<FerramentaId, { min: number; max: number }> = {
	juntar: { min: 2, max: LIMITES.arquivos },
	comprimir: { min: 1, max: LIMITES.arquivos },
	'pdf-para-jpg': { min: 1, max: LIMITES.arquivos },
	'jpg-para-pdf': { min: 1, max: LIMITES.arquivos }
};

/** O detectarTipo olha no máximo os primeiros 1024 bytes (o PDF pode ter lixo antes do %PDF-). */
const BYTES_DO_CABECALHO = 1024;
/** No JPEG, as medidas vêm depois do EXIF (que pode ter a miniatura da câmera dentro). */
const BYTES_ATE_AS_MEDIDAS = 256 * 1024;
/** Largura das prévias. O cartão da lista tem uns 180 px; o dobro fica nítido em tela retina. */
const LARGURA_MINIATURA = 320;
/**
 * Acima disto o PDF fica sem prévia: para desenhar a primeira página o pdf.js precisa do arquivo
 * inteiro na memória, e no celular isso, só para a miniatura, pode derrubar a aba.
 */
const MAX_PARA_MINIATURA = 100 * 1024 * 1024;

export const MENSAGEM_GENERICA = 'Algo deu errado e o trabalho não terminou. Tente de novo; se repetir, recarregue a página.';
export const MENSAGEM_MEMORIA =
	'Faltou memória no navegador para este trabalho. Tente com menos arquivos de uma vez ou feche outras abas.';
export const MENSAGEM_LEITURA =
	'Não consegui ler um dos arquivos. Ele pode ter sido movido ou apagado depois de escolhido. Tire e escolha de novo.';

/** Lançado pelo onProgresso depois do Cancelar: interrompe o motor na próxima página. */
class Cancelado extends Error {
	constructor() {
		super('Cancelado');
		this.name = 'CanceladoArqx';
	}
}

const ehErroArqx = (e: unknown): e is Error & { arquivo?: string } =>
	!!e && typeof e === 'object' && (e as Error).name === 'ErroArqx';

/**
 * A mensagem que vai para a tela. Erro do ARQx já vem escrito para a pessoa; o resto é bug ou
 * limite do navegador: vai para o console (para quem for investigar) e vira frase em português.
 */
export function mensagemDoErro(e: unknown): string {
	if (ehErroArqx(e)) return e.message;
	console.error('[ARQx]', e);
	const nome = (e as Error | undefined)?.name ?? '';
	const texto = String((e as Error | undefined)?.message ?? '');
	if (nome === 'NotReadableError' || nome === 'NotFoundError') return MENSAGEM_LEITURA;
	// "Array buffer allocation failed", "Invalid array length", "out of memory"…
	if (e instanceof RangeError || /memory|alloc/i.test(texto)) return MENSAGEM_MEMORIA;
	return MENSAGEM_GENERICA;
}

/**
 * Quanto o Comprimir economizou, para o selo da tela. Arredonda para baixo do 100% (um PDF
 * nunca some inteiro) e não promete o que não houve: sem ganho é "mesmo tamanho".
 */
export function economia(c: Pick<ExtrasCompressao, 'original' | 'final' | 'semGanho'>): {
	porcentagem: number;
	rotulo: string;
} {
	if (c.semGanho || c.original <= 0 || c.final >= c.original) return { porcentagem: 0, rotulo: 'Mesmo tamanho' };
	const p = (1 - c.final / c.original) * 100;
	if (p < 1) return { porcentagem: 0, rotulo: 'Menos de 1% menor' };
	const porcentagem = Math.min(99, Math.round(p));
	return { porcentagem, rotulo: `${porcentagem}% menor` };
}

/** "a.pdf", "a.pdf e b.pdf", "a.pdf, b.pdf, c.pdf e mais 4". */
export function listarNomes(nomes: string[], ate = 3): string {
	const q = nomes.map((n) => `"${n}"`);
	if (q.length <= ate) return q.length > 1 ? `${q.slice(0, -1).join(', ')} e ${q[q.length - 1]}` : (q[0] ?? '');
	return `${q.slice(0, ate).join(', ')} e mais ${q.length - ate}`;
}

let seq = 0;
const novoId = () => `arqx-${Date.now().toString(36)}-${++seq}`;

export class SessaoArqx {
	readonly ferramenta: FerramentaId;

	itens = $state<ItemArqx[]>([]);
	status = $state<StatusSessao>('escolhendo');
	progresso = $state<AndamentoArqx>({ feito: 0, total: 0, etapa: '' });
	resultado = $state<ResultadoArqx | null>(null);
	/** Por que o último processamento falhou (status 'erro'). */
	erro = $state<string | null>(null);
	/** Recado da última escolha de arquivos (o que ficou de fora e por quê). */
	aviso = $state<string | null>(null);

	validos = $derived(this.itens.filter((i) => !i.problema));
	comProblema = $derived(this.itens.length - this.validos.length);
	tamanhoTotal = $derived(this.validos.reduce((s, i) => s + i.tamanho, 0));
	/** Soma das páginas dos PDFs que já têm prévia. */
	paginasTotal = $derived(this.validos.reduce((s, i) => s + (i.paginas ?? 0), 0));
	/** Todos os PDFs válidos já têm o número de páginas. */
	paginasConhecidas = $derived(this.validos.every((i) => i.tipo !== 'pdf' || i.paginas !== null));
	gerandoMiniaturas = $derived(this.itens.some((i) => i.carregando));
	porcentagem = $derived(
		this.progresso.total > 0 ? Math.min(100, Math.round((this.progresso.feito / this.progresso.total) * 100)) : 0
	);

	/** Por que o botão de ação ainda não pode ser usado (null quando pode). */
	motivoBloqueio = $derived.by((): string | null => {
		const { min } = QUANTIDADE[this.ferramenta];
		if (!this.itens.length) return 'Escolha os arquivos para começar.';
		if (this.comProblema === 1) return 'Tire o arquivo marcado em vermelho para continuar.';
		if (this.comProblema > 1) return `Tire os ${this.comProblema} arquivos marcados em vermelho para continuar.`;
		if (this.validos.length < min) {
			return this.ferramenta === 'juntar' ? 'Para juntar, escolha pelo menos 2 PDFs.' : `Escolha pelo menos ${min} arquivos.`;
		}
		const maxPaginas = limites().paginasParaJpg;
		if (this.ferramenta === 'pdf-para-jpg' && this.paginasTotal > maxPaginas) {
			return `Somando os PDFs são ${this.paginasTotal} páginas, e o máximo de uma vez é ${maxPaginas}. Tire alguns e faça em duas vezes.`;
		}
		return null;
	});

	podeProcessar = $derived((this.status === 'escolhendo' || this.status === 'erro') && this.motivoBloqueio === null);

	/** Cada processar() ganha um número; cancelar e finalizar mudam o número e o resultado velho é ignorado. */
	#rodada = 0;
	/** ids esperando prévia, na ordem em que entraram. */
	#fila: string[] = [];
	#filaRodando: Promise<void> | null = null;
	/** Todo objectURL vivo desta sessão, para revogar de uma vez no finalizar. */
	#urls = new Set<string>();
	/** O File de cada item, pelo id (fora do estado reativo: ver ItemArqx). */
	#arquivos = new Map<string, File>();
	#destruida = false;

	constructor(ferramenta: FerramentaId) {
		this.ferramenta = ferramenta;
	}

	/**
	 * Põe arquivos na lista. Confere o tipo real lendo só o começo de cada um (file.slice), o
	 * tamanho e os limites. O que não serve entra marcado com o problema; o que não cabe (passou
	 * da quantidade ou da soma) fica de fora e é contado no `aviso`, que também é devolvido.
	 * `ferramenta` é opcional: por padrão vale a desta sessão.
	 */
	async adicionar(
		arquivos: Iterable<File> | ArrayLike<File> | null | undefined,
		ferramenta: FerramentaId = this.ferramenta
	): Promise<string | null> {
		if (!arquivos || this.#destruida || this.status === 'processando') return null;
		const lista = Array.from(arquivos as ArrayLike<File>);
		if (!lista.length) return null;
		// Escolher arquivo novo com um resultado na tela: o resultado deixa de valer.
		if (this.status === 'pronto' || this.status === 'erro') this.voltar();

		const f = dadosDaFerramenta(ferramenta);
		const { max } = QUANTIDADE[ferramenta];
		const avisos: string[] = [];
		let candidatos = lista;
		if (max === 1 && lista.length > 1) {
			avisos.push(`O ${f.titulo} trabalha com um arquivo por vez. Fiquei com "${lista[0].name}".`);
			candidatos = lista.slice(0, 1);
		}

		const lidos = await Promise.all(
			candidatos.map(async (file) => {
				try {
					const cabecalho = new Uint8Array(await file.slice(0, BYTES_DO_CABECALHO).arrayBuffer());
					const tipo = detectarTipo(cabecalho);
					// PNG grande demais o motor recusaria: melhor marcar já, antes da prévia (que
					// abriria a imagem inteira) e antes do clique.
					const medidas = tipo === 'png' ? medidasDaImagem(cabecalho) : null;
					const grande = medidas ? problemaDoPngGrande(file.name, medidas.largura, medidas.altura) : null;
					return { file, tipo, falhaDeLeitura: null as string | null, grande };
				} catch {
					// Arquivo de pasta da nuvem que ainda não desceu, ou apagado depois de escolhido.
					return {
						file,
						tipo: 'outro' as TipoArquivo,
						falhaDeLeitura: `Não consegui ler "${file.name}". Se ele está numa pasta da nuvem (Drive, iCloud), baixe para o aparelho e tente de novo.`,
						grande: null
					};
				}
			})
		);
		// Enquanto lia, a pessoa pode ter saído da tela ou começado o processamento. (Pergunta por
		// método: o TypeScript acha que o status não muda durante o await e reclamaria da comparação.)
		if (this.#destruida || this.#processando()) return null;

		// Ferramenta de um arquivo só (max 1): o arquivo novo toma o lugar do anterior.
		if (max === 1 && lidos.length) this.#tirar(this.itens.map((i) => i.id));

		const lim = limites();
		let quantidade = this.itens.length;
		let soma = this.tamanhoTotal;
		const foraPorQuantidade: string[] = [];
		const foraPorSoma: string[] = [];
		for (const { file, tipo, falhaDeLeitura, grande } of lidos) {
			const problema = falhaDeLeitura ?? problemaDoArquivo(file.name, file.size, tipo, f.aceita, lim) ?? grande;
			if (quantidade >= max) {
				foraPorQuantidade.push(file.name);
				continue;
			}
			if (!problema && soma + file.size > lim.total) {
				foraPorSoma.push(file.name);
				continue;
			}
			quantidade++;
			if (!problema) soma += file.size;
			const id = novoId();
			this.#arquivos.set(id, file);
			this.itens.push({
				id,
				nome: file.name,
				tamanho: file.size,
				tipo,
				miniatura: null,
				paginas: null,
				problema,
				carregando: !problema
			});
			if (!problema) this.#fila.push(id);
		}

		if (foraPorQuantidade.length) {
			const n = foraPorQuantidade.length;
			avisos.push(
				`Cabem ${max} arquivos de uma vez. ${n === 1 ? 'Ficou de fora' : `Ficaram de fora ${n}`}: ${listarNomes(foraPorQuantidade)}.`
			);
		}
		if (foraPorSoma.length) {
			const n = foraPorSoma.length;
			const celular = lim.total < LIMITES.total ? ' no celular' : '';
			avisos.push(
				`Somando tudo, o máximo de uma vez${celular} é ${formatarBytes(lim.total)}. ${n === 1 ? 'Ficou de fora' : `Ficaram de fora ${n}`}: ${listarNomes(foraPorSoma)}.`
			);
		}
		this.aviso = avisos.length ? avisos.join(' ') : null;
		this.#mexeuNaLista();
		void this.#rodarFila();
		return this.aviso;
	}

	remover(id: string): void {
		if (this.status === 'processando') return;
		this.#tirar([id]);
		this.#mexeuNaLista();
	}

	/** Tira de uma vez todos os arquivos marcados em vermelho. */
	removerComProblema(): void {
		if (this.status === 'processando') return;
		this.#tirar(this.itens.filter((i) => i.problema).map((i) => i.id));
		this.#mexeuNaLista();
	}

	/** Leva o arquivo da posição `de` para a posição `para` (índices da lista). */
	mover(de: number, para: number): void {
		if (this.status === 'processando') return;
		const n = this.itens.length;
		if (de < 0 || de >= n) return;
		const alvo = Math.max(0, Math.min(n - 1, para));
		if (alvo === de) return;
		const [item] = this.itens.splice(de, 1);
		this.itens.splice(alvo, 0, item);
		this.#mexeuNaLista();
	}

	/** Ordem alfabética, com número em ordem de gente: "pag 2" antes de "pag 10". */
	ordenarPorNome(): void {
		if (this.status === 'processando') return;
		this.itens = [...this.itens].sort((a, b) =>
			a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' })
		);
		this.#mexeuNaLista();
	}

	/**
	 * Faz o trabalho. Os bytes só são lidos aqui (file.arrayBuffer), na ordem da lista, e soltos
	 * assim que o motor devolve. O resultado vira Blob com objectURL para o Baixar.
	 * Devolve true quando terminou com resultado.
	 */
	async processar<T extends ArquivoSaida>(
		fn: (entradas: ArquivoEntrada[], onProgresso: Progresso) => Promise<T>
	): Promise<boolean> {
		if (!this.podeProcessar || this.#destruida) return false;
		const rodada = ++this.#rodada;
		const escolhidos = this.validos.flatMap((i) => {
			const file = this.#arquivos.get(i.id);
			return file ? [{ nome: i.nome, file }] : [];
		});
		this.#descartarResultado();
		this.erro = null;
		this.aviso = null;
		this.status = 'processando';
		this.progresso = { feito: 0, total: escolhidos.length, etapa: 'Lendo os arquivos' };

		const onProgresso: Progresso = (feito, total, etapa) => {
			// O motor chama isto entre uma página e outra: depois do Cancelar, o erro para o motor
			// ali mesmo, e o finally dele fecha o que estiver aberto.
			if (rodada !== this.#rodada) throw new Cancelado();
			this.progresso = {
				feito: Math.max(0, Math.min(feito, total)),
				total: Math.max(0, total),
				etapa: etapa ?? this.progresso.etapa
			};
		};

		try {
			let entradas: ArquivoEntrada[] = [];
			for (const [i, e] of escolhidos.entries()) {
				entradas.push({ nome: e.nome, bytes: new Uint8Array(await e.file.arrayBuffer()) });
				onProgresso(i + 1, escolhidos.length, 'Lendo os arquivos');
			}
			// Sem total até o motor dar notícia: a barra anda em vai e vem, não parada em 100%.
			this.progresso = { feito: 0, total: 0, etapa: 'Começando' };
			const saida = await fn(entradas, onProgresso);
			entradas = [];
			if (rodada !== this.#rodada) return false;

			// O ZIP já vem como Blob (feito de pedaços); o resto vem em bytes.
			const blob = blobDaSaida(saida);
			this.resultado = {
				blob,
				nome: saida.nome,
				tamanho: blob.size,
				tipo: saida.tipo,
				url: this.#novaUrl(blob),
				baixado: false,
				compressao: extrasDeCompressao(saida),
				aviso: avisoDaSaida(saida)
			};
			this.status = 'pronto';
			return true;
		} catch (e) {
			if (rodada !== this.#rodada) return false; // cancelado ou finalizado no meio
			this.erro = mensagemDoErro(e);
			this.status = 'erro';
			return false;
		} finally {
			void this.#rodarFila();
		}
	}

	/**
	 * Para o trabalho em andamento e volta para a lista, com os arquivos como estavam. O motor
	 * para na próxima vez que avisar o andamento; se ele ainda devolver algo, é jogado fora.
	 */
	cancelar(): void {
		if (this.status !== 'processando') return;
		this.#rodada++;
		this.status = 'escolhendo';
		this.progresso = { feito: 0, total: 0, etapa: '' };
		void this.#rodarFila();
	}

	/** Baixa o resultado (âncora com download) e marca como baixado. */
	baixar(): void {
		const r = this.resultado;
		if (!r || typeof document === 'undefined') return;
		const a = document.createElement('a');
		a.href = r.url;
		a.download = r.nome;
		a.rel = 'noopener';
		a.style.display = 'none';
		document.body.appendChild(a);
		a.click();
		a.remove();
		r.baixado = true;
	}

	/** "Voltar e ajustar": descarta só o resultado (ou o erro) e volta para a lista. */
	voltar(): void {
		if (this.status === 'processando') return this.cancelar();
		this.#descartarResultado();
		this.erro = null;
		this.status = 'escolhendo';
		this.progresso = { feito: 0, total: 0, etapa: '' };
	}

	/** "Finalizado": apaga tudo desta tela (arquivos, prévias, resultado) e deixa pronta para outra. */
	finalizar(): void {
		this.#limparTudo();
	}

	/**
	 * Ao sair da tela (onDestroy). Igual ao finalizar, e a sessão não aceita mais nada. Também
	 * encerra o worker do pdf.js, que fica vivo entre um PDF e outro enquanto a tela está aberta.
	 */
	destruir(): void {
		this.#destruida = true;
		this.#limparTudo();
		encerrarPdfjs();
	}

	/** Resolve quando todas as prévias da fila ficaram prontas (útil em teste). */
	miniaturasProntas(): Promise<void> {
		return this.#filaRodando ?? Promise.resolve();
	}

	// ---- por dentro ----------------------------------------------------------------------

	#processando(): boolean {
		return this.status === 'processando';
	}

	#novaUrl(blob: Blob): string {
		const url = URL.createObjectURL(blob);
		this.#urls.add(url);
		return url;
	}

	#soltarUrl(url: string | null | undefined): void {
		if (!url) return;
		URL.revokeObjectURL(url);
		this.#urls.delete(url);
	}

	#tirar(ids: string[]): void {
		if (!ids.length) return;
		const sai = new Set(ids);
		for (const item of this.itens) if (sai.has(item.id)) this.#soltarUrl(item.miniatura);
		for (const id of sai) this.#arquivos.delete(id);
		this.itens = this.itens.filter((i) => !sai.has(i.id));
		this.#fila = this.#fila.filter((id) => !sai.has(id));
	}

	/** Mexer na lista invalida o erro e o resultado da rodada anterior. */
	#mexeuNaLista(): void {
		if (this.status === 'erro' || this.status === 'pronto') this.voltar();
	}

	#descartarResultado(): void {
		if (this.resultado) this.#soltarUrl(this.resultado.url);
		this.resultado = null;
	}

	#limparTudo(): void {
		this.#rodada++;
		this.#fila = [];
		for (const url of this.#urls) URL.revokeObjectURL(url);
		this.#urls.clear();
		this.#arquivos.clear();
		this.itens = [];
		this.resultado = null;
		this.erro = null;
		this.aviso = null;
		this.status = 'escolhendo';
		this.progresso = { feito: 0, total: 0, etapa: '' };
	}

	/** Uma prévia de cada vez: várias juntas disputariam memória e o pdf.js com o trabalho de verdade. */
	#rodarFila(): Promise<void> {
		this.#filaRodando ??= this.#gerarPrevias().finally(() => {
			this.#filaRodando = null;
		});
		return this.#filaRodando;
	}

	async #gerarPrevias(): Promise<void> {
		// Durante o processamento a fila espera: o processar() chama de novo quando acaba.
		while (this.#fila.length && this.status !== 'processando' && !this.#destruida) {
			const id = this.#fila.shift()!;
			const item = this.itens.find((i) => i.id === id);
			const file = this.#arquivos.get(id);
			if (!item || !file) continue;
			const previa = await gerarPrevia(file, item.tipo);
			// Na espera o item pode ter saído (remover, Finalizado): a URL nova ficaria órfã.
			const atual = this.itens.find((i) => i.id === id);
			if (!atual || this.#destruida) {
				if (previa.url) URL.revokeObjectURL(previa.url);
				continue;
			}
			if (previa.url) this.#urls.add(previa.url);
			atual.miniatura = previa.url;
			atual.paginas = previa.paginas;
			if (previa.problema) atual.problema = previa.problema;
			atual.carregando = false;
		}
		// Itens que ficaram esperando porque o processamento começou continuam "carregando"; os
		// que saíram da fila por outro motivo (destruir) não importam mais.
	}
}

function extrasDeCompressao(saida: ArquivoSaida): ExtrasCompressao | null {
	const s = saida as ArquivoSaida & Partial<ExtrasCompressao>;
	if (typeof s.original !== 'number' || typeof s.final !== 'number') return null;
	return {
		original: s.original,
		final: s.final,
		semGanho: !!s.semGanho,
		textoPreservado: s.textoPreservado !== false
	};
}

/** O `aviso` opcional que um motor pode mandar junto do arquivo (ResultadoComprimir.aviso). */
function avisoDaSaida(saida: ArquivoSaida): string | null {
	const aviso = (saida as ArquivoSaida & { aviso?: unknown }).aviso;
	return typeof aviso === 'string' && aviso.trim() ? aviso : null;
}

type Previa = { url: string | null; paginas: number | null; problema: string | null };

async function gerarPrevia(file: File, tipo: TipoArquivo): Promise<Previa> {
	if (tipo === 'pdf') {
		if (file.size > MAX_PARA_MINIATURA) return { url: null, paginas: null, problema: null };
		try {
			const bytes = new Uint8Array(await file.arrayBuffer());
			const { url, paginas } = await miniaturaDoPdf(bytes, LARGURA_MINIATURA, file.name);
			return { url, paginas, problema: null };
		} catch (e) {
			// PDF com senha ou estragado: o abrirPdf marca o arquivo, e nenhuma ferramenta daria
			// conta dele. Melhor avisar já na lista do que depois de esperar o processamento.
			if (ehErroArqx(e) && e.arquivo) return { url: null, paginas: null, problema: e.message };
			// Falha só de desenhar (navegador sem canvas, página esquisita): fica sem prévia.
			console.warn('[ARQx] prévia do PDF', e);
			return { url: null, paginas: null, problema: null };
		}
	}
	return { url: await previaDaImagem(file), paginas: null, problema: null };
}

/**
 * Prévia reduzida da foto. Mostrar o arquivo original em cada cartão faria o navegador
 * decodificar cada foto de celular inteira (uns 50 MB de memória por foto de 12 MP); com 30
 * fotos o celular fecha a aba. Aqui cada uma é decodificada uma vez, reduzida e solta.
 */
async function previaDaImagem(file: File): Promise<string | null> {
	if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return URL.createObjectURL(file);
	let bmp: ImageBitmap | null = null;
	let canvas: HTMLCanvasElement | null = null;
	try {
		// Antes de abrir, as medidas: para reduzir, o navegador abre a imagem inteira, e uma lona de
		// 100 megapixels (ou um PNG pequeno que declara 20.000 × 20.000) derrubaria a aba do
		// celular só pela miniatura. Sem medida legível, segue: o navegador decide.
		const medidas = medidasDaImagem(new Uint8Array(await file.slice(0, BYTES_ATE_AS_MEDIDAS).arrayBuffer()));
		if (medidas && medidas.largura * medidas.altura > MAX_PIXELS_PREVIA) return null;
		try {
			bmp = await createImageBitmap(file, { resizeWidth: LARGURA_MINIATURA, resizeQuality: 'medium' });
		} catch {
			bmp = await createImageBitmap(file); // navegador que não aceita as opções de reduzir
		}
		// Foto muito comprida (print de conversa) também é limitada na altura.
		const escala = Math.min(1, LARGURA_MINIATURA / bmp.width, (LARGURA_MINIATURA * 2) / bmp.height);
		canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(bmp.width * escala));
		canvas.height = Math.max(1, Math.round(bmp.height * escala));
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;
		// PNG transparente vira JPG: sem o branco por baixo, o fundo sairia preto.
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
		const c = canvas;
		const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.8));
		return blob ? URL.createObjectURL(blob) : null;
	} catch (e) {
		// O navegador não abriu a imagem. Não marca como problema: o motor do PDF coloca o JPG
		// sem precisar decodificar, então pode dar certo mesmo assim.
		console.warn('[ARQx] prévia da imagem', e);
		return null;
	} finally {
		bmp?.close();
		if (canvas) liberarCanvas(canvas);
	}
}
