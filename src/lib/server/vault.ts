/**
 * Leitura do cofre de acessos do cliente (`cliente_vault`, migration 0051).
 *
 * Mora aqui, e não dentro do `+page.server.ts` do cadastro, para a consulta ter
 * um lugar só quando o cofre ganhar coluna nova. (Existiu por algumas horas um
 * cofre por projeto que dividia esta função; ele saiu na 0066 — no projeto, as
 * credenciais vão na própria descrição.)
 *
 * Só deve ser chamada para quem tem o módulo 'vault': sem permissão, nem os
 * logins nem as senhas devem sair do servidor.
 */
import { estadoDaChave } from '$lib/server/vaultChave';
import type { EstadoChave } from '$lib/vaultChave';
import type { VaultAcesso, VaultDono, VaultEscopo, VaultItem, VaultSituacao } from '$lib/vault';

type Supa = App.Locals['supabase'];

/** Cofre carregado, no formato que o VaultCard espera. */
export type Cofre = { itens: VaultItem[]; pendente: boolean; erro: string | null; chave: EstadoChave };

const COLUNAS =
	'id, titulo, categoria, url, login, senha, observacoes, responsavel_id, posicao, updated_at';

/** Tabela ainda não criada = migration 0051 pendente (não é erro do usuário). */
const PENDENTE_RX = /cliente_vault|does not exist|schema cache|relation/i;

export async function carregarVault(supabase: Supa, clienteId: string): Promise<Cofre> {
	// Trancado pela chave de 4 dígitos (0122): a tela pede a chave no lugar da lista.
	const chave = await estadoDaChave(supabase);
	if (!chave.liberado) return { itens: [], pendente: false, erro: null, chave };

	const { data, error } = await supabase
		.from('cliente_vault')
		.select(COLUNAS)
		.eq('cliente_id', clienteId)
		// Banco e cartão do cliente (0117) aparecem só na ferramenta Vault, que sabe abrir o sigilo.
		.eq('tipo', 'acesso')
		.order('posicao', { ascending: true })
		.order('titulo', { ascending: true });

	if (error) {
		const pendente = PENDENTE_RX.test(error.message ?? '');
		return { itens: [], pendente, erro: pendente ? null : error.message, chave };
	}

	return {
		itens: (data ?? []).map((v) => ({
			id: v.id as string,
			titulo: v.titulo as string,
			categoria: (v.categoria as string | null) ?? null,
			url: (v.url as string | null) ?? null,
			login: (v.login as string | null) ?? null,
			senha: (v.senha as string | null) ?? null,
			observacoes: (v.observacoes as string | null) ?? null,
			responsavel_id: (v.responsavel_id as string | null) ?? null,
			posicao: (v.posicao as number) ?? 0,
			updated_at: (v.updated_at as string | null) ?? null
		})),
		pendente: false,
		erro: null,
		chave
	};
}

// ---------------------------------------------------------------------------
// Ferramenta Vault (/dtools/vault, migration 0116)
// ---------------------------------------------------------------------------

/** O que a ferramenta Vault recebe: os acessos que a pessoa pode ver e os donos possíveis. */
export type CofreGeral = {
	itens: VaultAcesso[];
	donos: VaultDono[];
	/** Direção (ceo, admin ou super-admin): vê projeto e acesso restrito. */
	direcao: boolean;
	/** Só ceo: vê os acessos pessoais. */
	ceo: boolean;
	erro: string | null;
};

/** O que a tela recebe enquanto a chave não foi digitada. */
export const COFRE_FECHADO: CofreGeral = { itens: [], donos: [], direcao: false, ceo: false, erro: null };

// `segredos` vem só para dizer se existe: o conteúdo criptografado não sai desta função.
const COLUNAS_GERAL = `${COLUNAS}, escopo, cliente_id, projeto_id, pessoa_id, entra_por, dois_fatores, recuperacao, situacao, restrito, tipo, titular, segredos`;

/** Cargos de um colaborador, do mesmo jeito que o banco lê (lista ou cargo único). */
function cargos(c: { funcao?: string | null; funcoes?: string[] | null }): string[] {
	return c.funcoes?.length ? c.funcoes : c.funcao ? [c.funcao] : [];
}

/**
 * Tudo o que a pessoa logada pode ver no cofre, de uma vez. Quem decide é o RLS
 * da 0116: a consulta é a mesma para todo mundo e o banco devolve só o que cabe.
 * Os donos de projeto e de pessoa só são buscados para quem pode ver esses
 * escopos, para a tela nem oferecer o que a pessoa não alcança.
 */
export async function carregarCofreGeral(supabase: Supa): Promise<CofreGeral> {
	const [itensRes, direcaoRes, ceoRes, clientesRes] = await Promise.all([
		supabase.from('cliente_vault').select(COLUNAS_GERAL).order('posicao').order('titulo'),
		supabase.rpc('vault_direcao', { p_so_ceo: false }),
		supabase.rpc('vault_direcao', { p_so_ceo: true }),
		supabase.from('clientes').select('id, nome, logo_url, status').order('nome')
	]);
	const direcao = direcaoRes.data === true;
	const ceo = ceoRes.data === true;

	const [projetosRes, pessoasRes] = await Promise.all([
		direcao
			? supabase.from('projetos').select('id, nome, status').order('nome')
			: Promise.resolve({ data: [] as Record<string, unknown>[] }),
		ceo
			? supabase.from('colaboradores').select('id, nome, avatar_url, funcao, funcoes, ativo').order('nome')
			: Promise.resolve({ data: [] as Record<string, unknown>[] })
	]);

	const donos: VaultDono[] = [
		...(clientesRes.data ?? []).map((c) => ({
			escopo: 'cliente' as const,
			id: c.id as string,
			nome: c.nome as string,
			imagem: (c.logo_url as string | null) ?? null,
			detalhe: c.status && c.status !== 'ativo' ? (c.status as string) : null
		})),
		...(projetosRes.data ?? []).map((p) => ({
			escopo: 'projeto' as const,
			id: p.id as string,
			nome: p.nome as string,
			imagem: null,
			detalhe: null
		})),
		// Pessoas: quem é ceo, que é quem enxerga este escopo (o Bruno e a Aline).
		...(pessoasRes.data ?? [])
			.filter((c) => cargos(c as { funcao?: string; funcoes?: string[] }).includes('ceo'))
			.map((c) => ({
				escopo: 'pessoa' as const,
				id: c.id as string,
				nome: c.nome as string,
				imagem: (c.avatar_url as string | null) ?? null,
				detalhe: c.ativo === false ? 'inativo' : null
			}))
	];

	const itens: VaultAcesso[] = (itensRes.data ?? []).map((v) => {
		const linha = v as unknown as Record<string, unknown>;
		return {
			id: linha.id as string,
			titulo: linha.titulo as string,
			categoria: (linha.categoria as string | null) ?? null,
			url: (linha.url as string | null) ?? null,
			login: (linha.login as string | null) ?? null,
			senha: (linha.senha as string | null) ?? null,
			observacoes: (linha.observacoes as string | null) ?? null,
			responsavel_id: (linha.responsavel_id as string | null) ?? null,
			posicao: (linha.posicao as number) ?? 0,
			updated_at: (linha.updated_at as string | null) ?? null,
			escopo: linha.escopo as VaultEscopo,
			cliente_id: (linha.cliente_id as string | null) ?? null,
			projeto_id: (linha.projeto_id as string | null) ?? null,
			pessoa_id: (linha.pessoa_id as string | null) ?? null,
			entra_por: (linha.entra_por as string | null) ?? null,
			dois_fatores: (linha.dois_fatores as string | null) ?? null,
			recuperacao: (linha.recuperacao as string | null) ?? null,
			situacao: (linha.situacao as VaultSituacao) ?? 'ativo',
			restrito: linha.restrito === true,
			tipo: linha.tipo === 'financeiro' ? ('financeiro' as const) : ('acesso' as const),
			titular: (linha.titular as string | null) ?? null,
			tem_segredos: typeof linha.segredos === 'string' && linha.segredos !== ''
		};
	});

	return { itens, donos, direcao, ceo, erro: itensRes.error?.message ?? null };
}
