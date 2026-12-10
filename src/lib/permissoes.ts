// ============================================================
// Permissões por módulo (front + guarda de rota)
// ------------------------------------------------------------
// Espelha o modelo do banco (migration 0034). Nível hierárquico por módulo:
// nenhum < ver < editar < excluir. A permissão efetiva é calculada no banco
// (função perm_niveis) e chega ao app como um mapa { modulo: nivel }.
// ============================================================

export const NIVEIS = ['nenhum', 'ver', 'editar', 'excluir'] as const;
export type Nivel = (typeof NIVEIS)[number];

/** Mapa de permissões efetivas do usuário logado. Ausente = 'nenhum'. */
export type Permissoes = Record<string, Nivel>;

export type Modulo = {
	id: string;
	label: string;
	/** Grupo/departamento do menu (para agrupar na tela de administração). */
	grupo: 'administrativo' | 'comercial' | 'marketing' | 'dtools';
	/** Rotas cobertas por este módulo (prefixos). */
	rotas: string[];
};

// Registro canônico de módulos controlados por permissão.
// 'permissoes' (tela de administração) só é liberado a super-admin — não entra
// no seed de cargos (ver 0034); default = nenhum para todos os demais.
export const MODULOS: Modulo[] = [
	{ id: 'administrativo', label: 'Visão Geral (Admin)', grupo: 'administrativo', rotas: ['/administrativo'] },
	{ id: 'permissoes', label: 'Permissões', grupo: 'administrativo', rotas: ['/administrativo/permissoes'] },
	{ id: 'clientes', label: 'Clientes', grupo: 'administrativo', rotas: ['/clientes', '/cadastro'] },
	// O cofre de acessos: aparece DENTRO da área do cliente (0051) e na ferramenta
	// Vault (/dtools/vault, 0116). Ver o cliente não implica ver as senhas dele, por
	// isso é módulo separado. O módulo libera só os acessos de CLIENTE; os de projeto,
	// os de pessoa e os marcados "só a direção" são fechados no banco (RLS da 0116),
	// seja qual for o nível dado aqui.
	{ id: 'vault', label: 'Vault (cofre de acessos)', grupo: 'administrativo', rotas: ['/dtools/vault'] },
	{ id: 'fornecedores', label: 'Fornecedores', grupo: 'administrativo', rotas: ['/fornecedores'] },
	{ id: 'onboarding', label: 'Onboarding', grupo: 'administrativo', rotas: ['/onboarding'] },
	{ id: 'equipe', label: 'Equipe', grupo: 'administrativo', rotas: ['/equipe'] },
	// Governa só o ACOMPANHAMENTO do ponto (ver o de todo mundo, corrigir batida,
	// aprovar ajuste). Bater o próprio ponto é do Meu Dia, rota livre — ninguém
	// precisa de permissão para registrar a própria jornada. Sem seed na 0034:
	// nasce 'nenhum' e só ceo/admin enxergam, até liberarem alguém na tela.
	{ id: 'ponto', label: 'Ponto (acompanhamento)', grupo: 'administrativo', rotas: ['/administrativo/ponto'] },
	{ id: 'ferramentas', label: 'Ferramentas & Contas', grupo: 'administrativo', rotas: ['/ferramentas'] },
	{ id: 'base_conhecimento', label: 'Base de Conhecimento', grupo: 'administrativo', rotas: ['/base-conhecimento'] },
	{ id: 'sos', label: 'Central SOS', grupo: 'administrativo', rotas: ['/sos'] },
	// '/crm' segue na lista: a rota antiga só redireciona para /comercial, mas
	// quem não tem o módulo tem de bater na porta fechada antes do redirect.
	{ id: 'crm', label: 'Comercial (CRM)', grupo: 'comercial', rotas: ['/comercial', '/crm'] },
	{ id: 'financeiro', label: 'Financeiro', grupo: 'comercial', rotas: ['/financeiro'] },
	{ id: 'calendario', label: 'Calendário', grupo: 'marketing', rotas: ['/calendario'] },
	// '/calendario' NÃO entra aqui: já pertence ao módulo 'calendario', e duas
	// entradas com a mesma rota deixariam moduloDaRota() dependente da ordem.
	// A divisão continua fazendo sentido: 'calendario' governa VER a tela,
	// 'conteudo' governa criar/editar/excluir o conteúdo dentro dela.
	{ id: 'conteudo', label: 'Conteúdo', grupo: 'marketing', rotas: ['/conteudo'] },
	{ id: 'processos', label: 'Processos', grupo: 'marketing', rotas: ['/processos'] },
	{ id: 'contratos', label: 'Contratos', grupo: 'administrativo', rotas: ['/contratos'] },
	{ id: 'projetos', label: 'Projetos', grupo: 'administrativo', rotas: ['/projetos'] },
	{ id: 'pagsup', label: "Pag's Up", grupo: 'dtools', rotas: ['/dtools/pagsup'] },
	// Sem seed: nasce 'nenhum' e só ceo/admin enxergam, até liberarem na tela.
	{ id: 'dmetric', label: 'DMetric', grupo: 'dtools', rotas: ['/dtools/dmetric'] },
	// Plany (agendamento de posts do Instagram, 30/11/2026). Sem seed: só ceo/admin até liberarem.
	{ id: 'plany', label: 'Plany', grupo: 'dtools', rotas: ['/dtools/plany'] },
	// ARQx (juntar, comprimir e converter PDF e imagem no navegador, 30/11/2026). Não grava nada no
	// banco; o nível 'ver' basta para usar. Sem seed: só ceo/admin até liberarem.
	{ id: 'arqx', label: 'ARQx', grupo: 'dtools', rotas: ['/dtools/arqx'] },
	// Módulo SEM rotas: não governa telas, e sim os valores em R$ dentro delas
	// (cliente, plano, contrato). Quem não tem 'ver' enxerga a máscara ***** e
	// nem recebe os números do servidor. ceo/admin ganham acesso pelo
	// short-circuit de super-admin da perm_nivel_efetivo (0034), então não
	// precisa de seed; para liberar a mais alguém, basta a tela de Permissões.
	{ id: 'valores', label: 'Valores em R$', grupo: 'administrativo', rotas: [] }
];

/** Lista de ids de módulo (para a chamada rpc perm_niveis). */
export const MODULO_IDS = MODULOS.map((m) => m.id);

// Rotas sempre liberadas a qualquer autenticado (pessoais/compartilhadas).
// Login/redefinir-senha/aprovar são públicas e tratadas no hooks à parte.
const ROTAS_LIVRES = [
	'/',
	'/meu-dia',
	'/perfil',
	'/notificacoes',
	'/atalhos',
	'/desempenho',
	'/dtools/organyze',
	// Biblioteca de referências: só links, sem dado sensível — livre para todos.
	'/base-refs'
];

// Pares (rota, modulo) ordenados por especificidade (rota mais longa primeiro),
// para que '/administrativo/permissoes' bata em 'permissoes' e não 'administrativo'.
const PARES_ROTA = MODULOS.flatMap((m) => m.rotas.map((rota) => ({ rota, modulo: m.id }))).sort(
	(a, b) => b.rota.length - a.rota.length
);

function casa(pathname: string, rota: string): boolean {
	if (rota === '/') return pathname === '/';
	return pathname === rota || pathname.startsWith(rota + '/');
}

/**
 * Módulo que governa uma rota. Retorna null para rotas livres (pessoais) —
 * incluindo '/dtools' (índice) que não exige módulo.
 */
export function moduloDaRota(pathname: string): string | null {
	if (ROTAS_LIVRES.some((r) => casa(pathname, r))) return null;
	if (pathname === '/dtools') return null;
	const par = PARES_ROTA.find((p) => casa(pathname, p.rota));
	return par?.modulo ?? null;
}

export function rank(nivel: Nivel | undefined | null): number {
	return nivel ? NIVEIS.indexOf(nivel) : 0;
}

export function nivelDe(perms: Permissoes | undefined | null, modulo: string): Nivel {
	return perms?.[modulo] ?? 'nenhum';
}

export function temNivel(perms: Permissoes | undefined | null, modulo: string, min: Nivel): boolean {
	return rank(nivelDe(perms, modulo)) >= rank(min);
}

export const podeVer = (p: Permissoes | undefined | null, m: string) => temNivel(p, m, 'ver');
export const podeEditar = (p: Permissoes | undefined | null, m: string) => temNivel(p, m, 'editar');
export const podeExcluir = (p: Permissoes | undefined | null, m: string) => temNivel(p, m, 'excluir');

/** Pode acessar (ver) a rota? Rotas livres sempre true. */
export function podeAcessarRota(perms: Permissoes | undefined | null, pathname: string): boolean {
	const modulo = moduloDaRota(pathname);
	if (modulo === null) return true;
	return podeVer(perms, modulo);
}
