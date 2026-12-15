// Plany — de um envio do editor para os posts que ele vira. Um envio é um formato, as
// mídias e uma ou mais datas (pedido do Bruno, 15/12/2026: mandar vários stories de uma
// vez e agendar o mesmo conteúdo em vários dias). O banco continua guardando um post por
// publicação; o que muda é que um envio pode gravar vários, todos juntos ou nenhum
// (plany_salvar_lote, migration 0119).
//
//   Feed e Reels   um post por data, com todas as mídias
//   Story          um post por mídia e por data. Na mesma data eles ficam um minuto um
//                  depois do outro, na ordem da lista: o robô roda a cada minuto e publica
//                  junto tudo o que está na hora, então é o minuto que garante a ordem
//
// A mesma função roda na tela (para dizer quantos posts vão nascer) e no servidor (para
// gravar): as duas contas não podem divergir.

import { tipoDaMidia, tipoDoFormato, type Formato } from './regras';
import type { TipoMidia, TipoPost } from './tipos';

export type ItemDoLote<M> = {
	tipo: TipoPost;
	midias: M[];
	/** UTC (ISO). null = sem data (rascunho) ou "publicar agora". */
	agendado_para: string | null;
	/** Minutos depois do primeiro item da mesma data (a fila dos stories). */
	atraso_min: number;
};

const MINUTO = 60_000;

/**
 * Os posts de um envio, na ordem em que saem: data por data e, no Story, mídia por mídia.
 * O primeiro item é o que atualiza o post aberto, quando o envio é uma edição.
 * @param datas instantes em UTC (ISO); vazio ou [null] = um envio sem data
 */
export function desdobrar<M extends { tipo: TipoMidia }>(formato: Formato, midias: M[], datas: (string | null)[]): ItemDoLote<M>[] {
	const quando = datas.length ? datas : [null];
	const tipos = midias.map((m) => m.tipo);
	if (formato !== 'story' || midias.length === 0) {
		const tipo = tipoDoFormato(formato, tipos);
		return quando.map((d) => ({ tipo, midias, agendado_para: d, atraso_min: 0 }));
	}
	return quando.flatMap((d) =>
		midias.map((m, i) => ({
			tipo: tipoDaMidia(formato, m.tipo, tipos),
			midias: [m],
			agendado_para: d === null ? null : new Date(Date.parse(d) + i * MINUTO).toISOString(),
			atraso_min: i
		}))
	);
}

/** Quantos posts o envio grava. */
export const quantosPosts = (formato: Formato, midias: number, datas: number) =>
	Math.max(1, datas) * (formato === 'story' ? Math.max(1, midias) : 1);

/** Teto de posts num envio só (o banco confere o mesmo número). */
export const LOTE_MAX = 200;
