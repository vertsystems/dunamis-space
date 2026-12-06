import { createServerClient } from '@supabase/ssr';
import type { Database } from '$lib/database.types';
import { type Handle, redirect } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';
import { dev } from '$app/environment';
import { env } from '$env/dynamic/public';
import { MODULO_IDS, podeAcessarRota, type Permissoes } from '$lib/permissoes';

// A conferência de origem dos formulários (CSRF) mora aqui, e não no SvelteKit
// (csrf.trustedOrigins: ['*'] no vite.config.ts). O motivo: a Meta avisa o Plany
// por um POST de formulário, de servidor para servidor e sem cabeçalho Origin, e o
// SvelteKit recusaria (403) sem deixar exceção por rota. A regra abaixo é a mesma
// dele (só em produção, só formulário, só método que grava), com exceção só para as
// duas rotas da Meta, que conferem a assinatura sozinhas.
const FORMULARIO = new Set([
	'application/x-www-form-urlencoded',
	'multipart/form-data',
	'text/plain',
	'application/x-sveltekit-formdata'
]);
const METODOS_QUE_GRAVAM = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ROTAS_DA_META = new Set(['/api/plany/instagram/desautorizar', '/api/plany/instagram/excluir-dados']);

const origem: Handle = async ({ event, resolve }) => {
	const { request, url } = event;
	const tipo = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() ?? '';
	if (
		!dev &&
		FORMULARIO.has(tipo) &&
		METODOS_QUE_GRAVAM.has(request.method) &&
		request.headers.get('origin') !== url.origin &&
		!ROTAS_DA_META.has(url.pathname)
	) {
		const message = `Cross-site ${request.method} form submissions are forbidden`;
		return request.headers.get('accept') === 'application/json'
			? new Response(JSON.stringify({ message }), { status: 403, headers: { 'content-type': 'application/json' } })
			: new Response(message, { status: 403 });
	}
	return resolve(event);
};

const supabase: Handle = async ({ event, resolve }) => {
	event.locals.supabase = createServerClient<Database>(env.PUBLIC_SUPABASE_URL, env.PUBLIC_SUPABASE_ANON_KEY, {
		cookies: {
			getAll: () => event.cookies.getAll(),
			setAll: (cookiesToSet) => {
				cookiesToSet.forEach(({ name, value, options }) => {
					event.cookies.set(name, value, { ...options, path: '/' });
				});
			}
		}
	});

	// Valida a sessão contra o servidor de auth (getUser), não só o cookie.
	event.locals.safeGetSession = async () => {
		const {
			data: { session }
		} = await event.locals.supabase.auth.getSession();
		if (!session) {
			return { session: null, user: null };
		}

		const {
			data: { user },
			error
		} = await event.locals.supabase.auth.getUser();
		if (error) {
			return { session: null, user: null };
		}

		return { session, user };
	};

	return resolve(event, {
		filterSerializedResponseHeaders(name) {
			return name === 'content-range' || name === 'x-supabase-api-version';
		}
	});
};

const authGuard: Handle = async ({ event, resolve }) => {
	// Rotas públicas: login, redefinição de senha, o portal externo de aprovação
	// e o painel do financeiro do cliente (Pag's Up → /pagamentos/<token>).
	const publicRoute =
		event.url.pathname.startsWith('/login') ||
		event.url.pathname.startsWith('/redefinir-senha') ||
		event.url.pathname.startsWith('/aprovar') ||
		event.url.pathname.startsWith('/pagamentos/') ||
		// O cron da Vercel não tem sessão: as rotas conferem o CRON_SECRET sozinhas.
		event.url.pathname === '/api/pagsup/limpeza' ||
		event.url.pathname === '/api/sos/limpeza' ||
		event.url.pathname === '/api/dmetric/robos' ||
		event.url.pathname === '/api/dmetric/relatorios' ||
		event.url.pathname === '/api/plany/faxina' ||
		// Robô do Plany: quem chama é o pg_cron do Supabase, com o segredo do Vault.
		event.url.pathname === '/api/plany/robo' ||
		// Meta (app "Plany by Dunamis"): desautorizar e excluir dados. Conferem o signed_request.
		event.url.pathname === '/api/plany/instagram/desautorizar' ||
		event.url.pathname === '/api/plany/instagram/excluir-dados' ||
		// Portal do cliente (DMetric): o link sem login; a página confere o token.
		event.url.pathname.startsWith('/relatorio/') ||
		// DMetric: quem chama é o navegador do visitante, num site de cliente.
		event.url.pathname === '/api/dm';

	// getSession() só lê e decodifica o cookie — é local, sem rede. As duas
	// chamadas CARAS são getUser() (valida no servidor de auth) e o RPC de
	// permissões, e elas não dependem uma da outra: ambas precisam apenas do
	// cookie. Antes rodavam em série e esse era o piso de latência de TODA
	// requisição, inclusive dos __data.json de navegação e de toda action.
	const {
		data: { session }
	} = await event.locals.supabase.auth.getSession();

	const precisaPerms = !!session && !publicRoute;
	const [userRes, permsRes] = await Promise.all([
		session
			? event.locals.supabase.auth.getUser()
			: Promise.resolve({ data: { user: null }, error: null }),
		precisaPerms
			? event.locals.supabase.rpc('perm_niveis', { p_modulos: MODULO_IDS })
			: Promise.resolve({ data: null })
	]);

	// getUser() com erro = sessão inválida; o RPC feito em paralelo é descartado.
	const sessaoValida = !!session && !userRes.error;
	event.locals.session = sessaoValida ? session : null;
	event.locals.user = sessaoValida ? userRes.data.user : null;
	event.locals.permissoes = {};

	if (!sessaoValida && !publicRoute) {
		throw redirect(303, '/login');
	}

	if (sessaoValida && event.url.pathname === '/login') {
		throw redirect(303, '/');
	}

	// Permissões efetivas do usuário (calculadas no banco) + guarda de rota.
	if (sessaoValida && !publicRoute) {
		event.locals.permissoes = (permsRes.data ?? {}) as Permissoes;

		if (!podeAcessarRota(event.locals.permissoes, event.url.pathname)) {
			throw redirect(303, '/');
		}
	}

	return resolve(event);
};

export const handle: Handle = sequence(origem, supabase, authGuard);
