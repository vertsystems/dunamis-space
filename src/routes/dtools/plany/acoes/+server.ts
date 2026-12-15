// Plany — tudo o que grava: criar e editar post (um ou vários de uma vez), cancelar, publicar agora, remarcar,
// duplicar e adicionar conta simulada. A tela chama com JSON; aqui as regras do Instagram
// são conferidas de novo ($lib/plany/validar, as mesmas da tela) e a gravação vai para as
// funções do banco (migration 0114), que travam o que não pode falhar: edição em
// "Publicando", horário em cima da hora, conta de outro cliente. Tudo com o login de quem
// pede (RLS do módulo 'plany'); o histórico registra a pessoa.
import { json, error } from '@sveltejs/kit';
import { env as envPublic } from '$env/dynamic/public';
import type { SupabaseClient } from '@supabase/supabase-js';
import { exigirPermissao } from '$lib/server/permissao';
import { BUCKET, caminhoValido, urlPublica } from '$lib/plany/armazenamento';
import { LOTE_MAX, desdobrar } from '$lib/plany/lote';
import { FORMATO, LIMITES, formatoDoTipo, problemaDoHorario, type Formato } from '$lib/plany/regras';
import { infoDaMidia, problemasDaAcaoNoEnvio, problemasDoPost, type AcaoDoPost } from '$lib/plany/validar';
import type { PostMidia, TipoMidia, TipoPost } from '$lib/plany/tipos';
import type { RequestHandler } from './$types';

type Erro = { message: string; code?: string };

/** Erro do banco em português: os da função vêm com "PLANY: " na frente. */
function erroDoBanco(e: Erro): never {
	if (e.message.startsWith('PLANY: ')) error(400, e.message.slice(7));
	if (e.code === '23505') error(400, 'Essa conta já está cadastrada.');
	if (e.code === '23503') error(400, 'A conta escolhida não é desse cliente, ou foi removida.');
	if (e.code === '23514') error(400, 'Algum campo passou do limite do Instagram. Confira a legenda, os colaboradores e o texto alternativo.');
	if (e.code === '42501') error(403, 'Você não tem permissão para esta ação.');
	console.error('[plany] gravação', e.code, e.message);
	error(500, 'Não deu para gravar. Tente de novo em instantes.');
}

const texto = (v: unknown, max = 5000) => (typeof v === 'string' ? v.slice(0, max) : '');
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
const FORMATOS: Record<TipoMidia, string[]> = { imagem: ['image/jpeg'], video: ['video/mp4', 'video/quicktime'] };

function midiasDoCorpo(lista: unknown, base: string): Omit<PostMidia, 'post_id' | 'arquivo_apagado_em'>[] {
	if (!Array.isArray(lista)) error(400, 'Mídias inválidas.');
	if (lista.length > 20) error(400, 'Mídias demais.');
	return lista.map((m, i) => {
		const tipo: TipoMidia = m?.tipo === 'video' ? 'video' : 'imagem';
		const caminho = m?.caminho_arquivo;
		const mini = m?.miniatura_caminho ?? null;
		if (!caminhoValido(caminho) || (mini !== null && !caminhoValido(mini))) error(400, 'Arquivo de mídia inválido. Envie de novo.');
		const formato = texto(m?.formato, 40);
		if (!FORMATOS[tipo].includes(formato)) error(400, `Mídia ${i + 1}: formato que o Instagram não aceita.`);
		return {
			id: uuid(m?.id) ?? crypto.randomUUID(),
			ordem: i + 1,
			tipo,
			caminho_arquivo: caminho,
			url_publica: urlPublica(base, caminho),
			miniatura_caminho: mini,
			miniatura_url: mini ? urlPublica(base, mini) : null,
			largura: numero(m?.largura),
			altura: numero(m?.altura),
			duracao_seg: numero(m?.duracao_seg),
			tamanho_bytes: numero(m?.tamanho_bytes),
			formato
		};
	});
}

async function contaDe(supabase: SupabaseClient, id: string | null) {
	if (!id) return null;
	const { data } = await supabase.from('plany_contas').select('id, cliente_id, usuario, status').eq('id', id).maybeSingle();
	return data;
}

/** Uma data do pedido em UTC (ISO), ou null se não for data. */
const instante = (v: unknown) => (typeof v === 'string' && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

/**
 * Grava o envio do editor: um formato, as mídias e as datas. Ele pode virar vários posts
 * (um por story, um por data; a conta é de $lib/plany/lote), e todos entram juntos ou
 * nenhum (plany_salvar_lote). Editando, o primeiro atualiza o post aberto.
 */
async function salvar(supabase: SupabaseClient, corpo: Record<string, unknown>) {
	const base = envPublic.PUBLIC_SUPABASE_URL;
	const modo = corpo.modo as AcaoDoPost;
	if (!['rascunho', 'agendar', 'publicar'].includes(modo)) error(400, 'Ação desconhecida.');
	const id = corpo.id ? uuid(corpo.id) : null;
	if (corpo.id && !id) error(400, 'Post inválido.');
	const p = (corpo.post ?? {}) as Record<string, unknown>;
	// Aba aberta antes de 15/12/2026 ainda manda o tipo e uma data só, dentro do post.
	const formato = (typeof p.formato === 'string' ? p.formato : typeof p.tipo === 'string' ? formatoDoTipo(p.tipo as TipoPost) : '') as Formato;
	const regra = FORMATO[formato];
	if (!regra) error(400, 'Escolha o formato do post.');

	const pedidas = Array.isArray(corpo.datas) ? corpo.datas : [p.agendado_para];
	if (pedidas.length > LIMITES.datasMax) error(400, `Dá para gravar até ${LIMITES.datasMax} datas de uma vez.`);
	// Publicar agora não tem data (o banco marca a hora); rascunho guarda as que vierem certas.
	const datas = modo === 'publicar' ? [] : pedidas.map(instante).filter((d) => modo === 'agendar' || d !== null);

	const midias = midiasDoCorpo(corpo.midias, base);
	const capa = formato === 'reels' && caminhoValido(p.capa_caminho) ? p.capa_caminho : null;
	const comum = {
		cliente_id: uuid(p.cliente_id) ?? '',
		conta_id: uuid(p.conta_id) ?? '',
		legenda: regra.legenda ? texto(p.legenda, 5000) : '',
		colaboradores: regra.colaboradores && Array.isArray(p.colaboradores)
			? p.colaboradores.map((c) => texto(c, 40).trim().replace(/^@/, '')).filter(Boolean).slice(0, 10)
			: [],
		texto_alternativo: regra.textoAlternativo ? texto(p.texto_alternativo, 2000).trim() || null : null,
		capa_caminho: capa,
		capa_url: capa ? urlPublica(base, capa) : null,
		capa_momento_ms: formato === 'reels' ? numero(p.capa_momento_ms) : null,
		mostrar_no_feed: p.mostrar_no_feed !== false
	};

	const conta = await contaDe(supabase, comum.conta_id || null);
	const problemas = problemasDaAcaoNoEnvio(
		modo,
		{ ...comum, formato, midias: midias.map(infoDaMidia) },
		conta,
		datas.map((d) => (d ? new Date(d) : null))
	);
	if (problemas.length) error(400, problemas.join(' '));

	const posts = desdobrar(formato, midias, datas);
	if (posts.length > LOTE_MAX) error(400, `São ${posts.length} posts de uma vez. O limite é ${LOTE_MAX}: diminua as datas ou as mídias.`);
	const itens = posts.map((item, n) => ({
		post: { ...comum, tipo: item.tipo, agendado_para: item.agendado_para },
		// O mesmo arquivo serve a vários posts (cada data, como no Duplicar), mas a linha da
		// mídia é de um post só: fora do primeiro, cada uma ganha um id novo.
		midias: item.midias.map((m, i) => ({ ...m, ordem: i + 1, id: n === 0 ? m.id : crypto.randomUUID() })),
		atraso_min: item.atraso_min
	}));

	const { data, error: e } = await supabase.rpc('plany_salvar_lote', { p_id: id, p_acao: modo, p_itens: itens });
	if (e) erroDoBanco(e);
	const r = data as { ids: string[]; apagar: string[] };
	// Arquivos que saíram do post e não servem a mais nenhum: sai do bucket também. Se
	// falhar, a faxina diária (/api/plany/faxina) apaga depois.
	const apagar = (r.apagar ?? []).filter(caminhoValido);
	if (apagar.length) {
		const { error: e2 } = await supabase.storage.from(BUCKET).remove(apagar);
		if (e2) console.error('[plany] apagar mídias', e2.message);
	}
	return json({ ok: true, id: r.ids[0], ids: r.ids });
}

async function acaoNoPost(supabase: SupabaseClient, corpo: Record<string, unknown>) {
	const id = uuid(corpo.id);
	if (!id) error(400, 'Post inválido.');
	const acao = corpo.acao as 'cancelar' | 'publicar_agora' | 'remarcar' | 'duplicar';
	let para: string | null = null;

	if (acao === 'duplicar') {
		// A faxina apaga o arquivo 1 dia depois de publicado ($lib/plany/limpeza): a cópia
		// nasceria apontando para arquivo que não existe.
		const { data: semArquivo } = await supabase.from('plany_midias').select('id').eq('post_id', id).not('arquivo_apagado_em', 'is', null).limit(1);
		if (semArquivo?.length) error(400, 'Os arquivos deste post já saíram do dspace (1 dia depois da publicação). Não dá mais para duplicar: envie as mídias num post novo.');
	}
	if (acao === 'remarcar') {
		const quando = typeof corpo.para === 'string' ? new Date(corpo.para) : null;
		const h = problemaDoHorario(quando);
		if (h) error(400, h);
		para = quando!.toISOString();
	}
	if (acao === 'publicar_agora') {
		// Da fila sai rascunho também: confere tudo, como o "Publicar agora" do formulário.
		const { data: post } = await supabase.from('plany_posts').select('*, midias:plany_midias(*)').eq('id', id).maybeSingle();
		if (!post) error(404, 'Post não encontrado.');
		const conta = await contaDe(supabase, post.conta_id);
		const midias = ((post.midias ?? []) as PostMidia[]).sort((a, b) => a.ordem - b.ordem);
		const problemas = problemasDoPost({ ...post, tipo: post.tipo as TipoPost, midias: midias.map(infoDaMidia) }, conta);
		if (problemas.length) error(400, `Antes de publicar: ${problemas.join(' ')}`);
	}

	const { data, error: e } = await supabase.rpc('plany_acao', { p_id: id, p_acao: acao, p_para: para });
	if (e) erroDoBanco(e);
	return json({ ok: true, id: (data as { id: string }).id });
}

async function adicionarConta(supabase: SupabaseClient, corpo: Record<string, unknown>) {
	const clienteId = uuid(corpo.cliente_id);
	const usuario = texto(corpo.usuario, 40).trim().replace(/^@/, '');
	if (!clienteId) error(400, 'Escolha o cliente.');
	if (!/^[A-Za-z0-9._]{1,30}$/.test(usuario)) error(400, 'Digite o @ da conta: letras, números, ponto e sublinhado, até 30.');
	const { data: clientes } = await supabase.rpc('plany_clientes');
	const cliente = ((clientes ?? []) as { id: string; nome: string; logo_url: string | null; status: string }[]).find((c) => c.id === clienteId);
	if (!cliente) error(400, 'Cliente não encontrado.');
	if (cliente.status !== 'ativo') error(400, 'Só cliente ativo ganha conta nova.');
	const { data, error: e } = await supabase
		.from('plany_contas')
		.insert({ cliente_id: cliente.id, usuario, nome_exibicao: cliente.nome, foto_url: cliente.logo_url, modo: 'simulada', status: 'simulada' })
		.select('id')
		.single();
	if (e) {
		if (e.code === '23505') error(400, `@${usuario} já está cadastrada.`);
		erroDoBanco(e);
	}
	return json({ ok: true, id: data.id });
}

export const POST: RequestHandler = async ({ request, locals }) => {
	exigirPermissao(locals, 'plany', 'editar');
	const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
	if (!corpo || typeof corpo !== 'object') error(400, 'Pedido inválido.');
	switch (corpo.acao) {
		case 'salvar':
			return salvar(locals.supabase, corpo);
		case 'cancelar':
		case 'publicar_agora':
		case 'remarcar':
		case 'duplicar':
			return acaoNoPost(locals.supabase, corpo);
		case 'adicionar_conta':
			return adicionarConta(locals.supabase, corpo);
		default:
			error(400, 'Ação desconhecida.');
	}
};
