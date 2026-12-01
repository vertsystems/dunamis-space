// ARQx — as ferramentas que aparecem no topo e na tela inicial. Ferramenta nova entra aqui
// (e ganha rota em src/routes/dtools/arqx/<rota>/).

import type { FerramentaId } from './tipos';
import type { TipoArquivo } from './arquivos';

export type FerramentaArqx = {
	id: FerramentaId;
	/** Pedaço da URL depois de /dtools/arqx/ */
	rota: string;
	titulo: string;
	descricao: string;
	/** Tipos aceitos na entrada, conferidos pelos primeiros bytes (ver detectarTipo). */
	aceita: TipoArquivo[];
	/** Valor do atributo accept do <input type="file">. */
	accept: string;
	/** Texto do botão que faz o trabalho. */
	acao: string;
};

// A ordem daqui é a dos cartões da tela inicial e das pílulas do topo. JPG/PNG para PDF vem
// primeiro a pedido do Bruno (01/12/2026).
export const FERRAMENTAS_ARQX: FerramentaArqx[] = [
	{
		id: 'jpg-para-pdf',
		rota: 'jpg-para-pdf',
		titulo: 'JPG/PNG para PDF',
		descricao: 'Junta fotos e imagens num PDF, uma por página.',
		aceita: ['jpg', 'png'],
		accept: 'image/jpeg,image/png,.jpg,.jpeg,.png',
		acao: 'Converter para PDF'
	},
	{
		id: 'juntar',
		rota: 'juntar',
		titulo: 'Juntar PDF',
		descricao: 'Une vários PDFs num arquivo só, na ordem que você escolher.',
		aceita: ['pdf'],
		accept: 'application/pdf,.pdf',
		acao: 'Juntar PDFs'
	},
	{
		id: 'comprimir',
		rota: 'comprimir',
		titulo: 'Comprimir PDF',
		descricao: 'Deixa o PDF mais leve para mandar por e-mail ou WhatsApp.',
		aceita: ['pdf'],
		accept: 'application/pdf,.pdf',
		acao: 'Comprimir'
	},
	{
		id: 'pdf-para-jpg',
		rota: 'pdf-para-jpg',
		titulo: 'PDF para JPG',
		descricao: 'Transforma cada página do PDF numa imagem JPG.',
		aceita: ['pdf'],
		accept: 'application/pdf,.pdf',
		acao: 'Converter para JPG'
	}
];

export function ferramenta(id: FerramentaId): FerramentaArqx {
	const f = FERRAMENTAS_ARQX.find((x) => x.id === id);
	if (!f) throw new Error(`Ferramenta desconhecida: ${id}`);
	return f;
}
