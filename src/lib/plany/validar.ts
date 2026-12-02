// Plany — a conferência do post inteiro, a mesma na tela (antes de agendar) e no servidor
// (antes de gravar). As regras de cada parte estão em regras.ts; aqui elas se juntam.

import {
	LIMITES,
	TIPO,
	conferirMidia,
	problemaDoHorario,
	problemasDaLegenda,
	problemasDoConjunto,
	problemasDosColaboradores,
	type InfoMidia
} from './regras';
import { problemaDoTeto } from './armazenamento';
import type { ContaSocial, PostMidia, TipoPost } from './tipos';

export type PostParaConferir = {
	cliente_id: string;
	conta_id: string;
	tipo: TipoPost;
	legenda: string;
	colaboradores: string[];
	texto_alternativo: string | null;
	midias: InfoMidia[];
};

export type ContaParaConferir = Pick<ContaSocial, 'cliente_id' | 'usuario' | 'status'>;

/** Tudo o que impede de agendar ou publicar, em português, na ordem do formulário. */
export function problemasDoPost(p: PostParaConferir, conta: ContaParaConferir | null | undefined): string[] {
	const regra = TIPO[p.tipo];
	if (!regra) return ['Escolha o tipo do post.'];
	const out: string[] = [];
	if (!p.cliente_id) out.push('Escolha o cliente.');
	else if (!p.conta_id || !conta) out.push('Escolha a conta do Instagram.');
	else if (conta.cliente_id !== p.cliente_id) out.push('A conta escolhida não é desse cliente.');
	out.push(...problemasDoConjunto(p.midias.length, p.tipo));
	p.midias.forEach((m, i) => {
		conferirMidia(m, p.tipo).bloqueios.forEach((b) => out.push(`Mídia ${i + 1}: ${b}`));
		const teto = problemaDoTeto(m.tamanhoBytes);
		if (teto) out.push(`Mídia ${i + 1}: ${teto}`);
	});
	if (regra.legenda) out.push(...problemasDaLegenda(p.legenda));
	out.push(...problemasDosColaboradores(p.colaboradores, p.tipo));
	if (regra.textoAlternativo && [...(p.texto_alternativo ?? '')].length > LIMITES.textoAlternativo)
		out.push(`O texto alternativo passa de ${LIMITES.textoAlternativo.toLocaleString('pt-BR')} caracteres.`);
	if (conta && (conta.status === 'desconectada' || conta.status === 'erro'))
		out.push(`@${conta.usuario} está desconectada: reconecte antes de agendar.`);
	return out;
}

/** O que vai gravado de cada mídia, como a regra do Instagram enxerga. */
export function infoDaMidia(m: Pick<PostMidia, 'tipo' | 'formato' | 'tamanho_bytes' | 'largura' | 'altura' | 'duracao_seg' | 'caminho_arquivo'>): InfoMidia {
	return {
		nome: m.caminho_arquivo,
		tipo: m.tipo,
		formato: m.formato ?? '',
		tamanhoBytes: m.tamanho_bytes ?? 0,
		largura: m.largura ?? 0,
		altura: m.altura ?? 0,
		duracaoSeg: m.duracao_seg
	};
}

export type AcaoDoPost = 'rascunho' | 'agendar' | 'publicar';

/**
 * Pode gravar com essa ação? Rascunho grava incompleto; agendar e publicar passam por tudo,
 * e agendar ainda confere o horário (nada no passado nem com menos de 5 minutos).
 */
export function problemasDaAcao(acao: AcaoDoPost, p: PostParaConferir, conta: ContaParaConferir | null | undefined, quando: Date | null, agora = new Date()): string[] {
	if (acao === 'rascunho') {
		if (!p.cliente_id) return ['Escolha o cliente.'];
		if (!p.conta_id || !conta) return ['Escolha a conta do Instagram.'];
		if (conta.cliente_id !== p.cliente_id) return ['A conta escolhida não é desse cliente.'];
		return [];
	}
	const out = problemasDoPost(p, conta);
	if (acao === 'agendar') {
		const h = problemaDoHorario(quando, agora);
		if (h) out.push(h);
	}
	return out;
}
