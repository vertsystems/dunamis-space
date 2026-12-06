// Plany — uma rodada do robô de publicação (roteiro, "O robô de publicação").
//
// Quem chama é a rota /api/plany/robo, que o pg_cron do Supabase aciona a cada minuto
// quando há post na hora (migration 0114). A rodada:
//   1. pede ao banco os posts da vez (plany_robo_rodada): ele trava cada um em
//      "Publicando" num UPDATE que só vale se ainda estiver "Agendado", com SKIP LOCKED.
//      Dois robôs juntos dividem a fila e nunca pegam o mesmo post. O mesmo comando manda
//      para Erro o que ficou preso em "Publicando" por mais de 15 minutos;
//   2. publica cada um pelo publicador da conta (Simulado ou Instagram), todos juntos;
//   3. grava o desfecho ($lib/plany/robo) só se o post ainda estiver em "Publicando", e o
//      evento no histórico, sem autor: na tela aparece "Robô".
// Fala com o banco pela service role: não há usuário logado.

import type { SupabaseClient } from '@supabase/supabase-js';
import { PublicadorSimulado } from '$lib/plany/publicadorSimulado';
import { SEM_PUBLICADOR_REAL, desfecho, falhaInesperada, publicadorDa, type Publicadores } from '$lib/plany/robo';
import type { ContaSocial, Post, PostMidia, ResultadoPublicacao } from '$lib/plany/tipos';

/** Quantos posts por rodada. Com o Simulado (2 s cada, todos juntos), a rodada leva uns 3 s. */
export const POR_RODADA = 10;

type ItemDaRodada = { post: Omit<Post, 'midias'>; conta: ContaSocial; midias: PostMidia[] };

export type ResumoDaRodada = {
	pegos: number;
	resultados: { post: string; status: string; gravado: boolean; erro?: string }[];
};

export async function rodarRobo(
	supabase: SupabaseClient,
	publicadores: Publicadores = { simulada: new PublicadorSimulado(), real: null }
): Promise<ResumoDaRodada> {
	const { data, error } = await supabase.rpc('plany_robo_rodada', { p_limite: POR_RODADA });
	if (error) throw new Error(`plany_robo_rodada: ${error.message}`);
	const itens = (data ?? []) as ItemDaRodada[];

	const resultados = await Promise.all(
		itens.map(async ({ post, conta, midias }) => {
			let r: ResultadoPublicacao;
			try {
				const publicador = publicadorDa(conta, publicadores);
				r = publicador ? await publicador.publicar({ ...post, midias } as Post, midias, conta) : SEM_PUBLICADOR_REAL;
			} catch (e) {
				r = falhaInesperada(e);
			}
			const d = desfecho(r, post.tentativas, new Date());
			const { data: gravado, error: e1 } = await supabase
				.from('plany_posts')
				.update(d.mudanca)
				.eq('id', post.id)
				.eq('status', 'publicando')
				.select('id');
			if (e1 || !gravado?.length) {
				// Sem linha: alguém tirou o post de "Publicando" no meio (não acontece pela tela,
				// que trava a edição). O resultado não sobrescreve nada.
				return { post: post.id, status: d.mudanca.status, gravado: false, erro: e1?.message ?? 'post não estava mais em publicando' };
			}
			const { error: e2 } = await supabase.from('plany_eventos').insert({ post_id: post.id, evento: d.evento, detalhes: d.detalhes });
			return { post: post.id, status: d.mudanca.status, gravado: true, ...(e2 ? { erro: `evento: ${e2.message}` } : {}) };
		})
	);
	const falhas = resultados.filter((r) => r.erro);
	if (falhas.length) console.error('[plany] robô', JSON.stringify(falhas));
	return { pegos: itens.length, resultados };
}
