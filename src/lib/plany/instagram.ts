// Plany — Fase 2: a parte da conversa com a Meta que não usa rede nem segredo, para testar.
//
// O app "Plany by Dunamis" é de dezembro de 2026, e a Meta não oferece mais a "API com login
// do Instagram" para app novo: só o login unificado (Login do Facebook para Empresas com uma
// configuração). Por isso, ao contrário do roteiro original:
//   - o login abre em facebook.com/dialog/oauth com o config_id (sem scope: a configuração
//     já diz as permissões);
//   - tudo passa por graph.facebook.com, com o ID e a chave do próprio app da Meta;
//   - as permissões são instagram_basic e instagram_content_publish (sem "business");
//   - a chave é de um usuário do sistema do portfólio do cliente e não vence.
// A rede fica em $lib/server/plany/ (graph.ts, loginInstagram.ts, publicadorInstagram.ts).

import type { Post, PostMidia } from './tipos';

export const VERSAO_GRAPH = 'v25.0';
export const GRAPH = `https://graph.facebook.com/${VERSAO_GRAPH}`;
export const DIALOGO_LOGIN = 'https://www.facebook.com/dialog/oauth';

/** Os mesmos caminhos cadastrados no app da Meta: mudar um aqui pede mudar lá. */
export const CAMINHO_CONECTAR = '/dtools/plany/contas/instagram/conectar';
export const CAMINHO_RETORNO = '/dtools/plany/contas/instagram/retorno';

export const PERMISSAO_LER = 'instagram_basic';
export const PERMISSAO_PUBLICAR = 'instagram_content_publish';

/** Endereço do login da Meta. O estado volta igual no retorno e prova que o pedido saiu daqui. */
export function urlDeLogin(p: { appId: string; configId: string; redirectUri: string; estado: string }): string {
	const q = new URLSearchParams({
		client_id: p.appId,
		config_id: p.configId,
		redirect_uri: p.redirectUri,
		response_type: 'code',
		override_default_response_type: 'true',
		state: p.estado
	});
	return `${DIALOGO_LOGIN}?${q}`;
}

// ------------------------------------------------------------------ retorno do login

/** O que a tela de Contas mostra depois do login (?instagram=<código> no endereço). */
export const RETORNO_DO_LOGIN = {
	conectada: { ok: true, texto: (x: Extras) => `@${x.usuario ?? 'conta'} está conectada. Os posts dela passam a sair no Instagram de verdade.` },
	cancelado: { ok: false, texto: () => 'O login foi cancelado na Meta. Nada mudou.' },
	estado: { ok: false, texto: () => 'O login demorou demais ou foi aberto em outra aba. Clique em Conectar Instagram de novo.' },
	config: { ok: false, texto: () => 'Faltam as chaves do app da Meta no servidor. Avise quem cuida do dspace.' },
	'sem-permissao': { ok: false, texto: () => 'A permissão de publicar não foi liberada no login. Conecte de novo e deixe marcada a opção de publicar conteúdo.' },
	'sem-conta': { ok: false, texto: () => 'Nenhuma conta do Instagram veio no login. Conecte de novo e escolha a conta profissional do cliente.' },
	varias: { ok: false, texto: (x: Extras) => `Vieram várias contas no login (${x.contas ?? ''}). Conecte de novo e escolha só a deste cliente.` },
	'outro-cliente': { ok: false, texto: (x: Extras) => `@${x.usuario ?? 'conta'} já está ligada a outro cliente no Plany.` },
	'simulada-com-posts': {
		ok: false,
		texto: (x: Extras) =>
			`@${x.usuario ?? 'conta'} tem posts agendados como simulação. Cancele ou volte esses posts para rascunho antes de conectar, para nenhum teste sair no Instagram.`
	},
	falha: { ok: false, texto: () => 'Não deu para conectar agora. Tente de novo em alguns minutos.' }
} satisfies Record<string, { ok: boolean; texto: (x: Extras) => string }>;

export type CodigoRetorno = keyof typeof RETORNO_DO_LOGIN;
type Extras = { usuario?: string; contas?: string };

export function mensagemDoRetorno(params: URLSearchParams): { ok: boolean; texto: string } | null {
	const codigo = params.get('instagram');
	if (!codigo || !Object.hasOwn(RETORNO_DO_LOGIN, codigo)) return null;
	const r: { ok: boolean; texto: (x: Extras) => string } = RETORNO_DO_LOGIN[codigo as CodigoRetorno];
	return { ok: r.ok, texto: r.texto({ usuario: params.get('usuario') ?? undefined, contas: params.get('contas') ?? undefined }) };
}

// ------------------------------------------------------------------ montar o post

export type Parametros = Record<string, string>;
export type PostParaMontar = Pick<
	Post,
	'tipo' | 'legenda' | 'colaboradores' | 'texto_alternativo' | 'capa_url' | 'capa_momento_ms' | 'mostrar_no_feed'
>;
export type MidiaParaMontar = Pick<PostMidia, 'tipo' | 'url_publica' | 'ordem'>;

/** O Instagram quer o @ sem arroba, numa lista JSON. */
function colaboradores(lista: string[]): Parametros {
	const nomes = lista.map((c) => c.trim().replace(/^@/, '')).filter(Boolean);
	return nomes.length ? { collaborators: JSON.stringify(nomes) } : {};
}

function textoAlternativo(t: string | null): Parametros {
	const v = (t ?? '').trim();
	return v ? { alt_text: v } : {};
}

/**
 * Os parâmetros de cada container (POST /{ig}/media). O carrossel tem um container por mídia
 * (os filhos) e um que junta todos, que recebe o `children` depois que os filhos ficam prontos.
 */
export function montarContainers(post: PostParaMontar, midias: MidiaParaMontar[]): { filhos: Parametros[]; principal: Parametros } {
	const ordenadas = [...midias].sort((a, b) => a.ordem - b.ordem);
	const primeira = ordenadas[0];
	if (!primeira) throw new Error('post sem mídia');
	const legenda: Parametros = post.legenda ? { caption: post.legenda } : {};
	switch (post.tipo) {
		case 'feed_foto':
			return { filhos: [], principal: { image_url: primeira.url_publica, ...legenda, ...textoAlternativo(post.texto_alternativo), ...colaboradores(post.colaboradores) } };
		case 'carrossel':
			return {
				filhos: ordenadas.map((m): Parametros =>
					m.tipo === 'video'
						? { is_carousel_item: 'true', media_type: 'VIDEO', video_url: m.url_publica }
						: { is_carousel_item: 'true', image_url: m.url_publica, ...textoAlternativo(post.texto_alternativo) }
				),
				principal: { media_type: 'CAROUSEL', ...legenda, ...colaboradores(post.colaboradores) }
			};
		case 'reels': {
			const capa: Parametros = post.capa_url
				? { cover_url: post.capa_url }
				: post.capa_momento_ms != null
					? { thumb_offset: String(post.capa_momento_ms) }
					: {};
			return {
				filhos: [],
				principal: {
					media_type: 'REELS',
					video_url: primeira.url_publica,
					...legenda,
					share_to_feed: post.mostrar_no_feed ? 'true' : 'false',
					...capa,
					...colaboradores(post.colaboradores)
				}
			};
		}
		case 'story_foto':
			return { filhos: [], principal: { media_type: 'STORIES', image_url: primeira.url_publica } };
		case 'story_video':
			return { filhos: [], principal: { media_type: 'STORIES', video_url: primeira.url_publica } };
	}
}

// ------------------------------------------------------------------ erros da Meta

/** O objeto `error` que a Graph API devolve. */
export type ErroGraph = {
	message?: string;
	type?: string;
	code?: number;
	error_subcode?: number;
	is_transient?: boolean;
	error_user_title?: string;
	error_user_msg?: string;
	fbtrace_id?: string;
};

export type FalhaClassificada = {
	tipo: 'temporario' | 'definitivo';
	mensagem: string;
	tecnico: string;
	/** A chave não serve mais: a conta tem de ser reconectada. */
	perdeuConexao: boolean;
};

const LIMITE_DE_CHAMADAS = new Set([4, 17, 32, 613, 80002]);
const MIDIA_RECUSADA = new Set([352, 36000, 36001, 36003, 36004]);
const MIDIA_RECUSADA_SUB = new Set([2207004, 2207005, 2207009, 2207010, 2207013, 2207026]);

export function descreverErro(e: ErroGraph | null, http: number | null, extra?: string): string {
	const partes = [
		http ? `HTTP ${http}` : null,
		e?.code != null ? `código ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ''}` : null,
		e?.message ?? null,
		e?.error_user_msg ?? null,
		e?.fbtrace_id ? `fbtrace ${e.fbtrace_id}` : null,
		extra ?? null
	];
	return partes.filter(Boolean).join(' · ').slice(0, 1000);
}

/**
 * Traduz o erro da Meta no que o robô faz (tentar de novo ou parar) e no que a tela mostra.
 * @param http status HTTP, ou null quando nem chegou resposta (rede caiu, tempo esgotado)
 */
export function classificarErro(e: ErroGraph | null, http: number | null, usuario: string): FalhaClassificada {
	const tecnico = descreverErro(e, http);
	const code = e?.code;
	const sub = e?.error_subcode;
	const def = (mensagem: string, perdeuConexao = false): FalhaClassificada => ({ tipo: 'definitivo', mensagem, tecnico, perdeuConexao });
	const temp = (mensagem: string): FalhaClassificada => ({ tipo: 'temporario', mensagem, tecnico, perdeuConexao: false });

	if (code === 190 || code === 102)
		return def(`A conexão de @${usuario} com o Instagram caiu. Reconecte a conta em Contas e agende de novo.`, true);
	if (code === 10 || (code != null && code >= 200 && code <= 299))
		return def(`O Plany não tem permissão para publicar em @${usuario}. Reconecte a conta em Contas e libere a publicação.`, true);
	if (sub === 2207042) return def(`@${usuario} chegou ao limite de posts por dia que o Instagram aceita pela API. Agende para amanhã.`);
	if (code != null && LIMITE_DE_CHAMADAS.has(code)) return temp('O Instagram pediu uma pausa nas publicações. O robô tenta de novo sozinho.');
	if (code === 9004 || sub === 2207052) return def('O Instagram não conseguiu baixar a mídia deste post. Troque o arquivo e agende de novo.');
	if ((code != null && MIDIA_RECUSADA.has(code)) || (sub != null && MIDIA_RECUSADA_SUB.has(sub)))
		return def('O Instagram recusou a mídia (formato, tamanho ou proporção). Troque o arquivo e agende de novo.');
	if (http === null || e?.is_transient || code === 1 || code === 2 || (http >= 500 && code == null))
		return temp('O Instagram não respondeu. O robô tenta de novo sozinho.');
	return def('O Instagram recusou o post. Confira o detalhe técnico, ajuste e agende de novo.');
}

// ------------------------------------------------------------------ container

/** status_code do container (GET /{container}?fields=status_code). */
export type StatusContainer = 'EXPIRED' | 'ERROR' | 'FINISHED' | 'IN_PROGRESS' | 'PUBLISHED';

/** Link do post publicado; sem o permalink, o perfil. */
export function linkDoPost(permalink: string | null | undefined, usuario: string): string {
	return permalink && /^https:\/\/(www\.)?instagram\.com\//.test(permalink) ? permalink : `https://www.instagram.com/${usuario}/`;
}
