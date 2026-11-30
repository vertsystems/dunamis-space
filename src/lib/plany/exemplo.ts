// Dados de exemplo da prévia do Plany (30/11/2026): contas e posts inventados, presos aos
// clientes de verdade, para ver as telas cheias antes de o banco existir. Nada daqui é
// gravado: some ao recarregar a página. Sai quando a Fase 1 ligar o banco.

import { deBrasilia, diaEmBrasilia, somarDias } from './regras';
import type { ClientePlany, ContaSocial, Post, PostEvento, PostMidia, StatusPost, TipoPost } from './tipos';

export const CORES_MINIATURA = [
	'linear-gradient(135deg,#f9a8d4,#a78bfa)',
	'linear-gradient(135deg,#fdba74,#f43f5e)',
	'linear-gradient(135deg,#86efac,#0ea5e9)',
	'linear-gradient(135deg,#fde68a,#f97316)',
	'linear-gradient(135deg,#a5f3fc,#6366f1)',
	'linear-gradient(135deg,#d9f99d,#16a34a)',
	'linear-gradient(135deg,#c4b5fd,#1e3a8a)',
	'linear-gradient(135deg,#fecaca,#b91c1c)'
];

const LEGENDAS = [
	'Chegou a coleção nova! ☀️ Peças leves para aproveitar a estação. Vem conferir na loja. #novidades #verao #moda',
	'Promoção relâmpago só hoje: 20% em toda a linha. Corre que é por tempo limitado! #promocao #oferta',
	'Bastidores da equipe preparando os pedidos da semana 📦 #bastidores #equipe',
	'Você sabia? Uma dica rápida para organizar a cozinha em 5 minutos. Salva para não esquecer! #dicas #organizacao',
	'Feliz Natal! 🎄 Obrigado por estar com a gente em mais um ano. #natal #gratidao',
	'Novidade no cardápio: experimente o combo da semana. #combo #sabor',
	'"Atendimento impecável, voltarei sempre!" 💬 Obrigado pelo carinho. #depoimento #clientesatisfeito',
	'Horário especial de fim de ano: aberto até às 22h todos os dias. #fimdeano #horarioespecial'
];

const HORARIOS = ['09:00', '11:30', '12:00', '18:00', '19:30', '20:00'];

const TIPOS_EM_ROTA: TipoPost[] = ['feed_foto', 'carrossel', 'reels', 'story_foto', 'feed_foto', 'story_video', 'carrossel', 'reels'];

/** "Lojas Mari" → "lojasmari": o @ de exemplo da conta. */
export function usuarioDoNome(nome: string) {
	return nome
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '')
		.slice(0, 24);
}

function midiasDe(postId: string, tipo: TipoPost, n: number): PostMidia[] {
	const base = { post_id: postId, url_publica: null, tamanho_bytes: null };
	const cor = (i: number) => CORES_MINIATURA[(n + i) % CORES_MINIATURA.length];
	if (tipo === 'carrossel')
		return Array.from({ length: 3 + (n % 3) }, (_, i) => ({
			...base,
			id: `${postId}-m${i + 1}`,
			ordem: i + 1,
			tipo: 'imagem' as const,
			largura: 1080,
			altura: 1080,
			duracao_seg: null,
			formato: 'image/jpeg',
			cor: cor(i)
		}));
	const video = tipo === 'reels' || tipo === 'story_video';
	return [
		{
			...base,
			id: `${postId}-m1`,
			ordem: 1,
			tipo: video ? 'video' : 'imagem',
			largura: 1080,
			altura: tipo === 'feed_foto' ? 1350 : 1920,
			duracao_seg: video ? (tipo === 'reels' ? 28 : 15) : null,
			formato: video ? 'video/mp4' : 'image/jpeg',
			cor: cor(0)
		}
	];
}

export function gerarExemplo(clientes: ClientePlany[], agora: Date, usuario: { id: string; nome: string }) {
	const escolhidos = clientes.slice(0, 6);
	const hoje = diaEmBrasilia(agora);
	const mais = (dias: number) => new Date(agora.getTime() + dias * 86_400_000).toISOString();

	const contas: ContaSocial[] = escolhidos.map((c, i) => {
		const real = i >= 3; // as três primeiras simuladas; as outras mostram os estados da Fase 2
		const status = (['simulada', 'simulada', 'simulada', 'conectada', 'expirando', 'desconectada'] as const)[i];
		return {
			id: `ex-conta-${i + 1}`,
			cliente_id: c.id,
			rede: 'instagram',
			modo: real ? 'real' : 'simulada',
			usuario: usuarioDoNome(c.nome) || `cliente${i + 1}`,
			nome_exibicao: c.nome,
			foto_url: c.logo_url,
			ig_user_id: null,
			token_expira_em: real ? mais(status === 'expirando' ? 6 : status === 'conectada' ? 47 : -2) : null,
			status,
			ultimo_erro: status === 'desconectada' ? 'A senha da conta foi trocada e o acesso caiu. Conecte de novo.' : null,
			criado_em: mais(-40)
		};
	});

	const posts: Post[] = [];
	const eventos: PostEvento[] = [];
	if (!contas.length) return { contas, posts, eventos };

	let seq = 0;
	const evento = (post_id: string, ev: PostEvento['evento'], quando: string, robo: boolean, detalhes: Record<string, unknown> = {}) =>
		eventos.push({
			id: `ex-ev-${++seq}`,
			post_id,
			evento: ev,
			detalhes,
			usuario_id: robo ? null : usuario.id,
			usuario_nome: robo ? null : usuario.nome,
			criado_em: quando
		});

	// dias em volta de hoje, e o que cada um mostra
	const plano: { dia: number; status: StatusPost; extra?: 'erro_temp' | 'erro_def' }[] = [
		{ dia: -12, status: 'publicado' },
		{ dia: -9, status: 'publicado' },
		{ dia: -7, status: 'publicado' },
		{ dia: -6, status: 'cancelado' },
		{ dia: -4, status: 'publicado' },
		{ dia: -3, status: 'erro', extra: 'erro_def' },
		{ dia: -2, status: 'publicado' },
		{ dia: -1, status: 'publicado' },
		{ dia: -1, status: 'erro', extra: 'erro_temp' },
		{ dia: 0, status: 'publicando' },
		{ dia: 0, status: 'agendado' },
		{ dia: 1, status: 'agendado' },
		{ dia: 2, status: 'agendado' },
		{ dia: 2, status: 'agendado' },
		{ dia: 3, status: 'rascunho' },
		{ dia: 4, status: 'agendado' },
		{ dia: 6, status: 'agendado' },
		{ dia: 8, status: 'agendado' },
		{ dia: 9, status: 'rascunho' },
		{ dia: 11, status: 'agendado' },
		{ dia: 14, status: 'agendado' },
		{ dia: 17, status: 'agendado' },
		{ dia: 21, status: 'agendado' }
	];

	plano.forEach((p, n) => {
		const id = `ex-post-${n + 1}`;
		// a conta desconectada fica com o erro definitivo; as outras se revezam
		const conta = p.extra === 'erro_def' ? contas[contas.length - 1] : contas[n % Math.min(contas.length, 5)];
		const tipo = TIPOS_EM_ROTA[n % TIPOS_EM_ROTA.length];
		const dia = somarDias(hoje, p.dia);
		const quando =
			p.status === 'publicando'
				? new Date(agora.getTime() - 40_000).toISOString()
				: deBrasilia(dia, p.dia === 0 ? '21:00' : HORARIOS[n % HORARIOS.length])!.toISOString();
		const criado = mais(p.dia - 5 > -20 ? Math.min(p.dia - 3, -1) : -20);
		const legenda = tipo.startsWith('story') ? '' : LEGENDAS[n % LEGENDAS.length];
		const post: Post = {
			id,
			cliente_id: conta.cliente_id,
			conta_id: conta.id,
			tipo,
			legenda,
			colaboradores: n % 5 === 0 && !tipo.startsWith('story') ? ['@dunamiscompany'] : [],
			texto_alternativo: null,
			capa_url: null,
			capa_momento_ms: tipo === 'reels' ? 1500 : null,
			mostrar_no_feed: true,
			agendado_para: quando,
			status: p.status,
			tentativas: 0,
			proxima_tentativa_em: null,
			ig_media_id: null,
			link_publicado: null,
			erro_mensagem: null,
			erro_tecnico: null,
			criado_por: usuario.id,
			publicado_em: null,
			criado_em: criado,
			atualizado_em: criado,
			midias: midiasDe(id, tipo, n)
		};

		evento(id, 'criado', criado, false);
		if (n % 4 === 1) evento(id, 'editado', mais(Math.min(p.dia - 1, -1)), false, { campo: 'legenda' });
		if (p.status !== 'rascunho') evento(id, 'agendado', criado, false, { para: quando });

		if (p.status === 'publicado') {
			post.tentativas = 1;
			post.ig_media_id = `SIMULADO-${id}`;
			post.link_publicado = `https://instagram.com/p/SIMULADO-${id}`;
			post.publicado_em = new Date(new Date(quando).getTime() + 3000).toISOString();
			evento(id, 'tentativa', quando, true, { numero: 1 });
			evento(id, 'publicado', post.publicado_em, true, { link: post.link_publicado });
		}
		if (p.status === 'publicando') {
			post.tentativas = 1;
			evento(id, 'tentativa', quando, true, { numero: 1 });
		}
		if (p.extra === 'erro_temp') {
			post.tentativas = 3;
			post.erro_mensagem = 'O Instagram não respondeu nas 3 tentativas. Confira se o Instagram está no ar e agende de novo.';
			post.erro_tecnico = 'simulado: tempo esgotado (3x)';
			[0, 5, 20].forEach((min, i) => {
				const t = new Date(new Date(quando).getTime() + min * 60_000).toISOString();
				evento(id, 'tentativa', t, true, { numero: i + 1 });
				evento(id, 'erro', new Date(new Date(t).getTime() + 2000).toISOString(), true, {
					mensagem: i < 2 ? `O Instagram não respondeu. Nova tentativa em ${[5, 15][i]} min.` : post.erro_mensagem
				});
			});
		}
		if (p.extra === 'erro_def') {
			post.tentativas = 1;
			post.erro_mensagem = 'A conta perdeu a conexão com o Instagram. Conecte a conta de novo e reagende o post.';
			post.erro_tecnico = 'simulado: conta desconectada';
			evento(id, 'tentativa', quando, true, { numero: 1 });
			evento(id, 'erro', new Date(new Date(quando).getTime() + 2000).toISOString(), true, { mensagem: post.erro_mensagem });
		}
		if (p.status === 'cancelado') evento(id, 'cancelado', mais(p.dia - 1), false);
		posts.push(post);
	});

	return { contas, posts, eventos };
}
