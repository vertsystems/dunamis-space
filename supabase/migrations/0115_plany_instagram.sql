-- ============================================================
-- Plany — Fase 2: a conta do Instagram entra pelo login unificado da Meta
--
-- O app "Plany by Dunamis" (ID 1050902004699018) nasceu em 03/12/2026, e a Meta
-- não oferece mais a "API com login do Instagram" para app novo: só o login
-- unificado (Login do Facebook para Empresas com uma configuração). A chave que
-- ele devolve é de um usuário do sistema do portfólio do cliente e não vence.
--
-- Aqui entra só o que a conexão de verdade precisa guardar a mais:
--   1. plany_contas_chaves.meta_usuario_id: o ID que a Meta manda quando alguém
--      tira o acesso do app (desautorizar) ou pede para apagar os dados. É por
--      ele que a rota acha a conta. Fica na tabela que só o servidor lê.
--   2. Um Instagram (ig_user_id) entra uma vez só: a mesma conta não pode ficar
--      ligada a dois clientes.
--
-- Só acrescenta. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0115_plany_instagram.sql
--
-- Para desfazer (não apaga conta nem chave):
--   drop index if exists public.plany_contas_ig_unico;
--   drop index if exists public.plany_contas_chaves_meta_usuario;
--   alter table public.plany_contas_chaves drop column if exists meta_usuario_id;
-- ============================================================

alter table public.plany_contas_chaves add column if not exists meta_usuario_id text;

comment on column public.plany_contas_chaves.meta_usuario_id is
	'Plany (Fase 2): user_id que a Meta devolve no debug_token da chave. As rotas de desautorizar e excluir dados acham a conta por ele.';

create index if not exists plany_contas_chaves_meta_usuario
	on public.plany_contas_chaves (meta_usuario_id)
	where meta_usuario_id is not null;

create unique index if not exists plany_contas_ig_unico
	on public.plany_contas (ig_user_id)
	where ig_user_id is not null;
