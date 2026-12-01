// ARQx — Comprimir vários PDFs de uma vez. O motor (comprimir.ts) trabalha com um arquivo; aqui
// eles passam um por um, na ordem da lista, e no fim:
//  - um PDF só: sai o próprio PDF comprimido;
//  - mais de um: saem todos num ZIP, com os totais de antes e depois e o detalhe de cada um.
//
// Um por vez, e não todos juntos: cada compressão abre o PDF inteiro e as fotos dele na memória.
// Em paralelo, cinco catálogos de 30 MB derrubariam a aba do celular.
//
// O motor entra por parâmetro (a tela passa o comprimirPdf, importado sob demanda), o que também
// deixa testar sem pdf-lib nem navegador (comprimirVarios.test.ts).

import { ErroArqx, type ArquivoEntrada, type ArquivoSaida, type NivelCompressao, type Progresso, type ResultadoCompressao } from '$lib/arqx/tipos';
import { nomeDeSaida } from '$lib/arqx/arquivos';
// O ZIP é o mesmo do PDF para JPG: feito de pedaços (Blob), sem comprimir de novo, tamanho no
// cabeçalho e nomes sem repetir (ver o comentário de montarZip).
import { montarZip, paraOZip, type ImagemPronta } from '$lib/arqx/pdfParaJpg';

/** O comprimirPdf do motor, ou um de mentira no teste. */
export type Compressor = (
	arquivo: ArquivoEntrada,
	nivel: NivelCompressao,
	opcoes: { onProgresso?: Progresso }
) => Promise<ResultadoCompressao & { aviso?: string }>;

/** Como ficou cada PDF (para a lista "arquivo por arquivo" do resultado). */
export type DetalheCompressao = {
	/** Nome do arquivo como entrou. */
	nome: string;
	original: number;
	final: number;
	semGanho: boolean;
	textoPreservado: boolean;
	/** Recado do motor para este arquivo (ex.: assinatura digital que deixa de valer). */
	aviso: string | null;
};

export type ResultadoDoLote = ArquivoSaida & {
	/** Soma dos tamanhos de entrada. */
	original: number;
	/** Soma dos tamanhos comprimidos (o ZIP acrescenta poucos bytes por arquivo). */
	final: number;
	/** Nenhum dos PDFs diminuiu: o que sai é igual ao que entrou. */
	semGanho: boolean;
	/** Todos continuam com texto selecionável. */
	textoPreservado: boolean;
	/** Só com um PDF: o recado do motor, que a sessão leva para a tela do resultado. */
	aviso?: string;
	detalhes: DetalheCompressao[];
};

export type OpcoesDoLote = { onProgresso?: Progresso; sinal?: AbortSignal };

/**
 * Comprime os PDFs um por um. Cada original é solto da lista assim que termina (a sessão já não
 * usa os bytes depois de entregar): com 300 MB de entrada, a memória vai caindo em vez de somar
 * entrada e saída até o fim.
 */
export async function comprimirVarios(
	entradas: ArquivoEntrada[],
	nivel: NivelCompressao,
	comprimir: Compressor,
	{ onProgresso, sinal }: OpcoesDoLote = {}
): Promise<ResultadoDoLote> {
	const n = entradas.length;
	if (n === 0) throw new ErroArqx('Escolha pelo menos um PDF.');
	// Cada PDF pronto vira Blob na hora (paraOZip): sai da memória do JavaScript enquanto o próximo
	// é comprimido, e o ZIP do fim é feito desses pedaços, sem copiar tudo num buffer só.
	const prontos: ImagemPronta[] = [];
	const detalhes: DetalheCompressao[] = [];

	for (let i = 0; i < n; i++) {
		sinal?.throwIfAborted();
		const entrada = entradas[i];
		// Com um arquivo, o andamento do motor vai direto para a tela. Com vários, cada arquivo é
		// uma fatia da barra, e a etapa diz em qual deles está.
		const andamento: Progresso | undefined =
			n === 1 || !onProgresso
				? onProgresso
				: (feito, total, etapa) =>
						onProgresso(
							i + (total > 0 ? Math.min(1, Math.max(0, feito / total)) : 0),
							n,
							`Arquivo ${i + 1} de ${n}${etapa ? ` · ${etapa}` : ''}`
						);
		const r = await comprimir(entrada, nivel, { onProgresso: andamento });
		if (n === 1) {
			detalhes.push({
				nome: entrada.nome,
				original: r.original,
				final: r.final,
				semGanho: r.semGanho,
				textoPreservado: r.textoPreservado,
				aviso: r.aviso ?? null
			});
			return { ...r, detalhes };
		}
		prontos.push(paraOZip(r.nome, r.bytes));
		detalhes.push({
			nome: entrada.nome,
			original: r.original,
			final: r.final,
			semGanho: r.semGanho,
			textoPreservado: r.textoPreservado,
			aviso: r.aviso ?? null
		});
		entradas[i] = { nome: entrada.nome, bytes: new Uint8Array(0) };
	}

	sinal?.throwIfAborted();
	onProgresso?.(n, n, 'Preparando o download');
	let zip: Blob;
	try {
		zip = montarZip(prontos);
	} catch (e) {
		if (e instanceof RangeError) {
			throw new ErroArqx('O navegador ficou sem memória para montar o ZIP. Tente com menos PDFs de uma vez.');
		}
		throw e;
	}
	return {
		nome: nomeDeSaida(entradas[0].nome, 'comprimidos', 'zip'),
		bytes: new Uint8Array(0),
		blob: zip,
		tipo: 'application/zip',
		original: detalhes.reduce((s, d) => s + d.original, 0),
		final: detalhes.reduce((s, d) => s + d.final, 0),
		semGanho: detalhes.every((d) => d.semGanho),
		textoPreservado: detalhes.every((d) => d.textoPreservado),
		detalhes
	};
}
