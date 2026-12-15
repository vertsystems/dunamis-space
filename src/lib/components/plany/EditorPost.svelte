<script lang="ts">
	// Criar / Editar post do Plany (roteiro, tela 3). Cliente e conta, formato, mídias (com a
	// conferência das regras do Instagram na hora), legenda com contadores, opções avançadas,
	// data e hora em Brasília e a prévia ao lado. Um post agendado pode ser editado até o robô
	// começar a publicar: em "Publicando" a edição trava (a trava de verdade está no banco).
	//
	// Formato, e não tipo (pedido do Bruno, 15/12/2026): a pessoa escolhe Feed, Reels ou
	// Story, e o tipo do post sai das mídias. No Feed, 1 foto é post único e 2 ou mais viram
	// carrossel. No Story entram até 10 fotos e vídeos, e cada um vira um post. As datas são
	// uma lista: o mesmo conteúdo sai em cada uma. Um envio pode, então, gravar vários posts
	// ($lib/plany/lote); editando, o primeiro atualiza o post aberto e os outros nascem novos.
	//
	// Mídias: o arquivo fica no aparelho até gravar. Ao gravar, cada foto nova vira JPEG
	// (recortada e reduzida, $lib/plany/preparar), cada vídeo novo é comprimido no próprio
	// navegador ($lib/plany/comprimirVideo; se não der, sobe como veio), e tudo vai com uma
	// miniatura direto para o bucket, com o andamento na tela. Se a gravação falhar, o
	// que subiu nesta tentativa é apagado. Os File ficam num Map fora do estado reativo, como
	// no ARQx: o estado só guarda o que a tela mostra.
	import { beforeNavigate, goto } from '$app/navigation';
	import { env } from '$env/dynamic/public';
	import { onDestroy, onMount } from 'svelte';
	import {
		ArrowDown,
		ArrowUp,
		Ban,
		CalendarPlus,
		ChevronDown,
		Copy,
		ExternalLink,
		GripVertical,
		History,
		ImagePlus,
		Info,
		Lock,
		Trash2,
		Upload,
		TriangleAlert
	} from '@lucide/svelte';
	import { plany, type AcaoDoPost, type MidiaParaGravar } from '$lib/plany/estado.svelte';
	import {
		FORMATO,
		FORMATOS,
		FOTOS_ACEITAS,
		LIMITES,
		RECORTES,
		STATUS_POST,
		VIDEOS_ACEITOS,
		conferirMidia,
		contarLegenda,
		deBrasilia,
		diaEmBrasilia,
		formatoDoTipo,
		horaEmBrasilia,
		nomeDaProporcao,
		podeEditar,
		problemaDoHorario,
		problemasDaLegenda,
		problemasDaQuantidade,
		problemasDosColaboradores,
		somarDias,
		tipoDaMidia,
		tipoDoFormato,
		type ConferenciaMidia,
		type Formato,
		type InfoMidia
	} from '$lib/plany/regras';
	import { quantosPosts } from '$lib/plany/lote';
	import { BUCKET, TETO_DO_BUCKET, caminhoDaCapa, caminhoDaMiniatura, medidasDaFoto, problemaDoTeto } from '$lib/plany/armazenamento';
	import { enviarArquivo, medirVideo, miniaturaDaFoto, prepararFoto, quadroDoVideo, type Envio } from '$lib/plany/preparar';
	import { podeDuplicar } from '$lib/plany/limpeza';
	import { alvoDoVideo, comprimirVideo, podeComprimirVideo, type AlvoDoVideo } from '$lib/plany/comprimirVideo';
	import { problemasDaAcaoNoEnvio, problemasDasDatas } from '$lib/plany/validar';
	import type { TipoMidia, TipoPost } from '$lib/plany/tipos';
	import { Badge, Button, Input, Select, Textarea } from '$lib/components/ui';
	import { toast } from '$lib/toast.svelte';
	import { ICONE_DO_FORMATO } from './icones';
	import PreviaInstagram from './PreviaInstagram.svelte';

	let {
		postId = null,
		dataInicial = null,
		clienteInicial = null,
		base = '/dtools/plany'
	}: { postId?: string | null; dataInicial?: string | null; clienteInicial?: string | null; base?: string } = $props();

	// svelte-ignore state_referenced_locally
	const original = postId ? plany.post(postId) : undefined;
	const soVer = !plany.podeEditar;
	const travado = soVer || (original ? !podeEditar(original.status) : false);
	/** Publicado há mais de 1 dia: os arquivos saíram do dspace e só as miniaturas ficaram. */
	const semArquivos = original ? !podeDuplicar(original) : false;

	type Item = {
		id: string;
		ordem: number;
		tipo: TipoMidia;
		/** Já gravada: o que está no bucket. Nova: null até subir. */
		caminho_arquivo: string | null;
		url_publica: string | null;
		miniatura_caminho: string | null;
		miniatura_url: string | null;
		largura: number | null;
		altura: number | null;
		duracao_seg: number | null;
		tamanho_bytes: number | null;
		formato: string | null;
		nome: string;
		/** Nova: endereço local do arquivo, para a miniatura e a prévia. */
		urlLocal: string | null;
		/** Nova: o navegador conseguiu abrir para medir. */
		legivel: boolean;
		/** Nova foto de feed fora da proporção: o recorte escolhido (largura/altura). */
		recorte: number | null;
		/** Já publicada há mais de 1 dia: a faxina apagou o arquivo, só a miniatura ficou. */
		arquivo_apagado_em?: string | null;
	};

	/** Os arquivos novos, pelo id do item. Fora do estado reativo. */
	const arquivos = new Map<string, File>();
	const novo = (i: Item) => arquivos.has(i.id);

	// ------------------------------------------------------------ campos
	// svelte-ignore state_referenced_locally
	let cliente = $state(original?.cliente_id ?? clienteInicial ?? '');
	let contaId = $state(original?.conta_id ?? '');
	let formato = $state<Formato>(original ? formatoDoTipo(original.tipo) : 'feed');
	let legenda = $state(original?.legenda ?? '');
	let colaboradores = $state((original?.colaboradores ?? []).map((c) => `@${c.replace(/^@/, '')}`).join(', '));
	let textoAlt = $state(original?.texto_alternativo ?? '');
	let capaSeg = $state(original?.capa_momento_ms ? original.capa_momento_ms / 1000 : 0);
	let mostrarNoFeed = $state(original?.mostrar_no_feed ?? true);
	let avancado = $state(false);
	const amanha = somarDias(diaEmBrasilia(new Date()), 1);
	// As datas do agendamento: o mesmo conteúdo sai em cada uma.
	// svelte-ignore state_referenced_locally
	let datas = $state<{ dia: string; hora: string }[]>([
		{
			dia: original?.agendado_para ? diaEmBrasilia(original.agendado_para) : (dataInicial ?? amanha),
			hora: original?.agendado_para ? horaEmBrasilia(original.agendado_para) : '18:00'
		}
	]);
	let itens = $state<Item[]>(
		(original?.midias ?? []).map((m) => ({
			...m,
			// a linha de baixo já diz se é foto ou vídeo; o nome curto cabe no celular
			nome: m.tipo === 'video' ? 'Já enviado' : 'Já enviada',
			urlLocal: null,
			legivel: true,
			recorte: null
		}))
	);
	// capa própria do Reels: a que já está gravada ou uma nova, que sobe ao gravar
	let capaGravada = $state<{ caminho: string; url: string } | null>(
		original?.capa_caminho && original.capa_url ? { caminho: original.capa_caminho, url: original.capa_url } : null
	);
	let capaNova = $state<{ nome: string; urlLocal: string } | null>(null);
	let capaArquivo: File | null = null;

	let tentou = $state(false);
	let arrastado = $state<number | null>(null);
	let salvando = $state(false);
	let etapa = $state<string | null>(null);
	let andamento = $state<number | null>(null);

	const contasDoCliente = $derived(plany.contas.filter((c) => c.cliente_id === cliente));
	const conta = $derived(plany.conta(contaId));
	const regra = $derived(FORMATO[formato]);
	const tiposDasMidias = $derived(itens.map((i) => i.tipo));
	/** O tipo do post que sai (no Story, o do primeiro: cada mídia é um post). */
	const tipo = $derived(tipoDoFormato(formato, tiposDasMidias));
	/** O tipo do post em que esta mídia vai sair. */
	const tipoDe = (i: Item): TipoPost => tipoDaMidia(formato, i.tipo, tiposDasMidias);
	/** Feed e Story levam várias mídias, e aí a ordem importa. */
	const ordenavel = $derived(regra.maxItens > 1 && itens.length > 1);

	// conta escolhida tem de ser do cliente; com uma só, já vem escolhida
	$effect(() => {
		if (contaId && !contasDoCliente.some((c) => c.id === contaId)) contaId = '';
		if (!contaId && contasDoCliente.length === 1) contaId = contasDoCliente[0].id;
	});

	// ------------------------------------------------------------ mídias
	/** O recorte só vale para foto de feed e de carrossel. */
	const recorteDe = (i: Item) => (formato === 'feed' ? i.recorte : null);

	/** Este navegador sabe comprimir vídeo? Descobre ao abrir; até lá, conta como não. */
	let comprime = $state(false);
	onMount(() => void podeComprimirVideo().then((sabe) => (comprime = sabe)));

	/**
	 * Como o vídeo novo vai ser comprimido antes de subir. null para foto, vídeo já gravado,
	 * vídeo que o navegador não mediu ou navegador sem o codificador: aí sobe como veio.
	 */
	function alvoDe(i: Item): AlvoDoVideo | null {
		if (!comprime || !novo(i) || i.tipo !== 'video' || !i.legivel || !i.largura || !i.altura || !i.duracao_seg) return null;
		return alvoDoVideo({ largura: i.largura, altura: i.altura, duracaoSeg: i.duracao_seg, tamanhoBytes: i.tamanho_bytes ?? 0 });
	}
	function comoSobeOVideo(i: Item): string {
		const alvo = alvoDe(i);
		if (alvo?.comprimir) {
			const reduzido = alvo.largura < (i.largura ?? 0) || alvo.altura < (i.altura ?? 0);
			return `É comprimido antes de subir: fica com cerca de ${mb(alvo.estimativa)}${reduzido ? `, em ${alvo.largura}×${alvo.altura}` : ''}.`;
		}
		return alvo && !alvo.comprimir && alvo.motivo === 'leve' ? 'Já está leve: sobe como está, com nome simples.' : 'Sobe como está, com nome simples.';
	}

	/** Como a mídia vai sair: a foto nova já convertida em JPEG, recortada e reduzida. */
	function medidas(i: Item) {
		if (novo(i) && i.tipo === 'imagem' && i.largura && i.altura) return medidasDaFoto(i.largura, i.altura, tipoDe(i), recorteDe(i)).saida;
		return { largura: i.largura ?? 0, altura: i.altura ?? 0 };
	}
	function info(i: Item): InfoMidia {
		// vídeo que vai ser comprimido é conferido como vai sair: MP4, com o peso e o quadro do alvo
		const alvo = alvoDe(i);
		if (alvo?.comprimir)
			return { nome: i.nome, tipo: 'video', formato: 'video/mp4', tamanhoBytes: alvo.estimativa, largura: alvo.largura, altura: alvo.altura, duracaoSeg: i.duracao_seg };
		const m = medidas(i);
		const fotoNova = novo(i) && i.tipo === 'imagem';
		return {
			nome: i.nome,
			tipo: i.tipo,
			formato: fotoNova ? 'image/jpeg' : (i.formato ?? ''),
			// a foto nova é comprimida até caber nos 8 MB ao subir
			tamanhoBytes: fotoNova ? 0 : (i.tamanho_bytes ?? 0),
			largura: m.largura,
			altura: m.altura,
			duracaoSeg: i.duracao_seg
		};
	}
	function conferencia(i: Item): ConferenciaMidia {
		if (!i.legivel && i.tipo === 'imagem')
			return {
				bloqueios: ['Este navegador não abre esta foto (HEIC só abre no Safari). Exporte como JPEG ou PNG e envie de novo.'],
				avisos: [],
				recortar: false
			};
		if (!i.legivel)
			return { bloqueios: [], avisos: ['Este navegador não conseguiu medir o vídeo. Confira duração e tamanho antes de agendar.'], recortar: false };
		const c = conferirMidia(info(i), tipoDe(i));
		const alvo = alvoDe(i);
		if (alvo && !alvo.comprimir && alvo.motivo === 'nao-cabe')
			return { ...c, bloqueios: [...c.bloqueios, `Mesmo comprimido, este vídeo passa dos ${TETO_DO_BUCKET / 1024 / 1024} MB do armazenamento: ele é longo demais. Envie uma versão mais curta.`] };
		// o vídeo que vai ser comprimido conta pelo peso com que sai, não pelo do arquivo escolhido
		const teto = novo(i) ? problemaDoTeto(info(i).tamanhoBytes || i.tamanho_bytes) : null;
		return teto ? { ...c, bloqueios: [...c.bloqueios, teto] } : c;
	}
	const conferencias = $derived(itens.map(conferencia));

	async function ler(f: File): Promise<Item> {
		const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
		const video = f.type.startsWith('video/') || ext === 'mp4' || ext === 'mov';
		const formato = f.type || (video ? (ext === 'mov' ? 'video/quicktime' : 'video/mp4') : ext === 'heic' || ext === 'heif' ? 'image/heic' : `image/${ext}`);
		const id = crypto.randomUUID();
		const urlLocal = URL.createObjectURL(f);
		arquivos.set(id, f);
		const item: Item = {
			id,
			ordem: 0,
			tipo: video ? 'video' : 'imagem',
			caminho_arquivo: null,
			url_publica: null,
			miniatura_caminho: null,
			miniatura_url: null,
			largura: null,
			altura: null,
			duracao_seg: null,
			tamanho_bytes: f.size,
			formato,
			nome: f.name,
			urlLocal,
			legivel: true,
			recorte: null
		};
		try {
			if (video) {
				const v = await medirVideo(urlLocal);
				Object.assign(item, { largura: v.largura, altura: v.altura, duracao_seg: v.duracao });
			} else {
				const b = await createImageBitmap(f, { imageOrientation: 'from-image' });
				Object.assign(item, { largura: b.width, altura: b.height });
				b.close();
			}
		} catch {
			item.legivel = false;
		}
		return item;
	}

	function soltarItem(i: Item) {
		if (i.urlLocal) URL.revokeObjectURL(i.urlLocal);
		arquivos.delete(i.id);
	}

	async function adicionar(lista: FileList | File[] | null) {
		if (!lista?.length || travado) return;
		const escolhidos = [...lista];
		const max = regra.maxItens;
		// Reels: o arquivo novo troca o que estava. Feed e Story: soma aos que já estão, até o teto.
		const vagas = max === 1 ? 1 : Math.max(0, max - itens.length);
		if (!vagas) return toast.error(`Já são ${max}, o máximo de uma vez. Tire algum para trocar.`);
		const novos = await Promise.all(escolhidos.slice(0, vagas).map(ler));
		if (max === 1) itens.forEach(soltarItem);
		itens = (max === 1 ? novos : [...itens, ...novos]).map((m, i) => ({ ...m, ordem: i + 1 }));
		if (max > 1 && escolhidos.length > vagas) toast.info(`Entraram ${vagas} de ${escolhidos.length}: o máximo é ${max} de uma vez.`);
	}

	function mover(de: number, para: number) {
		if (para < 0 || para >= itens.length || de === para) return;
		const lista = [...itens];
		const [m] = lista.splice(de, 1);
		lista.splice(para, 0, m);
		itens = lista.map((x, i) => ({ ...x, ordem: i + 1 }));
	}
	function remover(i: number) {
		soltarItem(itens[i]);
		itens = itens.filter((_, j) => j !== i).map((x, j) => ({ ...x, ordem: j + 1 }));
	}

	/**
	 * Recorte pelo centro, feito ao subir. Foto já gravada é baixada de novo e passa a ser
	 * uma foto nova (a antiga sai do bucket quando o post for gravado).
	 */
	async function recortar(i: number, proporcao: number) {
		const m = itens[i];
		if (!novo(m)) {
			if (!m.url_publica) return;
			try {
				const r = await fetch(m.url_publica);
				if (!r.ok) throw new Error();
				const f = new File([await r.blob()], `foto-${m.ordem}.jpg`, { type: 'image/jpeg' });
				const nova = await ler(f);
				itens[i] = { ...nova, ordem: m.ordem, nome: 'Recortada agora', recorte: proporcao };
			} catch {
				return toast.error('Não deu para abrir a foto gravada. Envie o arquivo de novo.');
			}
		} else {
			itens[i] = { ...m, recorte: proporcao };
		}
		const s = medidas(itens[i]);
		toast.info(`Sai recortada em ${nomeDaProporcao(s.largura, s.altura)}, pelo centro.`);
	}

	function escolherCapa(lista: FileList | null) {
		const f = lista?.[0];
		if (!f) return;
		if (capaNova) URL.revokeObjectURL(capaNova.urlLocal);
		capaArquivo = f;
		capaNova = { nome: f.name, urlLocal: URL.createObjectURL(f) };
	}
	function tirarCapa() {
		if (capaNova) URL.revokeObjectURL(capaNova.urlLocal);
		capaNova = null;
		capaArquivo = null;
		capaGravada = null;
	}

	onDestroy(() => {
		itens.forEach(soltarItem);
		if (capaNova) URL.revokeObjectURL(capaNova.urlLocal);
	});

	// ------------------------------------------------------------ conferência geral
	const contagem = $derived(contarLegenda(legenda));
	const listaColab = $derived(colaboradores.split(/[,\s]+/).filter(Boolean));
	const quandos = $derived(datas.map((d) => deBrasilia(d.dia, d.hora)));
	/** O que há de errado com a data da linha i (a mesma conferência de problemasDasDatas). */
	function erroDaData(i: number): string | null {
		const h = problemaDoHorario(quandos[i]);
		if (h) return h;
		const t = quandos[i]!.getTime();
		return quandos.some((q, j) => j < i && q?.getTime() === t) ? 'Esta data repete outra da lista.' : null;
	}
	const algumaDataErrada = $derived(datas.some((_, i) => erroDaData(i)));
	function outraData() {
		if (datas.length >= LIMITES.datasMax) return;
		const ultima = datas[datas.length - 1];
		datas.push({ dia: /^\d{4}-\d{2}-\d{2}$/.test(ultima.dia) ? somarDias(ultima.dia, 1) : amanha, hora: ultima.hora || '18:00' });
	}
	/** Quantos posts o envio grava: um por data e, no Story, um por mídia. */
	const totalDePosts = $derived(quantosPosts(formato, itens.length, datas.length));
	/** Como as mídias vão sair, em uma linha. */
	const resumoDasMidias = $derived.by(() => {
		const n = itens.length;
		if (formato === 'story' && n > 1) return `Saem ${n} stories, um por minuto, nesta ordem.`;
		if (formato === 'story' && n === 1) return 'Sai como 1 story. Envie mais arquivos para uma sequência.';
		if (formato === 'feed' && n > 1) return `Sai como carrossel de ${n} itens, nesta ordem.`;
		if (formato === 'feed' && n === 1 && itens[0].tipo === 'imagem') return 'Sai como foto única. Com mais uma mídia, vira carrossel.';
		return null;
	});

	const paraConferir = $derived({
		cliente_id: cliente,
		conta_id: contaId,
		formato,
		legenda: regra.legenda ? legenda : '',
		colaboradores: regra.colaboradores ? listaColab : [],
		texto_alternativo: regra.textoAlternativo && textoAlt.trim() ? textoAlt.trim() : null,
		midias: itens.map(info)
	});
	/** Tudo o que impede de agendar (a mesma conferência do servidor) e o que só a tela vê. */
	const problemas = $derived.by(() => {
		const p = problemasDaAcaoNoEnvio('publicar', paraConferir, conta, []);
		conferencias.forEach((c, i) => {
			if (!itens[i].legivel) c.bloqueios.forEach((b) => p.push(`Mídia ${i + 1}: ${b}`));
		});
		return p;
	});

	async function sessaoDeEnvio(): Promise<Envio> {
		const { data } = (await plany.supabase?.auth.getSession()) ?? { data: { session: null } };
		const token = data.session?.access_token;
		if (!token) throw new Error('Sua sessão expirou. Entre de novo para enviar as mídias.');
		return { urlDoSupabase: env.PUBLIC_SUPABASE_URL, chavePublica: env.PUBLIC_SUPABASE_ANON_KEY, token };
	}

	async function salvar(acao: AcaoDoPost) {
		if (salvando || travado) return;
		tentou = true;
		const lista = acao === 'rascunho' ? problemasDaAcaoNoEnvio('rascunho', paraConferir, conta, quandos) : [...problemas];
		if (acao === 'agendar') lista.push(...problemasDasDatas(quandos));
		if (lista.length) return toast.error(lista[0]);
		// Publicar agora não usa data; o rascunho guarda só as que estão preenchidas direito.
		const datasDoEnvio = acao === 'publicar' ? [] : quandos.filter((q): q is Date => !!q && !isNaN(q.getTime())).map((q) => q.toISOString());

		salvando = true;
		const enviados: string[] = [];
		try {
			const novos = itens.filter(novo).length + (capaArquivo && formato === 'reels' ? 1 : 0);
			let n = 0;
			const envio = novos ? await sessaoDeEnvio() : null;
			const subir = async (caminho: string, arquivo: Blob, formato: string, rotulo: string) => {
				etapa = rotulo;
				andamento = 0;
				await enviarArquivo(envio!, caminho, arquivo, formato, (x) => (andamento = x));
				enviados.push(caminho);
				andamento = null;
			};

			const midias: MidiaParaGravar[] = [];
			for (const i of itens) {
				const f = arquivos.get(i.id);
				if (!f) {
					midias.push({
						id: i.id,
						tipo: i.tipo,
						caminho_arquivo: i.caminho_arquivo!,
						miniatura_caminho: i.miniatura_caminho,
						largura: i.largura,
						altura: i.altura,
						duracao_seg: i.duracao_seg,
						tamanho_bytes: i.tamanho_bytes,
						formato: i.formato
					});
					continue;
				}
				n++;
				// nome novo a cada tentativa: se a anterior falhou no meio, não colide
				const id = crypto.randomUUID();
				if (i.tipo === 'imagem') {
					etapa = `Preparando a foto ${n} de ${novos}…`;
					const foto = await prepararFoto(f, tipoDe(i), recorteDe(i));
					await subir(`${id}.jpg`, foto.arquivo, 'image/jpeg', `Enviando ${n} de ${novos}…`);
					// a miniatura é o que fica depois que a faxina apaga a foto (1 dia depois de publicada)
					let mini: string | null = null;
					const reduzida = await miniaturaDaFoto(foto.arquivo);
					if (reduzida) {
						mini = caminhoDaMiniatura(id);
						await subir(mini, reduzida, 'image/jpeg', 'Enviando a miniatura…');
					}
					midias.push({ id, tipo: 'imagem', caminho_arquivo: `${id}.jpg`, miniatura_caminho: mini, largura: foto.largura, altura: foto.altura, duracao_seg: null, tamanho_bytes: foto.arquivo.size, formato: 'image/jpeg' });
				} else {
					// `mime`, e não `formato`: esse nome é do formato do post (Feed, Reels, Story).
					let mime = i.formato === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
					let arquivo: Blob = f;
					let quadroQueSobe = { largura: i.largura, altura: i.altura };
					const alvo = alvoDe(i);
					if (alvo?.comprimir) {
						etapa = `Comprimindo o vídeo ${n} de ${novos}…`;
						andamento = 0;
						let menor = await comprimirVideo(f, alvo, (x) => (andamento = x));
						// o codificador pode passar do peso pedido: mais uma vez, apertando na medida
						if (menor && menor.arquivo.size > TETO_DO_BUCKET) {
							const apertado = Math.floor((alvo.bitrate * TETO_DO_BUCKET * 0.9) / menor.arquivo.size);
							menor = await comprimirVideo(f, { ...alvo, bitrate: apertado }, (x) => (andamento = x));
						}
						andamento = null;
						if (menor && menor.arquivo.size <= TETO_DO_BUCKET) {
							arquivo = menor.arquivo;
							mime = 'video/mp4';
							quadroQueSobe = { largura: menor.largura, altura: menor.altura };
						}
					}
					// não comprimiu (navegador, vídeo HDR, som que não converte) e o original não cabe
					const teto = problemaDoTeto(arquivo.size);
					if (teto) throw new Error(`Não deu para comprimir o vídeo ${n} neste navegador. ${teto}`);
					const caminho = `${id}.${mime === 'video/quicktime' ? 'mov' : 'mp4'}`;
					await subir(caminho, arquivo, mime, `Enviando o vídeo ${n} de ${novos}…`);
					let mini: string | null = null;
					const quadro = await quadroDoVideo(i.urlLocal!, formato === 'reels' ? capaSeg || 1 : 1);
					if (quadro) {
						mini = caminhoDaMiniatura(id);
						await subir(mini, quadro, 'image/jpeg', 'Enviando a miniatura…');
					}
					midias.push({ id, tipo: 'video', caminho_arquivo: caminho, miniatura_caminho: mini, ...quadroQueSobe, duracao_seg: i.duracao_seg, tamanho_bytes: arquivo.size, formato: mime });
				}
			}

			let capa_caminho = formato === 'reels' ? (capaGravada?.caminho ?? null) : null;
			if (formato === 'reels' && capaArquivo) {
				n++;
				etapa = 'Preparando a capa…';
				const foto = await prepararFoto(capaArquivo, 'capa', null);
				capa_caminho = caminhoDaCapa(crypto.randomUUID());
				await subir(capa_caminho, foto.arquivo, 'image/jpeg', 'Enviando a capa…');
			}

			etapa = 'Gravando…';
			const ids = await plany.salvar(
				acao,
				{
					cliente_id: cliente,
					conta_id: contaId,
					formato,
					legenda: regra.legenda ? legenda : '',
					colaboradores: regra.colaboradores ? listaColab.map((c) => c.replace(/^@/, '')) : [],
					texto_alternativo: regra.textoAlternativo && textoAlt.trim() ? textoAlt.trim() : null,
					capa_caminho,
					capa_momento_ms: formato === 'reels' ? Math.round(capaSeg * 1000) : null,
					mostrar_no_feed: mostrarNoFeed
				},
				midias,
				datasDoEnvio,
				original?.id
			);
			enviados.length = 0;
			const stories = formato === 'story' ? midias.length : 0;
			const emQuantas = datasDoEnvio.length;
			const naData = `${datas[0].dia.slice(8)}/${datas[0].dia.slice(5, 7)} às ${datas[0].hora}`;
			const simulacao = conta?.modo === 'simulada' ? ' (em simulação)' : '';
			const textos: Record<AcaoDoPost, string> = {
				rascunho: ids.length > 1 ? `${ids.length} rascunhos salvos.` : 'Rascunho salvo.',
				agendar:
					stories > 1
						? `${stories} stories agendados ${emQuantas > 1 ? `em cada uma das ${emQuantas} datas` : `para ${naData}`}, um por minuto.`
						: emQuantas > 1
							? `Agendado para ${emQuantas} datas.`
							: `Agendado para ${naData}.`,
				publicar:
					stories > 1
						? `Na fila do robô: o primeiro story sai em até 1 minuto e os outros em seguida, um por minuto${simulacao}.`
						: `Na fila do robô: ele publica em até 1 minuto${simulacao}.`
			};
			toast.success(textos[acao]);
			salvando = false;
			goto(acao === 'publicar' ? `${base}/fila` : acao === 'rascunho' ? (ids.length === 1 ? `${base}/post/${ids[0]}` : `${base}/fila`) : base);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Não deu para gravar. Tente de novo.');
		} finally {
			// o que subiu nesta tentativa e não ficou em post nenhum sai do bucket (a faxina
			// diária pega o que escapar daqui)
			if (enviados.length) plany.supabase?.storage.from(BUCKET).remove(enviados).catch(() => {});
			salvando = false;
			etapa = null;
			andamento = null;
		}
	}

	beforeNavigate(({ cancel, willUnload }) => {
		if (salvando && (willUnload || !confirm('As mídias ainda estão subindo. Sair agora e perder o envio?'))) cancel();
	});

	async function duplicarEste() {
		if (!original || salvando) return;
		try {
			const id = await plany.duplicar(original.id);
			toast.success('Cópia criada como rascunho.');
			goto(`${base}/post/${id}`);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Não deu para duplicar.');
		}
	}
	async function cancelarEste() {
		if (!original || salvando) return;
		if (!confirm('Cancelar este post? Ele sai da fila e não volta. Para usar de novo, só duplicando.')) return;
		try {
			await plany.cancelar(original.id);
			toast.success('Post cancelado.');
			goto(base);
		} catch (e) {
			toast.error(e instanceof Error ? e.message : 'Não deu para cancelar.');
		}
	}

	const mb = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
	const aceitar = $derived(
		[...(regra.aceita.includes('imagem') ? FOTOS_ACEITAS : []), ...(regra.aceita.includes('video') ? VIDEOS_ACEITOS : []), ...(regra.aceita.includes('imagem') ? ['.heic', '.heif'] : [])].join(',')
	);
</script>

<!-- grid-cols-[minmax(0,1fr)] no celular: a coluna sem modelo crescia até o maior conteúdo e
     passava da tela (63 px num carrossel com 10 mídias, medido em 02/12/2026). -->
<div class="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
	<div class="min-w-0 space-y-4">
		{#if original}
			<div class="flex flex-wrap items-center gap-2">
				<Badge tone={STATUS_POST[original.status].tom}>{STATUS_POST[original.status].rotulo}</Badge>
				{#if original.link_publicado}
					<a href={original.link_publicado} target="_blank" rel="noopener" class="inline-flex items-center gap-1 text-sm font-semibold text-brand pointer-coarse:-my-3 pointer-coarse:min-h-11">Ver no Instagram <ExternalLink size={13} /></a>
				{/if}
				<span class="flex-1"></span>
				<Button variant="ghost" size="sm" onclick={() => (plany.historicoDe = original.id)}><History size={15} /> Histórico</Button>
				{#if !soVer && !semArquivos}
					<Button variant="ghost" size="sm" disabled={salvando} onclick={duplicarEste}><Copy size={15} /> Duplicar</Button>
				{/if}
				{#if !travado}
					<Button variant="ghost" size="sm" disabled={salvando} onclick={cancelarEste}><Ban size={15} /> Cancelar post</Button>
				{/if}
			</div>
			{#if original.status === 'erro' && original.erro_mensagem}
				<p class="flex items-start gap-2 rounded-[var(--radius)] bg-brand-danger/10 px-3 py-2 text-sm text-[#b42318]">
					<TriangleAlert size={16} class="mt-0.5 shrink-0" /><span><strong>Não publicou:</strong> {original.erro_mensagem} Corrija e agende de novo.</span>
				</p>
			{:else if original.status === 'agendado' && original.proxima_tentativa_em}
				<p class="flex items-start gap-2 rounded-[var(--radius)] bg-brand-amber/12 px-3 py-2 text-sm text-[#7a5310]">
					<TriangleAlert size={16} class="mt-0.5 shrink-0" /><span
						><strong>A {original.tentativas}ª tentativa falhou.</strong> {original.erro_mensagem ?? ''} O robô tenta de novo às {horaEmBrasilia(original.proxima_tentativa_em)}.</span
					>
				</p>
			{/if}
			{#if travado && !soVer}
				<p class="flex items-start gap-2 rounded-[var(--radius)] bg-bg px-3 py-2 text-sm text-slate">
					<Lock size={16} class="mt-0.5 shrink-0" />
					{original.status === 'publicando'
						? 'O robô está publicando este post agora: a edição fica travada.'
						: original.status === 'publicado'
							? semArquivos
								? 'Este post já foi publicado e continua no Instagram. Os arquivos saíram do dspace 1 dia depois da publicação: aqui ficou só a miniatura.'
								: 'Este post já foi publicado. Os arquivos ficam no dspace por 1 dia; até lá dá para repetir com Duplicar.'
							: 'Post cancelado. Para usar de novo, use Duplicar.'}
				</p>
			{/if}
		{/if}
		{#if soVer}
			<p class="flex items-start gap-2 rounded-[var(--radius)] bg-bg px-3 py-2 text-sm text-slate">
				<Lock size={16} class="mt-0.5 shrink-0" />Você pode ver os posts do Plany, mas não criar nem editar. Quem libera é a tela de Permissões.
			</p>
		{/if}

		<!-- min-w-0: o fieldset nasce com largura mínima igual ao maior conteúdo e passava da tela -->
		<fieldset disabled={travado} class="min-w-0 space-y-4 disabled:opacity-70">
			<!-- 1. Cliente e conta -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">1. Cliente e conta</h2>
				<div class="grid gap-3 sm:grid-cols-2">
					<Select label="Cliente" name="cliente" bind:value={cliente}>
						<option value="">Escolha…</option>
						{#each plany.clientes.filter((c) => plany.contas.some((x) => x.cliente_id === c.id) || c.id === cliente) as c (c.id)}
							<option value={c.id}>{c.nome}</option>
						{/each}
					</Select>
					<Select label="Conta do Instagram" name="conta" bind:value={contaId} disabled={!cliente || !contasDoCliente.length}>
						<option value="">{cliente && !contasDoCliente.length ? 'Cliente sem conta' : 'Escolha…'}</option>
						{#each contasDoCliente as c (c.id)}
							<option value={c.id}>@{c.usuario}{c.status === 'desconectada' ? ' (desconectada)' : ''}</option>
						{/each}
					</Select>
				</div>
				{#if cliente && !contasDoCliente.length}
					<p class="mt-2 text-xs text-grey">Este cliente ainda não tem conta. <a href="{base}/contas" class="text-brand">Adicionar em Contas</a>.</p>
				{/if}
			</section>

			<!-- 2. Formato -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">2. Formato</h2>
				<div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Formato do post">
					{#each FORMATOS as f (f.id)}
						{@const Ico = ICONE_DO_FORMATO[f.id]}
						<button
							type="button"
							role="radio"
							aria-checked={formato === f.id}
							class="flex flex-col items-center gap-1.5 rounded-[var(--radius)] border px-2 py-3 text-xs font-semibold transition-colors {formato === f.id
								? 'border-brand bg-brand/5 text-navy'
								: 'border-grey-200 text-slate hover:border-grey'}"
							onclick={() => (formato = f.id)}
						>
							<Ico size={20} class={formato === f.id ? 'text-brand' : 'text-grey'} />
							{f.rotulo}
						</button>
					{/each}
				</div>
				<p class="mt-2 text-xs text-grey">
					{formato === 'feed'
						? `Uma foto sai como post único. Duas ou mais mídias (fotos e vídeos, até ${LIMITES.carrosselMax}) viram carrossel.`
						: formato === 'reels'
							? 'Um vídeo só, de preferência vertical (9:16).'
							: `Até ${LIMITES.storiesMax} fotos e vídeos de uma vez. Cada um vira um story, e eles saem na ordem da lista, um por minuto.`}
				</p>
			</section>

			<!-- 3. Mídias -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<div class="mb-3 flex items-baseline justify-between gap-2">
					<h2 class="text-sm font-semibold text-navy">3. Mídias</h2>
					<span class="text-xs text-grey">
						{regra.maxItens > 1 ? `${itens.length} de até ${regra.maxItens}` : 'MP4 ou MOV'}
					</span>
				</div>
				<label
					class="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius)] border-2 border-dashed border-grey-200 px-4 py-6 text-center transition-colors hover:border-brand/50 hover:bg-brand/5"
					ondragover={(e) => e.preventDefault()}
					ondrop={(e) => {
						e.preventDefault();
						adicionar(e.dataTransfer?.files ?? null);
					}}
				>
					<Upload size={20} class="text-grey" />
					<!-- Na tela de toque não há o que arrastar: o convite é tocar. -->
					<span class="text-sm font-medium text-navy pointer-coarse:hidden">Arraste {regra.maxItens > 1 ? 'os arquivos' : 'o arquivo'} aqui ou clique para escolher</span>
					<span class="hidden text-sm font-medium text-navy pointer-coarse:inline">Toque para escolher {regra.maxItens > 1 ? 'os arquivos' : 'o arquivo'}</span>
					<span class="text-xs text-grey">
						{regra.aceita.includes('imagem') ? 'Fotos viram JPEG sRGB e ganham nome simples no upload.' : ''}
						{formato === 'story' ? 'Vídeo de story: de 3 a 60 s.' : formato === 'reels' ? 'Reels: de 3 s a 15 min.' : ''}
						{regra.aceita.includes('video') ? (comprime ? 'Vídeo é comprimido antes de subir, para pesar menos.' : `Vídeo de até ${TETO_DO_BUCKET / 1024 / 1024} MB por arquivo.`) : ''}
					</span>
					<input type="file" class="sr-only" accept={aceitar} multiple={regra.maxItens > 1} onchange={(e) => adicionar((e.currentTarget as HTMLInputElement).files)} />
				</label>

				{#if itens.length}
					<ul class="mt-3 space-y-2">
						{#each itens as m, i (m.id)}
							{@const c = conferencias[i]}
							{@const miniatura = m.urlLocal ?? m.miniatura_url ?? (m.tipo === 'imagem' && !m.arquivo_apagado_em ? m.url_publica : null)}
							{@const saida = medidas(m)}
							<li
								class="rounded-[var(--radius)] border border-grey-200 p-2 {arrastado === i ? 'opacity-50' : ''}"
								draggable={ordenavel}
								ondragstart={() => (arrastado = i)}
								ondragend={() => (arrastado = null)}
								ondragover={(e) => e.preventDefault()}
								ondrop={() => {
									if (arrastado !== null) mover(arrastado, i);
									arrastado = null;
								}}
							>
								<div class="flex items-center gap-2">
									{#if ordenavel}<GripVertical size={16} class="shrink-0 cursor-grab text-grey" />{/if}
									<span class="w-4 shrink-0 text-right text-xs font-bold tabular-nums text-grey">{m.ordem}</span>
										<span class="size-11 shrink-0 overflow-hidden rounded-[6px] bg-navy">
										{#if m.urlLocal && m.tipo === 'video'}<!-- svelte-ignore a11y_media_has_caption --><video src={m.urlLocal} class="size-full object-cover" muted playsinline></video>
										{:else if miniatura}<img src={miniatura} alt="" class="size-full object-cover" />{/if}
									</span>
									<div class="min-w-0 flex-1">
										<p class="truncate text-sm text-navy" title={m.nome}>{m.nome}</p>
										<p class="text-xs text-grey">
											{m.tipo === 'video' ? 'Vídeo' : 'Foto'}
											{#if saida.largura && saida.altura}· {saida.largura}×{saida.altura} ({nomeDaProporcao(saida.largura, saida.altura)}){/if}
											{#if m.duracao_seg}· {m.duracao_seg.toLocaleString('pt-BR')} s{/if}
											{#if m.tamanho_bytes}· {mb(m.tamanho_bytes)}{/if}
										</p>
										{#if novo(m) && m.legivel}
											<p class="text-xs text-grey">
												{m.tipo === 'imagem'
													? `Sobe como JPEG com nome simples${recorteDe(m) ? ', recortada pelo centro' : ''}${m.largura !== saida.largura && !recorteDe(m) ? `, reduzida de ${m.largura}×${m.altura}` : ''}.`
													: comoSobeOVideo(m)}
											</p>
										{/if}
									</div>
									{#if ordenavel}
										<button type="button" class="grid size-7 shrink-0 place-items-center rounded text-grey pointer-coarse:size-11 hover:bg-bg hover:text-navy disabled:opacity-30" disabled={i === 0} onclick={() => mover(i, i - 1)} aria-label="Subir"><ArrowUp size={14} /></button>
										<button type="button" class="grid size-7 shrink-0 place-items-center rounded text-grey pointer-coarse:size-11 hover:bg-bg hover:text-navy disabled:opacity-30" disabled={i === itens.length - 1} onclick={() => mover(i, i + 1)} aria-label="Descer"><ArrowDown size={14} /></button>
									{/if}
									<button type="button" class="grid size-7 shrink-0 place-items-center rounded text-grey pointer-coarse:size-11 hover:bg-bg hover:text-brand-danger" onclick={() => remover(i)} aria-label="Tirar"><Trash2 size={14} /></button>
								</div>
								{#each c.bloqueios as b (b)}
									<p class="mt-1.5 flex items-start gap-1.5 text-xs text-[#b42318]"><TriangleAlert size={13} class="mt-px shrink-0" />{b}</p>
								{/each}
								{#if c.recortar}
									<div class="mt-1.5 flex flex-wrap items-center gap-1.5">
										<span class="text-xs text-slate">Recortar em:</span>
										{#each RECORTES as r (r.id)}
											<button type="button" class="rounded-full border border-grey-200 px-2.5 py-0.5 text-xs font-semibold text-navy hover:border-brand hover:text-brand pointer-coarse:min-h-10 pointer-coarse:px-3.5" onclick={() => recortar(i, r.proporcao)}>{r.rotulo}</button>
										{/each}
									</div>
								{/if}
								{#each c.avisos as a (a)}
									<p class="mt-1.5 flex items-start gap-1.5 text-xs text-[#7a5310]"><Info size={13} class="mt-px shrink-0" />{a}</p>
								{/each}
							</li>
						{/each}
					</ul>
				{/if}
				{#each problemasDaQuantidade(tiposDasMidias, formato).filter(() => itens.length > 0 || tentou) as p (p)}
					<p class="mt-2 text-xs text-[#b42318]">{p}</p>
				{:else}
					{#if resumoDasMidias}<p class="mt-2 text-xs font-medium text-slate">{resumoDasMidias}</p>{/if}
				{/each}
				{#if formato === 'story'}
					<p class="mt-3 flex items-start gap-1.5 text-xs text-grey">
						<Info size={13} class="mt-px shrink-0" />Música da biblioteca do Instagram e figurinhas interativas (enquete, link) não saem por aqui: o Instagram não publica esses itens por fora do app.
					</p>
				{/if}
			</section>

			<!-- 4. Legenda -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">4. Legenda</h2>
				{#if regra.legenda}
					<Textarea name="legenda" rows={6} bind:value={legenda} placeholder="Escreva a legenda…" />
					<div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
						<span class={contagem.caracteres > LIMITES.legenda ? 'font-semibold text-[#b42318]' : 'text-grey'}
							>{contagem.caracteres.toLocaleString('pt-BR')} / {LIMITES.legenda.toLocaleString('pt-BR')} caracteres</span
						>
						<span class={contagem.hashtags > LIMITES.hashtags ? 'font-semibold text-[#b42318]' : 'text-grey'}>{contagem.hashtags} / {LIMITES.hashtags} hashtags</span>
						<span class={contagem.mencoes > LIMITES.mencoes ? 'font-semibold text-[#b42318]' : 'text-grey'}>{contagem.mencoes} / {LIMITES.mencoes} menções</span>
					</div>
					{#each problemasDaLegenda(legenda) as p (p)}
						<p class="mt-1 text-xs text-[#b42318]">{p}</p>
					{/each}
				{:else}
					<p class="text-sm text-grey">Story não tem legenda.</p>
				{/if}
			</section>

			<!-- 5. Opções avançadas -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface shadow-xs">
				<button type="button" class="flex w-full items-center justify-between p-4 text-left" onclick={() => (avancado = !avancado)} aria-expanded={avancado}>
					<span class="text-sm font-semibold text-navy">5. Opções avançadas</span>
					<ChevronDown size={16} class="text-grey transition-transform {avancado ? 'rotate-180' : ''}" />
				</button>
				{#if avancado}
					<div class="space-y-4 border-t border-grey-200 p-4">
						{#if regra.colaboradores}
							<div>
								<Input label="Colaboradores (até {LIMITES.colaboradores})" name="colabs" bind:value={colaboradores} placeholder="@parceiro, @outraconta" autocomplete="off" />
								{#each problemasDosColaboradores(listaColab, tipo) as p (p)}<p class="mt-1 text-xs text-[#b42318]">{p}</p>{/each}
							</div>
						{:else}
							<p class="text-xs text-grey">Stories não aceitam colaboradores nem texto alternativo.</p>
						{/if}
						{#if regra.textoAlternativo}
							<div>
								<Textarea label="Texto alternativo (descrição das fotos para leitor de tela)" name="alt" rows={2} bind:value={textoAlt} maxlength={LIMITES.textoAlternativo} />
								<p class="mt-1 text-xs text-grey">{[...textoAlt].length} / {LIMITES.textoAlternativo.toLocaleString('pt-BR')} · só nas fotos de feed e de carrossel</p>
							</div>
						{/if}
						{#if formato === 'reels'}
							<div>
								<label for="capa" class="mb-1 block text-sm font-medium text-navy">Capa do Reels: momento do vídeo</label>
								<div class="flex items-center gap-3">
									<input id="capa" type="range" min="0" max={Math.max(1, itens[0]?.duracao_seg ?? 30)} step="0.5" bind:value={capaSeg} class="flex-1 accent-[var(--color-brand)]" />
									<span class="w-14 text-right text-sm tabular-nums text-slate">{capaSeg.toLocaleString('pt-BR')} s</span>
								</div>
								<p class="mt-1 text-xs text-grey">Ou use uma imagem própria (fica melhor em 9:16). Ela vira JPEG ao subir.</p>
								<div class="mt-2 flex flex-wrap items-center gap-2">
									{#if capaNova || capaGravada}
										<img src={capaNova?.urlLocal ?? capaGravada?.url} alt="Capa escolhida" class="h-16 w-9 rounded-[4px] object-cover" />
										<span class="min-w-0 flex-1 truncate text-xs text-slate">{capaNova ? capaNova.nome : 'Capa já enviada'}</span>
										<Button variant="ghost" size="sm" onclick={tirarCapa}>Tirar capa</Button>
									{/if}
									<label class="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius)] border border-grey-200 px-3 py-1.5 text-xs font-semibold text-navy hover:border-brand hover:text-brand pointer-coarse:min-h-11">
										<ImagePlus size={14} />{capaNova || capaGravada ? 'Trocar a capa' : 'Escolher imagem de capa'}
										<input type="file" class="sr-only" accept="image/jpeg,image/png,image/webp,.heic,.heif" onchange={(e) => escolherCapa((e.currentTarget as HTMLInputElement).files)} />
									</label>
								</div>
							</div>
							<label class="flex items-center gap-2 text-sm text-navy pointer-coarse:min-h-11">
								<input type="checkbox" bind:checked={mostrarNoFeed} class="size-4 accent-[var(--color-brand)]" /> Mostrar o Reels também no feed
							</label>
						{/if}
					</div>
				{/if}
			</section>

			<!-- 6. Data e hora -->
			<section class="rounded-[var(--radius-lg)] border border-grey-200 bg-surface p-4 shadow-xs">
				<h2 class="mb-3 text-sm font-semibold text-navy">6. Data e hora <span class="font-normal text-grey">(horário de Brasília)</span></h2>
				<ul class="space-y-3">
					{#each datas as _, i (i)}
						{@const erro = erroDaData(i)}
						<li>
							<!-- Dia e hora lado a lado também no celular, cada um com metade da linha. -->
							<div class="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3 sm:flex sm:flex-wrap">
								<Input label={datas.length > 1 ? `Dia ${i + 1}` : 'Dia'} name="dia-{i}" type="date" bind:value={datas[i].dia} min={diaEmBrasilia(new Date())} wrapperClass="min-w-0" />
								<Input label="Hora" name="hora-{i}" type="time" bind:value={datas[i].hora} step="300" wrapperClass="min-w-0" />
								{#if datas.length > 1}
									<button type="button" class="mb-1 grid size-9 shrink-0 place-items-center rounded text-grey pointer-coarse:size-11 hover:bg-bg hover:text-brand-danger" onclick={() => datas.splice(i, 1)} aria-label="Tirar a data {i + 1}"><Trash2 size={15} /></button>
								{/if}
							</div>
							{#if erro && (tentou || original || datas.length > 1)}
								<p class="mt-1 text-xs text-[#b42318]">{erro}</p>
							{/if}
						</li>
					{/each}
				</ul>
				<div class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
					<Button variant="secondary" size="sm" onclick={outraData} disabled={datas.length >= LIMITES.datasMax}><CalendarPlus size={15} /> Adicionar outra data</Button>
					{#if datas.length >= LIMITES.datasMax}<span class="text-xs text-grey">Até {LIMITES.datasMax} datas de uma vez.</span>{/if}
				</div>
				<p class="mt-2 text-xs text-grey">
					{#if totalDePosts > 1}
						{datas.length > 1 ? `O mesmo conteúdo sai em cada uma das ${datas.length} datas.` : ''}
						São {totalDePosts} posts na fila{formato === 'story' && itens.length > 1 ? ` (${itens.length} stories${datas.length > 1 ? ' por data' : ''})` : ''}: cada um pode ser editado ou cancelado sozinho.
						{original ? 'Este post fica com o primeiro; os outros nascem como posts novos.' : ''}
					{:else if !algumaDataErrada}
						Pode editar até o robô começar a publicar. Para repetir o conteúdo em outros dias, adicione mais datas.
					{/if}
				</p>
			</section>
		</fieldset>

		{#if tentou && problemas.length}
			<div class="rounded-[var(--radius)] bg-brand-danger/10 px-3 py-2 text-sm text-[#b42318]">
				<p class="font-semibold">Antes de agendar:</p>
				<ul class="ml-4 list-disc">
					{#each problemas as p (p)}<li>{p}</li>{/each}
				</ul>
			</div>
		{/if}

		{#if !travado}
			<!-- Computador (1024+): barra presa no pé, como antes; ali o SOS fica sobre a coluna da
			     prévia. Celular e tablet: no fim do formulário. Presa, ela ficava embaixo do botão SOS
			     (que cobria o "Agendar", no canto de baixo à direita) e, no celular, tomava duas linhas
			     da tela. No celular "Agendar" vem em cima, com a largura toda. -->
			<div class="grid grid-cols-2 gap-2 border-t border-grey-200 py-3 md:flex md:flex-wrap md:justify-end lg:sticky lg:bottom-0 lg:z-10 lg:-mx-1 lg:bg-bg/95 lg:px-1 lg:backdrop-blur">
				{#if etapa}
					<!-- andamento do envio: a foto preparando, o vídeo subindo (com a porcentagem) -->
					<div class="col-span-2 flex min-w-0 items-center gap-2 text-xs text-slate md:mr-auto md:max-w-sm md:flex-1" role="status" aria-live="polite">
						<span class="shrink-0">{etapa}</span>
						{#if andamento !== null}
							<span class="h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-grey-200"><span class="block h-full bg-brand transition-[width]" style:width="{Math.round(andamento * 100)}%"></span></span>
							<span class="w-9 shrink-0 text-right tabular-nums">{Math.round(andamento * 100)}%</span>
						{/if}
					</div>
				{/if}
				<Button variant="ghost" onclick={() => goto(base)} disabled={salvando} class="max-md:order-4 max-md:col-span-2">Voltar</Button>
				<Button variant="secondary" onclick={() => salvar('rascunho')} disabled={salvando} class="max-md:order-2">Salvar rascunho</Button>
				<Button variant="secondary" onclick={() => salvar('publicar')} disabled={salvando} class="max-md:order-3">Publicar agora</Button>
				<Button onclick={() => salvar('agendar')} loading={salvando} class="max-md:order-1 max-md:col-span-2">{totalDePosts > 1 ? `Agendar ${totalDePosts} posts` : 'Agendar'}</Button>
			</div>
		{/if}
	</div>

	<!-- 7. Prévia -->
	<aside class="space-y-2 lg:sticky lg:top-4">
		<p class="text-xs font-semibold uppercase tracking-wide text-grey">Prévia</p>
		<PreviaInstagram
			usuario={conta?.usuario ?? 'conta'}
			foto={conta?.foto_url ?? null}
			{tipo}
			midias={itens.map((m) => ({ id: m.id, tipo: m.tipo, ...medidas(m), urlLocal: m.urlLocal ?? (m.arquivo_apagado_em ? null : m.url_publica), miniatura: m.miniatura_url }))}
			legenda={regra.legenda ? legenda : ''}
			colaboradores={regra.colaboradores ? listaColab : []}
			{mostrarNoFeed}
		/>
		<p class="text-center text-xs text-grey">Simulação aproximada de como sai no Instagram.</p>
	</aside>
</div>
