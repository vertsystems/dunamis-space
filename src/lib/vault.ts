// Vault do cliente — acessos (login/senha) guardados dentro da área de cada
// cliente. Ao contrário de Ferramentas & Contas, que é a visão da agência, este
// cofre não aparece em nenhuma outra tela: é do cliente e fica no cliente.
//
// A senha é gravada em texto no banco; quem protege é o módulo de permissão
// 'vault' (RLS na 0051) — ver o cliente NÃO implica ver o cofre dele.
import { str } from '$lib/form';
import { sanitizarHtml } from '$lib/richtext';

export interface VaultItem {
	id: string;
	titulo: string;
	categoria: string | null;
	url: string | null;
	login: string | null;
	senha: string | null;
	observacoes: string | null;
	responsavel_id: string | null;
	posicao: number;
	updated_at: string | null;
}

/** Campos do formulário do cofre (compartilhados por criar e atualizar). */
export function vaultFromForm(fd: FormData) {
	return {
		titulo: str(fd, 'titulo'),
		categoria: str(fd, 'categoria'),
		url: str(fd, 'url'),
		login: str(fd, 'login'),
		senha: str(fd, 'senha'),
		// Observações vêm do editor de texto formatado: entra HTML, e ele é
		// higienizado na porta de entrada — nada de script/handler chega ao banco.
		observacoes: sanitizarHtml(str(fd, 'observacoes')),
		responsavel_id: str(fd, 'responsavel_id')
	};
}

/**
 * Categorias do cofre. Viraram uma lista fechada (`<select>`): como sugestão de
 * campo livre, o Chrome só oferecia o que casava com o texto já digitado — com
 * "Outros" preenchido, a edição parecia travada. Valor antigo fora desta lista
 * continua aparecendo no formulário (o VaultForm o acrescenta como opção).
 */
export const VAULT_CATEGORIAS = [
	'Redes sociais',
	'Anúncios',
	'Serviços',
	'Site / Hospedagem',
	// Supabase e outros bancos: o Bruno pediu separar de Site / Hospedagem (16/12/2026).
	'Banco de Dados',
	'E-mail',
	'Analytics',
	'Loja / E-commerce',
	'Financeiro',
	// Entraram com a ferramenta Vault (09/12/2026): são as categorias que a
	// planilha "Acessos e Senhas" usava para as contas de projeto e de pessoa.
	'Governo',
	'Ferramentas de trabalho',
	'Cursos',
	'Compras',
	'Streaming e lazer',
	'Cripto',
	'Outros'
];

/** URL clicável: aceita "cliente.com.br" sem protocolo, como as pessoas digitam. */
export function urlAbsoluta(url: string | null): string | null {
	if (!url) return null;
	const limpo = url.trim();
	if (!limpo) return null;
	return /^https?:\/\//i.test(limpo) ? limpo : `https://${limpo}`;
}

/** Domínio enxuto para exibir no lugar da URL inteira. */
export function urlCurta(url: string | null): string | null {
	const abs = urlAbsoluta(url);
	if (!abs) return null;
	try {
		return new URL(abs).host.replace(/^www\./, '');
	} catch {
		return url;
	}
}

// ---------------------------------------------------------------------------
// Ferramenta Vault (/dtools/vault, migration 0116)
// ---------------------------------------------------------------------------
//
// A mesma tabela do cofre do cliente, vista de um lugar só: cada acesso tem um
// dono (cliente, projeto ou pessoa) e a tela escolhe o dono, busca e filtra.
// Tudo aqui é função pura, para a tela e o teste usarem a mesma regra.

export type VaultEscopo = 'cliente' | 'projeto' | 'pessoa';
export type VaultSituacao = 'ativo' | 'conferir' | 'arquivado';

export const VAULT_ESCOPOS: { id: VaultEscopo; label: string; plural: string }[] = [
	{ id: 'cliente', label: 'Cliente', plural: 'Clientes' },
	{ id: 'projeto', label: 'Projeto', plural: 'Projetos' },
	{ id: 'pessoa', label: 'Pessoa', plural: 'Pessoas' }
];

/** 'acesso' é login e senha; 'financeiro' é banco, cartão, pagamento ou carteira (migration 0117). */
export type VaultTipo = 'acesso' | 'financeiro';

/** Tipos de registro financeiro: vão na coluna `categoria`. */
export const VAULT_TIPOS_FINANCEIRO = [
	'Conta',
	'Conta e cartão',
	'Conta e cartão de débito',
	'Cartão',
	'Pagamento',
	'Carteira cripto'
];

/**
 * O que um registro financeiro guarda em sigilo. Tudo isto viaja junto num JSON
 * criptografado no servidor (coluna `segredos`) e só chega à tela quando a
 * pessoa pede para ver. `longo` vira caixa de texto de várias linhas.
 */
export const VAULT_CAMPOS_SEGREDO = [
	{ id: 'agencia', label: 'Agência', longo: false },
	{ id: 'conta', label: 'Conta', longo: false },
	{ id: 'cartao', label: 'Número do cartão', longo: false },
	{ id: 'validade', label: 'Validade', longo: false },
	{ id: 'codigo', label: 'Código de segurança', longo: false },
	{ id: 'senha_app', label: 'Senha do app', longo: false },
	{ id: 'senha_conta', label: 'Senha da conta', longo: false },
	{ id: 'outras_senhas', label: 'Outras senhas', longo: true },
	{ id: 'pix', label: 'Pix', longo: false },
	{ id: 'carteira', label: 'Carteira (endereço ou frase)', longo: true }
] as const;

export type VaultCampoSegredo = (typeof VAULT_CAMPOS_SEGREDO)[number]['id'];
export type VaultSegredos = Partial<Record<VaultCampoSegredo, string>>;

export const VAULT_SITUACOES: { id: VaultSituacao; label: string }[] = [
	{ id: 'ativo', label: 'Ativo' },
	{ id: 'conferir', label: 'A conferir' },
	{ id: 'arquivado', label: 'Arquivado' }
];

/** Acesso como a ferramenta Vault enxerga: o item do cofre e de quem ele é. */
export interface VaultAcesso extends VaultItem {
	escopo: VaultEscopo;
	cliente_id: string | null;
	projeto_id: string | null;
	pessoa_id: string | null;
	/** Conta que dá entrada quando não há senha própria ("Google: fulano@gmail.com"). */
	entra_por: string | null;
	dois_fatores: string | null;
	recuperacao: string | null;
	situacao: VaultSituacao;
	/** Acesso de cliente que só a direção vê. */
	restrito: boolean;
	tipo: VaultTipo;
	/** Financeiro: em nome de quem está a conta ou o cartão. */
	titular: string | null;
	/** Financeiro: há dado sigiloso guardado (o conteúdo nunca vem na lista). */
	tem_segredos: boolean;
}

/** Quem pode ser dono de um acesso: um cliente, um projeto ou uma pessoa. */
export type VaultDono = {
	escopo: VaultEscopo;
	id: string;
	nome: string;
	imagem: string | null;
	/** Situação do cadastro quando não é a normal ("pausado", "standby"…). */
	detalhe: string | null;
};

/** Valor do `dono_id` quando o projeto dono é criado junto com o acesso. */
export const DONO_NOVO = 'novo';

/** Chave única de um dono, para lista, filtro e URL: "cliente:<id>". */
export function chaveDono(escopo: VaultEscopo, id: string): string {
	return `${escopo}:${id}`;
}

/** Chave do dono de um acesso (a mesma de `chaveDono`). */
export function donoDoAcesso(a: Pick<VaultAcesso, 'escopo' | 'cliente_id' | 'projeto_id' | 'pessoa_id'>): string {
	const id = a.escopo === 'cliente' ? a.cliente_id : a.escopo === 'projeto' ? a.projeto_id : a.pessoa_id;
	return chaveDono(a.escopo, id ?? '');
}

/** Colunas de dono a gravar: só a do escopo fica preenchida (a regra da 0116). */
export function colunasDoDono(escopo: VaultEscopo, id: string) {
	return {
		escopo,
		cliente_id: escopo === 'cliente' ? id : null,
		projeto_id: escopo === 'projeto' ? id : null,
		pessoa_id: escopo === 'pessoa' ? id : null
	};
}

/** Minúsculas e sem acento: "Domínio" e "dominio" são a mesma busca. */
export function semAcento(texto: string | null | undefined): string {
	return (texto ?? '')
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase();
}

/** Tira as marcações do texto formatado, sem depender de navegador. */
function textoPuro(html: string | null): string {
	return (html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
}

/**
 * O acesso casa com a busca? Todas as palavras digitadas têm de aparecer, em
 * qualquer ordem e em qualquer campo: "insta mari" acha o Instagram da Lojas
 * Mari. A senha fica de fora de propósito, para ninguém digitar senha na busca.
 */
export function casaComBusca(a: VaultAcesso, termo: string, nomeDoDono: string): boolean {
	const palavras = semAcento(termo).split(/\s+/).filter(Boolean);
	if (!palavras.length) return true;
	const onde = semAcento(
		[
			a.titulo,
			a.categoria,
			a.login,
			a.url,
			a.entra_por,
			a.recuperacao,
			a.dois_fatores,
			a.titular,
			nomeDoDono,
			textoPuro(a.observacoes)
		]
			.filter(Boolean)
			.join(' ')
	);
	return palavras.every((p) => onde.includes(p));
}

/**
 * Ids dos acessos cuja senha aparece em mais de um lugar. Compara o texto
 * exato (maiúscula e símbolo contam) e ignora quem não tem senha.
 */
export function senhasRepetidas(itens: Pick<VaultAcesso, 'id' | 'senha'>[]): Set<string> {
	const porSenha = new Map<string, string[]>();
	for (const it of itens) {
		if (!it.senha) continue;
		const lista = porSenha.get(it.senha);
		if (lista) lista.push(it.id);
		else porSenha.set(it.senha, [it.id]);
	}
	const repetidas = new Set<string>();
	for (const ids of porSenha.values()) {
		if (ids.length > 1) for (const id of ids) repetidas.add(id);
	}
	return repetidas;
}

export type VaultFiltro = {
	termo: string;
	/** 'tudo' ou um escopo. */
	escopo: VaultEscopo | 'tudo';
	/** Chave de um dono (`chaveDono`) ou null para todos do escopo. */
	dono: string | null;
	categoria: string;
	/** 'todos' esconde os arquivados, a não ser que haja busca. */
	recorte: 'todos' | 'financeiro' | 'repetidas' | 'conferir' | 'arquivados';
};

/** Aplica dono, escopo, categoria, recorte e busca, nessa ordem. */
export function filtrarAcessos(
	itens: VaultAcesso[],
	f: VaultFiltro,
	nomeDoDono: (chave: string) => string,
	repetidas: Set<string>
): VaultAcesso[] {
	const buscando = semAcento(f.termo).trim() !== '';
	return itens.filter((a) => {
		const chave = donoDoAcesso(a);
		if (f.dono ? chave !== f.dono : f.escopo !== 'tudo' && a.escopo !== f.escopo) return false;
		if (f.categoria && (a.categoria ?? '') !== f.categoria) return false;
		if (f.recorte === 'financeiro' && a.tipo !== 'financeiro') return false;
		if (f.recorte === 'repetidas' && !repetidas.has(a.id)) return false;
		if (f.recorte === 'conferir' && a.situacao !== 'conferir') return false;
		if (f.recorte === 'arquivados' && a.situacao !== 'arquivado') return false;
		// Arquivado some da lista do dia a dia, mas a busca ainda acha.
		if (f.recorte !== 'arquivados' && a.situacao === 'arquivado' && !buscando) return false;
		return casaComBusca(a, f.termo, nomeDoDono(chave));
	});
}

export type VaultGrupo = { dono: VaultDono; itens: VaultAcesso[] };

const ORDEM_ESCOPO: Record<VaultEscopo, number> = { cliente: 0, projeto: 1, pessoa: 2 };

/**
 * Junta os acessos por dono, na ordem cliente, projeto, pessoa e depois por
 * nome. Dono que o cadastro não devolveu (quem vê o cofre mas não lê o
 * cadastro) entra com um nome genérico, para o acesso não sumir da tela.
 */
export function agruparPorDono(itens: VaultAcesso[], donos: VaultDono[]): VaultGrupo[] {
	const conhecidos = new Map(donos.map((d) => [chaveDono(d.escopo, d.id), d]));
	const grupos = new Map<string, VaultGrupo>();
	for (const a of itens) {
		const chave = donoDoAcesso(a);
		let g = grupos.get(chave);
		if (!g) {
			const dono =
				conhecidos.get(chave) ??
				({
					escopo: a.escopo,
					id: chave.slice(a.escopo.length + 1),
					nome: VAULT_ESCOPOS.find((e) => e.id === a.escopo)?.label ?? 'Dono',
					imagem: null,
					detalhe: null
				} satisfies VaultDono);
			g = { dono, itens: [] };
			grupos.set(chave, g);
		}
		g.itens.push(a);
	}
	for (const g of grupos.values()) {
		g.itens.sort((x, y) => x.posicao - y.posicao || x.titulo.localeCompare(y.titulo, 'pt-BR'));
	}
	return [...grupos.values()].sort(
		(x, y) =>
			ORDEM_ESCOPO[x.dono.escopo] - ORDEM_ESCOPO[y.dono.escopo] ||
			x.dono.nome.localeCompare(y.dono.nome, 'pt-BR')
	);
}

const ESCOPOS_VALIDOS = new Set<string>(VAULT_ESCOPOS.map((e) => e.id));
const SITUACOES_VALIDAS = new Set<string>(VAULT_SITUACOES.map((s) => s.id));

/** Formulário da ferramenta Vault: os campos do cofre, o dono e os campos da 0116. */
export function acessoFromForm(fd: FormData) {
	const escopoBruto = str(fd, 'escopo') ?? '';
	const situacaoBruta = str(fd, 'situacao') ?? 'ativo';
	const escopo = (ESCOPOS_VALIDOS.has(escopoBruto) ? escopoBruto : null) as VaultEscopo | null;
	const tipo: VaultTipo = fd.get('tipo') === 'financeiro' ? 'financeiro' : 'acesso';
	const { responsavel_id: _fora, ...campos } = vaultFromForm(fd);
	return {
		...campos,
		// Financeiro nunca guarda senha em texto: o sigilo dele vai em `segredos`.
		senha: tipo === 'financeiro' ? null : campos.senha,
		tipo,
		titular: tipo === 'financeiro' ? str(fd, 'titular') : null,
		escopo,
		dono_id: str(fd, 'dono_id'),
		entra_por: str(fd, 'entra_por'),
		dois_fatores: str(fd, 'dois_fatores'),
		recuperacao: str(fd, 'recuperacao'),
		situacao: (SITUACOES_VALIDAS.has(situacaoBruta) ? situacaoBruta : 'ativo') as VaultSituacao,
		// "Só a direção" só existe em acesso de cliente: projeto e pessoa já são fechados.
		// Financeiro de cliente é sempre restrito (a 0117 recusa o contrário).
		restrito: escopo === 'cliente' && (tipo === 'financeiro' || fd.get('restrito') != null)
	};
}

/** Campos sigilosos do formulário financeiro (`segredo_<campo>`); vazio fica de fora. */
export function segredosFromForm(fd: FormData): VaultSegredos {
	const segredos: VaultSegredos = {};
	for (const c of VAULT_CAMPOS_SEGREDO) {
		const v = str(fd, `segredo_${c.id}`);
		if (v) segredos[c.id] = v;
	}
	return segredos;
}

/** Só os campos conhecidos e com texto: o que veio do banco não é confiável por ser JSON. */
export function limparSegredos(bruto: unknown): VaultSegredos {
	const segredos: VaultSegredos = {};
	if (!bruto || typeof bruto !== 'object') return segredos;
	for (const c of VAULT_CAMPOS_SEGREDO) {
		const v = (bruto as Record<string, unknown>)[c.id];
		if (typeof v === 'string' && v.trim() !== '') segredos[c.id] = v;
	}
	return segredos;
}

/** Primeiro problema do formulário, ou null. */
export function validarAcesso(v: ReturnType<typeof acessoFromForm>): string | null {
	if (!v.titulo) return 'O nome do acesso é obrigatório.';
	if (!v.escopo || !v.dono_id || (v.dono_id === DONO_NOVO && v.escopo !== 'projeto'))
		return 'Escolha de quem é este acesso.';
	return null;
}
