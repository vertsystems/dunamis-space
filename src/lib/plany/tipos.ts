// Plany — agendamento de posts do Instagram (roteiro de 30/11/2026).
// Os tipos seguem as tabelas do roteiro (contas_sociais, posts, post_midias,
// post_eventos). Nenhum tem campo de senha: na Fase 2 a conta entra pelo login
// oficial do Instagram, e o que fica guardado é a chave que ele gera, criptografada.

export type TipoPost = 'feed_foto' | 'carrossel' | 'reels' | 'story_foto' | 'story_video';

export type StatusPost = 'rascunho' | 'agendado' | 'publicando' | 'publicado' | 'erro' | 'cancelado';

/** simulada = Fase 1 (publica de mentira); as outras são da conexão real da Fase 2. */
export type StatusConta = 'simulada' | 'conectada' | 'expirando' | 'desconectada' | 'erro';

export type ClientePlany = { id: string; nome: string; logo_url: string | null };

export type ContaSocial = {
	id: string;
	cliente_id: string;
	rede: 'instagram';
	modo: 'simulada' | 'real';
	usuario: string; // sem o @
	nome_exibicao: string | null;
	foto_url: string | null;
	ig_user_id: string | null; // Fase 2
	token_expira_em: string | null; // Fase 2 (a chave em si nunca vem para o navegador)
	status: StatusConta;
	ultimo_erro: string | null;
	criado_em: string;
};

export type TipoMidia = 'imagem' | 'video';

export type PostMidia = {
	id: string;
	post_id: string;
	ordem: number; // 1 a 10 no carrossel
	tipo: TipoMidia;
	url_publica: string | null;
	largura: number | null;
	altura: number | null;
	duracao_seg: number | null;
	tamanho_bytes: number | null;
	formato: string | null;
	/** Só na prévia: cor da miniatura de exemplo, no lugar da imagem. */
	cor?: string;
};

export type Post = {
	id: string;
	cliente_id: string;
	conta_id: string;
	tipo: TipoPost;
	legenda: string;
	colaboradores: string[];
	texto_alternativo: string | null;
	capa_url: string | null;
	capa_momento_ms: number | null;
	mostrar_no_feed: boolean;
	agendado_para: string | null; // UTC (ISO)
	status: StatusPost;
	tentativas: number;
	proxima_tentativa_em: string | null;
	ig_media_id: string | null;
	link_publicado: string | null;
	erro_mensagem: string | null;
	erro_tecnico: string | null;
	criado_por: string | null;
	publicado_em: string | null;
	criado_em: string;
	atualizado_em: string;
	midias: PostMidia[];
};

export type TipoEvento = 'criado' | 'editado' | 'agendado' | 'tentativa' | 'publicado' | 'erro' | 'cancelado';

export type PostEvento = {
	id: string;
	post_id: string;
	evento: TipoEvento;
	detalhes: Record<string, unknown>;
	/** null quando foi o robô. */
	usuario_id: string | null;
	usuario_nome: string | null;
	criado_em: string;
};

// A tomada do publicador (roteiro, "O robô de publicação"): o Simulado (Fase 1) e o
// do Instagram (Fase 2) seguem o mesmo formato, e o robô não muda quando um troca o outro.
export type ResultadoPublicacao =
	| { ok: true; mediaId: string; link: string }
	| { ok: false; tipo: 'temporario' | 'definitivo'; mensagem: string; tecnico?: string };

export interface Publicador {
	publicar(post: Post, midias: PostMidia[], conta: ContaSocial): Promise<ResultadoPublicacao>;
}
