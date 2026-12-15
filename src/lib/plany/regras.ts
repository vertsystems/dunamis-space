// Plany — as regras do Instagram que o painel confere na hora do cadastro (roteiro de
// 30/11/2026, "Regras do Instagram que o painel valida"). O que o Instagram recusaria na
// publicação aparece para a equipe na tela, e não às 3 da manhã no robô.
// Horário: gravado em UTC, mostrado em Brasília.

import type { BadgeTone } from '$lib/components/ui';
import type { StatusConta, StatusPost, TipoMidia, TipoPost } from './tipos';

export const FUSO = 'America/Sao_Paulo';

export const LIMITES = {
	legenda: 2200,
	hashtags: 30,
	mencoes: 20,
	colaboradores: 3,
	textoAlternativo: 1000,
	carrosselMin: 2,
	carrosselMax: 10,
	/** Stories enviados de uma vez: cada um vira um post, um por minuto, na ordem. */
	storiesMax: 10,
	/** Datas em que o mesmo conteúdo pode ser agendado de uma vez. */
	datasMax: 20,
	antecedenciaMinutos: 5
} as const;

// ------------------------------------------------------------------ tipos de post

export type RegraTipo = {
	id: TipoPost;
	rotulo: string;
	/** As mídias que esse tipo aceita. */
	aceita: TipoMidia[];
	legenda: boolean;
	colaboradores: boolean;
	textoAlternativo: boolean;
	maxItens: number;
};

export const TIPOS: RegraTipo[] = [
	{ id: 'feed_foto', rotulo: 'Feed', aceita: ['imagem'], legenda: true, colaboradores: true, textoAlternativo: true, maxItens: 1 },
	{ id: 'carrossel', rotulo: 'Carrossel', aceita: ['imagem', 'video'], legenda: true, colaboradores: true, textoAlternativo: true, maxItens: LIMITES.carrosselMax },
	{ id: 'reels', rotulo: 'Reels', aceita: ['video'], legenda: true, colaboradores: true, textoAlternativo: false, maxItens: 1 },
	{ id: 'story_foto', rotulo: 'Story', aceita: ['imagem'], legenda: false, colaboradores: false, textoAlternativo: false, maxItens: 1 },
	{ id: 'story_video', rotulo: 'Story', aceita: ['video'], legenda: false, colaboradores: false, textoAlternativo: false, maxItens: 1 }
];

export const TIPO: Record<TipoPost, RegraTipo> = Object.fromEntries(TIPOS.map((t) => [t.id, t])) as Record<TipoPost, RegraTipo>;

// ------------------------------------------------------------------ formatos
//
// O que a pessoa escolhe na tela são três formatos (pedido do Bruno, 15/12/2026). O tipo
// do post, que é o que o banco guarda e o Instagram publica, sai do formato e das mídias:
//
//   Feed   1 foto → feed_foto; 2 a 10 fotos e vídeos → carrossel
//   Reels  1 vídeo → reels
//   Story  até 10 fotos e vídeos de uma vez; CADA UM vira um post (story_foto ou
//          story_video), porque o Instagram publica story um a um. Saem na ordem da lista,
//          um por minuto (ver lote.ts)

export type Formato = 'feed' | 'reels' | 'story';

export type RegraFormato = {
	id: Formato;
	rotulo: string;
	aceita: TipoMidia[];
	legenda: boolean;
	colaboradores: boolean;
	textoAlternativo: boolean;
	maxItens: number;
};

export const FORMATOS: RegraFormato[] = [
	{ id: 'feed', rotulo: 'Feed', aceita: ['imagem', 'video'], legenda: true, colaboradores: true, textoAlternativo: true, maxItens: LIMITES.carrosselMax },
	{ id: 'reels', rotulo: 'Reels', aceita: ['video'], legenda: true, colaboradores: true, textoAlternativo: false, maxItens: 1 },
	{ id: 'story', rotulo: 'Story', aceita: ['imagem', 'video'], legenda: false, colaboradores: false, textoAlternativo: false, maxItens: LIMITES.storiesMax }
];

export const FORMATO: Record<Formato, RegraFormato> = Object.fromEntries(FORMATOS.map((f) => [f.id, f])) as Record<Formato, RegraFormato>;

export const formatoDoTipo = (tipo: TipoPost): Formato => (tipo === 'reels' ? 'reels' : tipo === 'feed_foto' || tipo === 'carrossel' ? 'feed' : 'story');

/**
 * O tipo do post que sai de um formato e das mídias escolhidas. No Story é o do primeiro
 * item (cada story é um post: o de cada mídia sai por tipoDaMidia).
 * Um vídeo sozinho no feed conta como carrossel: a conferência do vídeo vale, e quem
 * reclama é a quantidade (problemasDaQuantidade), que manda usar Reels.
 */
export function tipoDoFormato(formato: Formato, midias: TipoMidia[]): TipoPost {
	if (formato === 'reels') return 'reels';
	if (formato === 'story') return midias[0] === 'video' ? 'story_video' : 'story_foto';
	return midias.length > 1 || midias[0] === 'video' ? 'carrossel' : 'feed_foto';
}

/** O tipo do post em que esta mídia vai sair. */
export function tipoDaMidia(formato: Formato, midia: TipoMidia, todas: TipoMidia[]): TipoPost {
	if (formato === 'story') return midia === 'video' ? 'story_video' : 'story_foto';
	return tipoDoFormato(formato, todas);
}

/** A quantidade e a mistura de mídias certas para o formato. */
export function problemasDaQuantidade(midias: TipoMidia[], formato: Formato): string[] {
	const n = midias.length;
	if (n === 0) return ['Adicione a mídia do post.'];
	if (formato === 'reels') return n > 1 ? ['Reels leva um vídeo só.'] : [];
	if (formato === 'story') {
		return n > LIMITES.storiesMax ? [`São ${n} stories. Dá para enviar até ${LIMITES.storiesMax} por vez: tire ${n - LIMITES.storiesMax}.`] : [];
	}
	if (n > LIMITES.carrosselMax) return [`São ${n} itens. O feed aceita até ${LIMITES.carrosselMax} por post: tire ${n - LIMITES.carrosselMax}.`];
	if (n === 1 && midias[0] === 'video')
		return ['Um vídeo sozinho sai como Reels: escolha Reels. No Feed ele só entra junto de outras mídias, como carrossel.'];
	return [];
}

// ------------------------------------------------------------------ status

export const STATUS_POST: Record<StatusPost, { rotulo: string; tom: BadgeTone; cor: string }> = {
	rascunho: { rotulo: 'Rascunho', tom: 'neutral', cor: '#98a2b3' },
	agendado: { rotulo: 'Agendado', tom: 'brand', cor: 'var(--color-brand)' },
	publicando: { rotulo: 'Publicando', tom: 'warning', cor: '#f79009' },
	publicado: { rotulo: 'Publicado', tom: 'success', cor: '#17b26a' },
	erro: { rotulo: 'Erro', tom: 'danger', cor: '#f04438' },
	cancelado: { rotulo: 'Cancelado', tom: 'neutral', cor: '#d0d5dd' }
};

export const STATUS_CONTA: Record<StatusConta, { rotulo: string; tom: BadgeTone }> = {
	simulada: { rotulo: 'Simulada', tom: 'info' },
	conectada: { rotulo: 'Conectada', tom: 'success' },
	expirando: { rotulo: 'Expirando', tom: 'warning' },
	desconectada: { rotulo: 'Desconectada', tom: 'danger' },
	erro: { rotulo: 'Erro', tom: 'danger' }
};

/** Só antes de o robô pegar o post: em "Publicando" a edição fica travada. */
export const podeEditar = (status: StatusPost) => status === 'rascunho' || status === 'agendado' || status === 'erro';

/** Quantos dias faltam para a chave vencer; null sem chave. Alerta abaixo de 10. */
export function diasParaVencer(expiraEm: string | null, agora: Date = new Date()) {
	if (!expiraEm) return null;
	return Math.floor((new Date(expiraEm).getTime() - agora.getTime()) / 86_400_000);
}

// ------------------------------------------------------------------ legenda

const HASHTAG = /(^|[^\p{L}\p{N}_&])#[\p{L}\p{N}_]+/gu;
const MENCAO = /(^|[^\p{L}\p{N}_.@])@[A-Za-z0-9._]+/gu;

/** Caracteres (contando emoji como um), hashtags e menções, como o Instagram conta. */
export function contarLegenda(texto: string) {
	return {
		caracteres: [...texto].length,
		hashtags: texto.match(HASHTAG)?.length ?? 0,
		mencoes: texto.match(MENCAO)?.length ?? 0
	};
}

export function problemasDaLegenda(texto: string): string[] {
	const c = contarLegenda(texto);
	const p: string[] = [];
	if (c.caracteres > LIMITES.legenda)
		p.push(`A legenda tem ${c.caracteres.toLocaleString('pt-BR')} caracteres. O Instagram aceita até ${LIMITES.legenda.toLocaleString('pt-BR')}.`);
	if (c.hashtags > LIMITES.hashtags) p.push(`São ${c.hashtags} hashtags. O Instagram aceita até ${LIMITES.hashtags}.`);
	if (c.mencoes > LIMITES.mencoes) p.push(`São ${c.mencoes} menções (@). O Instagram aceita até ${LIMITES.mencoes}.`);
	return p;
}

/** Colaboradores: até 3, só fora de Stories, cada um um @ válido. */
export function problemasDosColaboradores(lista: string[], tipo: TipoPost): string[] {
	const usados = lista.map((c) => c.trim()).filter(Boolean);
	if (!usados.length) return [];
	if (!TIPO[tipo].colaboradores) return ['Stories não aceitam colaboradores.'];
	const p: string[] = [];
	if (usados.length > LIMITES.colaboradores) p.push(`Até ${LIMITES.colaboradores} colaboradores por post.`);
	const invalidos = usados.filter((c) => !/^@?[A-Za-z0-9._]{1,30}$/.test(c));
	if (invalidos.length) p.push(`Confira o @: ${invalidos.join(', ')}.`);
	return p;
}

// ------------------------------------------------------------------ horário

/** null se pode agendar; senão o motivo. Nada no passado nem com menos de 5 minutos. */
export function problemaDoHorario(quando: Date | null, agora: Date = new Date()): string | null {
	if (!quando || isNaN(quando.getTime())) return 'Escolha a data e a hora da publicação.';
	const minutos = (quando.getTime() - agora.getTime()) / 60_000;
	if (minutos < 0) return 'Esse horário já passou.';
	if (minutos < LIMITES.antecedenciaMinutos)
		return `Agende com pelo menos ${LIMITES.antecedenciaMinutos} minutos de antecedência. Para sair agora, use "Publicar agora".`;
	return null;
}

const PARTES = new Intl.DateTimeFormat('en-CA', {
	timeZone: FUSO,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23'
});

function partesEmBrasilia(d: Date) {
	const p = Object.fromEntries(PARTES.formatToParts(d).map((x) => [x.type, x.value]));
	return { dia: `${p.year}-${p.month}-${p.day}`, hora: `${p.hour}:${p.minute}` };
}

/** "2026-12-01" do instante, no horário de Brasília. */
export const diaEmBrasilia = (iso: string | Date) => partesEmBrasilia(new Date(iso)).dia;
/** "14:30" do instante, no horário de Brasília. */
export const horaEmBrasilia = (iso: string | Date) => partesEmBrasilia(new Date(iso)).hora;

/**
 * O instante (UTC) de um dia e hora de Brasília, como vêm dos campos de data e hora.
 * Calcula o fuso pela própria data, sem supor -03:00.
 */
export function deBrasilia(dia: string, hora: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dia);
	const h = /^(\d{2}):(\d{2})$/.exec(hora);
	if (!m || !h) return null;
	const comoUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +h[1], +h[2]);
	const visto = partesEmBrasilia(new Date(comoUtc));
	const [vd, vh] = [visto.dia.split('-').map(Number), visto.hora.split(':').map(Number)];
	const deslocamento = Date.UTC(vd[0], vd[1] - 1, vd[2], vh[0], vh[1]) - comoUtc;
	return new Date(comoUtc - deslocamento);
}

const DATA_HORA = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const DATA_LONGA = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** "seg., 01/12, 14:30" no horário de Brasília. */
export const dataHoraCurta = (iso: string) => DATA_HORA.format(new Date(iso));
/** "01/12/2026, 14:30" no horário de Brasília. */
export const dataHoraLonga = (iso: string) => DATA_LONGA.format(new Date(iso));

// ------------------------------------------------------------------ mídias

export type InfoMidia = {
	nome: string;
	tipo: TipoMidia;
	/** mime do arquivo (image/png, video/mp4…) */
	formato: string;
	tamanhoBytes: number;
	largura: number;
	altura: number;
	duracaoSeg?: number | null;
};

export type ConferenciaMidia = {
	/** Impede de agendar. */
	bloqueios: string[];
	/** Só avisa. */
	avisos: string[];
	/** Foto de feed fora da proporção: oferecer recorte em 4:5, 1:1 ou 1,91:1. */
	recortar: boolean;
};

const MB = 1024 * 1024;
/** Fotos: o painel converte para JPEG sRGB no upload; estes são os formatos que ele sabe abrir. */
export const FOTOS_ACEITAS = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
export const VIDEOS_ACEITOS = ['video/mp4', 'video/quicktime'];

export const RECORTES = [
	{ id: '4:5', rotulo: 'Vertical 4:5', proporcao: 4 / 5 },
	{ id: '1:1', rotulo: 'Quadrado 1:1', proporcao: 1 },
	{ id: '1.91:1', rotulo: 'Horizontal 1,91:1', proporcao: 1.91 }
] as const;

const FEED_MIN = 4 / 5;
const FEED_MAX = 1.91;
const VERTICAL_9_16 = 9 / 16;
/** Folga de arredondamento: 1080x1350 dá 0,8 certinho, mas 1079x1350 também é 4:5. */
const FOLGA = 0.01;

const segundos = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${Math.round(s % 60)} s` : ''}` : `${Math.round(s)} s`);

/** A proporção legível: 1080x1350 → "4:5"; 1080x1920 → "9:16". */
export function nomeDaProporcao(largura: number, altura: number) {
	const r = largura / altura;
	const conhecidas: [string, number][] = [['4:5', 0.8], ['1:1', 1], ['1,91:1', 1.91], ['9:16', VERTICAL_9_16], ['16:9', 16 / 9], ['3:4', 0.75], ['4:3', 4 / 3], ['2:3', 2 / 3]];
	const perto = conhecidas.find(([, v]) => Math.abs(v - r) <= FOLGA);
	return perto ? perto[0] : r.toFixed(2).replace('.', ',') + ':1';
}

function conferirFotoDeFeed(m: InfoMidia, c: ConferenciaMidia) {
	const r = m.largura / m.altura;
	if (r < FEED_MIN - FOLGA || r > FEED_MAX + FOLGA) {
		c.bloqueios.push(
			`Foto em ${nomeDaProporcao(m.largura, m.altura)} não entra no feed: o Instagram aceita de 4:5 (vertical) a 1,91:1 (horizontal). Recorte a foto.`
		);
		c.recortar = true;
	}
	if (m.largura < 320) c.bloqueios.push(`A foto tem ${m.largura} px de largura. O mínimo é 320 px.`);
	// acima de 1440 px o painel reduz no upload: não é problema
}

function conferirVideo(m: InfoMidia, c: ConferenciaMidia, maxMb: number, minSeg: number, maxSeg: number, nome: string) {
	if (!VIDEOS_ACEITOS.includes(m.formato)) c.bloqueios.push(`O vídeo precisa ser MP4 ou MOV.`);
	if (m.tamanhoBytes > maxMb * MB) c.bloqueios.push(`O vídeo tem ${Math.round(m.tamanhoBytes / MB)} MB. ${nome} aceita até ${maxMb} MB.`);
	const d = m.duracaoSeg ?? 0;
	if (d && d < minSeg) c.bloqueios.push(`O vídeo tem ${segundos(d)}. ${nome} precisa de pelo menos ${minSeg} s.`);
	if (d > maxSeg) c.bloqueios.push(`O vídeo tem ${segundos(d)}. ${nome} aceita até ${segundos(maxSeg)}.`);
	if (m.largura > 1920) c.avisos.push('O vídeo passa de 1920 px de largura: o Instagram pode recusar.');
}

/** Confere um arquivo para o tipo de post escolhido. */
export function conferirMidia(m: InfoMidia, tipo: TipoPost): ConferenciaMidia {
	const c: ConferenciaMidia = { bloqueios: [], avisos: [], recortar: false };
	if (!TIPO[tipo].aceita.includes(m.tipo)) {
		c.bloqueios.push(m.tipo === 'video' ? `${TIPO[tipo].rotulo} é só com foto.` : `${TIPO[tipo].rotulo} é só com vídeo.`);
		return c;
	}
	if (m.tipo === 'imagem') {
		if (!FOTOS_ACEITAS.includes(m.formato)) {
			c.bloqueios.push('A foto precisa ser JPEG, PNG, WebP ou HEIC.');
			return c;
		}
		// PNG, WebP e HEIC viram JPEG sRGB no upload; o limite de 8 MB vale para o JPEG que sobe
		if (m.formato === 'image/jpeg' && m.tamanhoBytes > 8 * MB)
			c.bloqueios.push(`A foto tem ${Math.round(m.tamanhoBytes / MB)} MB. O Instagram aceita até 8 MB.`);
		if (tipo === 'feed_foto' || tipo === 'carrossel') conferirFotoDeFeed(m, c);
		if (tipo === 'story_foto' && Math.abs(m.largura / m.altura - VERTICAL_9_16) > FOLGA)
			c.avisos.push(`Story fica melhor em 9:16 (vertical). Esta foto é ${nomeDaProporcao(m.largura, m.altura)}: vai aparecer com faixas.`);
		return c;
	}
	if (tipo === 'story_video') conferirVideo(m, c, 100, 3, 60, 'Story');
	else conferirVideo(m, c, 300, 3, 15 * 60, tipo === 'reels' ? 'Reels' : 'Vídeo de carrossel');
	if ((tipo === 'reels' || tipo === 'story_video') && Math.abs(m.largura / m.altura - VERTICAL_9_16) > FOLGA)
		c.avisos.push(`${tipo === 'reels' ? 'Reels' : 'Story'} fica melhor em 9:16 (vertical). Este vídeo é ${nomeDaProporcao(m.largura, m.altura)}.`);
	return c;
}

/**
 * O conjunto: quantidade certa para o tipo de um post JÁ gravado (a fila publicando um
 * rascunho antigo). No editor quem confere é problemasDaQuantidade, pelo formato.
 */
export function problemasDoConjunto(quantidade: number, tipo: TipoPost): string[] {
	if (quantidade === 0) return ['Adicione a mídia do post.'];
	if (tipo === 'carrossel') {
		if (quantidade < LIMITES.carrosselMin) return [`Carrossel precisa de pelo menos ${LIMITES.carrosselMin} itens.`];
		if (quantidade > LIMITES.carrosselMax)
			return [`São ${quantidade} itens. O carrossel aceita até ${LIMITES.carrosselMax}: tire ${quantidade - LIMITES.carrosselMax}.`];
		return [];
	}
	return quantidade > 1 ? [`${TIPO[tipo].rotulo} leva uma mídia só.`] : [];
}

/**
 * O nome do arquivo no armazenamento: o id e a extensão, sem acento nem espaço. O Instagram
 * baixa a mídia por um link público, e nome com caractere especial dá erro.
 */
export function nomeDoArquivo(id: string, formato: string) {
	const ext = formato === 'video/quicktime' ? 'mov' : formato === 'video/mp4' ? 'mp4' : 'jpg';
	return `${id.replace(/[^A-Za-z0-9-]/g, '')}.${ext}`;
}

// ------------------------------------------------------------------ calendário

const DIA_MS = 86_400_000;
/** Dia "AAAA-MM-DD" mais n dias (conta em UTC ao meio-dia, sem fuso no meio). */
export function somarDias(dia: string, n: number) {
	const [a, m, d] = dia.split('-').map(Number);
	return new Date(Date.UTC(a, m - 1, d, 12) + n * DIA_MS).toISOString().slice(0, 10);
}

/** Segunda-feira da semana do dia. */
export function inicioDaSemana(dia: string) {
	const [a, m, d] = dia.split('-').map(Number);
	const semana = new Date(Date.UTC(a, m - 1, d, 12)).getUTCDay(); // 0 = domingo
	return somarDias(dia, -((semana + 6) % 7));
}

/** As semanas (segunda a domingo) que cobrem o mês do dia. */
export function semanasDoMes(dia: string): string[][] {
	const primeiro = dia.slice(0, 8) + '01';
	const mes = dia.slice(0, 7);
	const semanas: string[][] = [];
	for (let inicio = inicioDaSemana(primeiro); ; inicio = somarDias(inicio, 7)) {
		const semana = Array.from({ length: 7 }, (_, i) => somarDias(inicio, i));
		if (!semana.some((d) => d.startsWith(mes))) break;
		semanas.push(semana);
	}
	return semanas;
}

export const diasDaSemana = (dia: string) => Array.from({ length: 7 }, (_, i) => somarDias(inicioDaSemana(dia), i));

const NOME_MES = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
export const nomeDoMes = (dia: string) => {
	const t = NOME_MES.format(new Date(dia.slice(0, 8) + '15T12:00:00Z'));
	return t.charAt(0).toUpperCase() + t.slice(1);
};
