// Plany — a conferência do post inteiro, a mesma na tela (antes de agendar) e no servidor
// (antes de gravar). As regras de cada parte estão em regras.ts; aqui elas se juntam.

import {
	FORMATO,
	LIMITES,
	TIPO,
	conferirMidia,
	problemaDoHorario,
	problemasDaLegenda,
	problemasDaQuantidade,
	problemasDoConjunto,
	problemasDosColaboradores,
	tipoDaMidia,
	tipoDoFormato,
	type Formato,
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

/** O que as duas conferências (a do post gravado e a do envio) têm em comum. */
function conferir(
	p: Omit<PostParaConferir, 'tipo'>,
	conta: ContaParaConferir | null | undefined,
	regra: { legenda: boolean; textoAlternativo: boolean },
	quantidade: string[],
	tipoDe: (m: InfoMidia) => TipoPost,
	tipoDoPost: TipoPost
): string[] {
	const out: string[] = [];
	if (!p.cliente_id) out.push('Escolha o cliente.');
	else if (!p.conta_id || !conta) out.push('Escolha a conta do Instagram.');
	else if (conta.cliente_id !== p.cliente_id) out.push('A conta escolhida não é desse cliente.');
	out.push(...quantidade);
	p.midias.forEach((m, i) => {
		conferirMidia(m, tipoDe(m)).bloqueios.forEach((b) => out.push(`Mídia ${i + 1}: ${b}`));
		const teto = problemaDoTeto(m.tamanhoBytes);
		if (teto) out.push(`Mídia ${i + 1}: ${teto}`);
	});
	if (regra.legenda) out.push(...problemasDaLegenda(p.legenda));
	out.push(...problemasDosColaboradores(p.colaboradores, tipoDoPost));
	if (regra.textoAlternativo && [...(p.texto_alternativo ?? '')].length > LIMITES.textoAlternativo)
		out.push(`O texto alternativo passa de ${LIMITES.textoAlternativo.toLocaleString('pt-BR')} caracteres.`);
	if (conta && (conta.status === 'desconectada' || conta.status === 'erro'))
		out.push(`@${conta.usuario} está desconectada: reconecte antes de agendar.`);
	return out;
}

/**
 * Tudo o que impede de publicar um post JÁ gravado, em português, na ordem do formulário
 * (a fila mandando um rascunho sair agora). O envio do editor passa por problemasDoEnvio.
 */
export function problemasDoPost(p: PostParaConferir, conta: ContaParaConferir | null | undefined): string[] {
	const regra = TIPO[p.tipo];
	if (!regra) return ['Escolha o tipo do post.'];
	return conferir(p, conta, regra, problemasDoConjunto(p.midias.length, p.tipo), () => p.tipo, p.tipo);
}

/** O que o editor manda: o formato no lugar do tipo, que sai das mídias (ver regras.ts). */
export type EnvioParaConferir = Omit<PostParaConferir, 'tipo'> & { formato: Formato };

/** Tudo o que impede de agendar ou publicar o envio, em português, na ordem do formulário. */
export function problemasDoEnvio(e: EnvioParaConferir, conta: ContaParaConferir | null | undefined): string[] {
	const regra = FORMATO[e.formato];
	if (!regra) return ['Escolha o formato do post.'];
	const tipos = e.midias.map((m) => m.tipo);
	return conferir(e, conta, regra, problemasDaQuantidade(tipos, e.formato), (m) => tipoDaMidia(e.formato, m.tipo, tipos), tipoDoFormato(e.formato, tipos));
}

/**
 * As datas de um agendamento: ao menos uma, nenhuma no passado nem em cima da hora,
 * nenhuma repetida. Com mais de uma, a mensagem diz de qual está falando.
 */
export function problemasDasDatas(datas: (Date | null)[], agora = new Date()): string[] {
	if (!datas.length) return ['Escolha a data e a hora da publicação.'];
	if (datas.length > LIMITES.datasMax) return [`São ${datas.length} datas. Dá para agendar até ${LIMITES.datasMax} de uma vez.`];
	const out: string[] = [];
	const vistas = new Map<number, number>();
	datas.forEach((d, i) => {
		const h = problemaDoHorario(d, agora);
		if (h) return out.push(datas.length > 1 ? `Data ${i + 1}: ${h}` : h);
		const igual = vistas.get(d!.getTime());
		if (igual !== undefined) out.push(`A data ${i + 1} repete a data ${igual + 1}.`);
		else vistas.set(d!.getTime(), i);
	});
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

/**
 * O mesmo, para o envio do editor: rascunho grava incompleto; agendar confere todas as
 * datas; publicar agora não olha data nenhuma.
 */
export function problemasDaAcaoNoEnvio(
	acao: AcaoDoPost,
	e: EnvioParaConferir,
	conta: ContaParaConferir | null | undefined,
	datas: (Date | null)[],
	agora = new Date()
): string[] {
	if (acao === 'rascunho') {
		if (!e.cliente_id) return ['Escolha o cliente.'];
		if (!e.conta_id || !conta) return ['Escolha a conta do Instagram.'];
		if (conta.cliente_id !== e.cliente_id) return ['A conta escolhida não é desse cliente.'];
		if (datas.length > LIMITES.datasMax) return [`São ${datas.length} datas. Dá para gravar até ${LIMITES.datasMax} de uma vez.`];
		return [];
	}
	const out = problemasDoEnvio(e, conta);
	if (acao === 'agendar') out.push(...problemasDasDatas(datas, agora));
	return out;
}
