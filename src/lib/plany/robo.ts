// Plany — o que o robô faz com o resultado de cada publicação (roteiro, "O que acontece
// com cada resultado"). Só a decisão mora aqui, sem banco: a rodada em si (pegar os posts,
// chamar o publicador e gravar) está em $lib/server/planyRobo.ts.
//
//   Sucesso            → publicado, com o ID, o link e a hora
//   Falha temporária   → volta para agendado, com nova tentativa em 5, 15 e 30 min; se a
//                        última também falha, vai para erro. São 4 tentativas no total: na
//                        hora e depois de 5, 15 e 30 min
//   Falha definitiva   → erro na hora, com a mensagem em português

import type { ContaSocial, Publicador, ResultadoPublicacao } from './tipos';

/** Minutos até cada nova tentativa depois de uma falha temporária. */
export const ESPERAS_MIN = [5, 15, 30] as const;
/** Na hora e mais uma depois de cada espera. */
export const MAX_TENTATIVAS = ESPERAS_MIN.length + 1;

export type MudancaDoPost = {
	status: 'publicado' | 'agendado' | 'erro';
	publicando_desde: null;
	proxima_tentativa_em: string | null;
	ig_media_id?: string;
	link_publicado?: string;
	publicado_em?: string;
	erro_mensagem: string | null;
	erro_tecnico: string | null;
};

export type Desfecho = {
	mudanca: MudancaDoPost;
	evento: 'publicado' | 'erro';
	detalhes: Record<string, unknown>;
};

/**
 * O que gravar no post depois de uma tentativa.
 * @param tentativas quantas vezes o robô já tentou, contando esta (o banco soma ao pegar)
 */
export function desfecho(r: ResultadoPublicacao, tentativas: number, agora: Date): Desfecho {
	if (r.ok) {
		return {
			mudanca: {
				status: 'publicado',
				publicando_desde: null,
				proxima_tentativa_em: null,
				ig_media_id: r.mediaId,
				link_publicado: r.link,
				publicado_em: agora.toISOString(),
				erro_mensagem: null,
				erro_tecnico: null
			},
			evento: 'publicado',
			detalhes: { link: r.link }
		};
	}
	const tecnico = r.tecnico ?? null;
	if (r.tipo === 'temporario' && tentativas < MAX_TENTATIVAS) {
		const espera = ESPERAS_MIN[Math.max(0, tentativas - 1)];
		const quando = new Date(agora.getTime() + espera * 60_000).toISOString();
		return {
			mudanca: {
				status: 'agendado',
				publicando_desde: null,
				proxima_tentativa_em: quando,
				erro_mensagem: r.mensagem,
				erro_tecnico: tecnico
			},
			evento: 'erro',
			detalhes: { mensagem: `${r.mensagem} Nova tentativa em ${espera} min.`, temporario: true, novaTentativaEm: quando }
		};
	}
	const mensagem =
		r.tipo === 'temporario'
			? `O Instagram não respondeu nas ${MAX_TENTATIVAS} tentativas (na hora e depois de ${ESPERAS_MIN.join(', ').replace(/, (\d+)$/, ' e $1')} minutos). Confira a conta e agende de novo.`
			: r.mensagem;
	return {
		mudanca: { status: 'erro', publicando_desde: null, proxima_tentativa_em: null, erro_mensagem: mensagem, erro_tecnico: tecnico },
		evento: 'erro',
		detalhes: { mensagem }
	};
}

export type Publicadores = { simulada: Publicador; real: Publicador | null };

/** A conta simulada usa o Publicador Simulado; a real, o do Instagram (Fase 2). */
export function publicadorDa(conta: Pick<ContaSocial, 'modo'>, p: Publicadores): Publicador | null {
	return conta.modo === 'simulada' ? p.simulada : p.real;
}

/** Quando a conta é real e o Publicador Instagram ainda não existe (Fase 1). */
export const SEM_PUBLICADOR_REAL: ResultadoPublicacao = {
	ok: false,
	tipo: 'definitivo',
	mensagem: 'Esta conta é real, e a publicação de verdade no Instagram só chega na Fase 2.',
	tecnico: 'sem Publicador Instagram (Fase 2)'
};

/** Erro inesperado no publicador (exceção): conta como falha temporária. */
export function falhaInesperada(e: unknown): ResultadoPublicacao {
	return {
		ok: false,
		tipo: 'temporario',
		mensagem: 'O robô teve um problema ao publicar e vai tentar de novo sozinho.',
		tecnico: e instanceof Error ? e.message : String(e)
	};
}
