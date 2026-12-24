-- ============================================================
-- Projetos: a tela saiu, a tabela fica como dono dos acessos do Vault
--
-- Pedido do Bruno em 24/12/2026: os acessos dos projetos já estão no Vault, e a
-- tela Projetos do Administrativo saiu. A linha do projeto continua existindo
-- porque é ela que diz de quem é o acesso (cliente_vault.projeto_id).
--
-- A ligação era ON DELETE CASCADE: apagar um projeto "sem uso" levaria junto as
-- senhas dele. Passa a RESTRICT, e o banco recusa.
--
-- Não mexe em nenhum dado. Reaplicável.
--   set -a; source ~/.config/dunamisspace/backup.env; set +a
--   node scripts/run_migration.mjs supabase/migrations/0123_projetos_so_dono_no_vault.sql
--
-- Para desfazer: o mesmo comando, com `on delete cascade` no lugar.
-- ============================================================

begin;
set local lock_timeout = '5s';
alter table public.cliente_vault
	drop constraint if exists cliente_vault_projeto_id_fkey,
	add constraint cliente_vault_projeto_id_fkey
		foreign key (projeto_id) references public.projetos (id) on delete restrict;
comment on table public.projetos is
	'Donos de acesso no Vault (cliente_vault.projeto_id). Sem tela desde 24/12/2026. Nunca guardar senha na descrição.';
commit;
