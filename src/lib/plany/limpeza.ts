// Plany — o que a faxina diária apaga do bucket depois que o post foi publicado (pedido
// do Bruno, 15/12/2026: 1 dia depois, porque vídeo pesa e ninguém duplica post antigo).
//
// Sai o arquivo ORIGINAL (a foto ou o vídeo que o Instagram já baixou) e a capa própria do
// Reels. Fica a miniatura, pequena, que é o que o calendário, a fila e o histórico mostram.
// A linha da mídia continua no banco, marcada com arquivo_apagado_em (migration 0120).
//
// Só a decisão mora aqui, sem banco nem Storage: quem lê e apaga é /api/plany/faxina.

import type { Post, PostMidia } from './tipos';

/** Quanto tempo depois de publicado o arquivo ainda fica guardado. */
export const HORAS_GUARDADO = 24;

export type MidiaGuardada = Pick<PostMidia, 'id' | 'post_id' | 'caminho_arquivo' | 'miniatura_caminho' | 'arquivo_apagado_em'>;
export type PostGuardado = Pick<Post, 'id' | 'status' | 'publicado_em' | 'capa_caminho'>;

export type PlanoDeLimpeza = {
	/** Arquivos a apagar do bucket. */
	arquivos: string[];
	/** Mídias a marcar com arquivo_apagado_em. */
	midias: string[];
	/** Posts cuja capa própria sai (capa_caminho e capa_url ficam vazios). */
	capas: string[];
};

/**
 * O que apagar agora.
 *
 * Um arquivo só sai quando TODOS os posts que o usam foram publicados há mais de um dia.
 * O mesmo arquivo serve a vários posts (o mesmo conteúdo em várias datas, e o Duplicar):
 * enquanto um deles ainda vai sair, ou saiu há pouco, o arquivo fica.
 *
 * Mídia sem miniatura não é apagada: sem ela o post ficaria sem imagem nenhuma no
 * calendário. É o caso das fotos enviadas antes de 15/12/2026, que não ganhavam miniatura.
 *
 * Data ilegível não apaga nada: errar guardando custa espaço; apagar o que ainda vai ser
 * publicado custa o post.
 */
export function planoDeLimpeza(midias: MidiaGuardada[], posts: PostGuardado[], agora: Date = new Date()): PlanoDeLimpeza {
	const limite = agora.getTime() - HORAS_GUARDADO * 3_600_000;
	const vencido = new Map<string, boolean>();
	for (const p of posts) {
		const quando = p.publicado_em ? Date.parse(p.publicado_em) : NaN;
		vencido.set(p.id, p.status === 'publicado' && !isNaN(quando) && quando < limite);
	}

	const porArquivo = new Map<string, MidiaGuardada[]>();
	for (const m of midias) porArquivo.set(m.caminho_arquivo, [...(porArquivo.get(m.caminho_arquivo) ?? []), m]);
	const plano: PlanoDeLimpeza = { arquivos: [], midias: [], capas: [] };
	for (const [arquivo, usos] of porArquivo) {
		// post que não veio na leitura conta como "ainda não": na dúvida, guarda
		if (!usos.every((m) => vencido.get(m.post_id) === true && m.miniatura_caminho)) continue;
		const pendentes = usos.filter((m) => !m.arquivo_apagado_em);
		if (!pendentes.length) continue; // já apagado numa faxina anterior
		plano.arquivos.push(arquivo);
		plano.midias.push(...pendentes.map((m) => m.id));
	}

	const porCapa = new Map<string, PostGuardado[]>();
	for (const p of posts) if (p.capa_caminho) porCapa.set(p.capa_caminho, [...(porCapa.get(p.capa_caminho) ?? []), p]);
	for (const [arquivo, usos] of porCapa) {
		if (!usos.every((p) => vencido.get(p.id) === true)) continue;
		plano.arquivos.push(arquivo);
		plano.capas.push(...usos.map((p) => p.id));
	}
	return plano;
}

/** A mídia ainda tem o arquivo original no bucket? */
export const temArquivo = (m: Pick<PostMidia, 'arquivo_apagado_em'>) => !m.arquivo_apagado_em;

/** O post ainda pode ser duplicado? Sem os arquivos, a cópia nasceria sem mídia. */
export const podeDuplicar = (p: { midias: Pick<PostMidia, 'arquivo_apagado_em'>[] }) => p.midias.every(temArquivo);
